import type { EventBus } from '../core/EventBus';
import { POWERUP_EVENTS, type PowerUpEventPayload } from '../core/EventTypes';
import type { GameConfig } from '../config/GameConfig';
import type {
  PowerupConfig,
  PowerupDefinition,
  PowerPolarity,
} from '../config/PowerupConfig';
import { DOUBLE_POINTS_ID, SCORE_MODE_WHEEL_SEGMENT_COUNT } from '../config/PowerupConfig';

const FIRST_DOUBLE_POINTS_DEADLINE = 4;
const TEAM_QUIZ_LEADER_MARGIN = 100;
const MAX_TIME_EXTENSION_SLOTS = 4;

/**
 * Runtime state of an active power-up instance.
 */
export interface ActivePowerUp extends PowerupDefinition {
  instanceId: string;
  targetId: string | number;
  activationTime: number;
  remainingDurationMs?: number;
}

/**
 * A single slot shown on the spin wheel (duplicates allowed).
 */
export interface SelectablePowerupInfo {
  id: string;
  displayName: string;
  slotId?: string;
  polarity?: PowerPolarity;
}

/**
 * Manages power-up definitions, activation, timed expiry, and spin-wheel composition.
 *
 * Wheel economy:
 * - Team Quiz uses fixed wedge counts based on standings and completed rounds.
 * - Double Points awards stay within one of each other across Team Quiz teams.
 */
export class PowerUpManager {
  private eventBus: EventBus;
  private config: GameConfig;
  private availablePowerups: Map<string, PowerupDefinition> = new Map();
  private activePowerups: Map<string, ActivePowerUp> = new Map();
  private doublePointsAwards = new Map<string | number, number>();
  private trailingRounds = new Map<string | number, number>();
  private owesPowerDown = new Set<string | number>();

  constructor(eventBus: EventBus, config: GameConfig) {
    this.eventBus = eventBus;
    this.config = config;
    this.loadDefinitions(config.powerups);
    console.log(`PowerUpManager initialized with ${this.availablePowerups.size} available power-up types.`);
  }

  private loadDefinitions(powerupConfig: PowerupConfig): void {
    this.availablePowerups.clear();
    (powerupConfig?.availablePowerups || []).forEach((def) => {
      if (def.id) {
        this.availablePowerups.set(def.id, def);
      }
    });
  }

  /**
   * Legacy flat list (unique enabled buffs). Prefer getWheelSegmentsForSpin for the spinner.
   */
  public getSelectablePowerups(): SelectablePowerupInfo[] {
    if (!this.config.powerups?.powerupsEnabled) {
      return [];
    }
    return this.getStandardBuffDefinitions().map((d) => ({
      id: d.id,
      displayName: d.name || d.id,
      polarity: d.polarity,
    }));
  }

  /** Standard buffs that always compete for wheel slots (excludes standings-gated comeback). */
  private getStandardBuffDefinitions(): PowerupDefinition[] {
    return Array.from(this.availablePowerups.values()).filter(
      (d) => d.polarity === 'buff' && d.id !== 'comeback' && (d.wheelWeight ?? 0) > 0
    );
  }

  private getEnabledDebuffDefinitions(): PowerupDefinition[] {
    return Array.from(this.availablePowerups.values()).filter(
      (d) => d.polarity === 'debuff' && (d.wheelWeight ?? 0) > 0
    );
  }

  private getDoublePointsAwards(teamId: string | number): number {
    return this.doublePointsAwards.get(teamId) ?? 0;
  }

  private canAwardDoublePoints(teamId: string | number): boolean {
    if (!this.config.powerups?.powerupsEnabled ||
        !this.availablePowerups.has(DOUBLE_POINTS_ID) ||
        !this.config.teams.some((team) => team.id === teamId) ||
        this.isPowerUpActiveForTarget(DOUBLE_POINTS_ID, teamId)) return false;

    const awards = this.getDoublePointsAwards(teamId);
    return this.config.teams.every((team) => this.getDoublePointsAwards(team.id) >= awards);
  }

  private getLeadMargin(teamId: string | number, scores: Record<string | number, number>): number {
    const rivals = this.config.teams.filter((team) => team.id !== teamId);
    if (rivals.length === 0) return 0;
    const closestRival = Math.max(...rivals.map((team) => scores[team.id] ?? 0));
    return Math.max(0, (scores[teamId] ?? 0) - closestRival);
  }

  /** Take one standings snapshot after every team has finished its turn. */
  public recordTeamQuizRound(scores: Record<string | number, number>): void {
    const leadingScore = Math.max(...this.config.teams.map((team) => scores[team.id] ?? 0));
    for (const team of this.config.teams) {
      const rounds = this.trailingRounds.get(team.id) ?? 0;
      this.trailingRounds.set(team.id, (scores[team.id] ?? 0) < leadingScore ? rounds + 1 : 0);
    }
  }

  /** Guarantee a first award on the fourth or final turn, deferred while far ahead. */
  public shouldGuaranteeDoublePoints(
    teamId: string | number,
    questionIndex: number,
    totalQuestions: number,
    scores: Record<string | number, number> = {}
  ): boolean {
    if (this.config.gameSlug !== 'multiple-choice' || questionIndex >= totalQuestions ||
        this.getDoublePointsAwards(teamId) > 0 || !this.canAwardDoublePoints(teamId) ||
        this.getLeadMargin(teamId, scores) >= TEAM_QUIZ_LEADER_MARGIN) return false;

    const teams = this.config.teams.length;
    const teamTurn = Math.floor(questionIndex / teams) + 1;
    return teamTurn >= FIRST_DOUBLE_POINTS_DEADLINE || questionIndex + teams >= totalQuestions;
  }

  private toSelectable(def: PowerupDefinition, slotId: string): SelectablePowerupInfo {
    return {
      id: def.id,
      displayName: def.name || def.id,
      slotId,
      polarity: def.polarity,
    };
  }

  private pickWeighted(defs: PowerupDefinition[]): PowerupDefinition | null {
    if (defs.length === 0) return null;
    const total = defs.reduce((sum, d) => sum + Math.max(0, d.wheelWeight ?? 1), 0);
    if (total <= 0) return defs[Math.floor(Math.random() * defs.length)];
    let roll = Math.random() * total;
    for (const def of defs) {
      roll -= Math.max(0, def.wheelWeight ?? 1);
      if (roll <= 0) return def;
    }
    return defs[defs.length - 1];
  }

  private shuffle<T>(items: T[]): T[] {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  private getTeamQuizWheel(
    teamId: string | number,
    scores: Record<string | number, number>
  ): SelectablePowerupInfo[] {
    const segments: SelectablePowerupInfo[] = [];
    const add = (id: string, count: number) => {
      const def = this.availablePowerups.get(id);
      if (!def) return;
      for (let i = 0; i < count; i++) {
        segments.push(this.toSelectable(def, `${id}-${segments.length}`));
      }
    };

    const pointsBehind = this.getPointsBehind(teamId, scores);
    const behind = pointsBehind > 0;
    const farAhead = this.getLeadMargin(teamId, scores) >= TEAM_QUIZ_LEADER_MARGIN;
    const streak = this.trailingRounds.get(teamId) ?? 0;
    const comeback = this.availablePowerups.get('comeback');
    const slotsForRoundsBehind = Math.min(2, Math.max(0, streak - 2));
    const slotsForPointsBehind = pointsBehind >= (comeback?.minPointsBehind ?? 100) ? 1 : 0;
    const comebackSlots = behind && comeback ? Math.max(slotsForRoundsBehind, slotsForPointsBehind) : 0;

    add('comeback', comebackSlots);
    if (farAhead) {
      const debuffs = this.shuffle(this.getEnabledDebuffDefinitions());
      const count = this.owesPowerDown.has(teamId) ? 4 : 3;
      for (let i = 0; i < count && debuffs.length > 0; i++) {
        add(debuffs[i % debuffs.length].id, 1);
      }
    } else if (this.canAwardDoublePoints(teamId)) {
      add(DOUBLE_POINTS_ID, behind ? 2 : 1);
    }

    add('fifty_fifty', farAhead || comebackSlots === 2 ? 1 : behind ? 2 : 3);
    add('time_extension', Math.min(MAX_TIME_EXTENSION_SLOTS, SCORE_MODE_WHEEL_SEGMENT_COUNT - segments.length));

    // Unused wedges stay neutral so disabling powers cannot flood the wheel with one buff.
    if (segments.length === 0) return [];
    while (segments.length < SCORE_MODE_WHEEL_SEGMENT_COUNT) {
      segments.push({ id: 'none', displayName: 'No Power-up', slotId: `none-${segments.length}` });
    }
    return this.shuffle(segments);
  }

  /**
   * How many power-down wedges to put on this spin for the current team.
   * Leaders soak more risk; trailing / tied teams mostly see buffs.
   */
  private getDebuffSlotCount(leadMargin: number, pointsBehind: number): number {
    if (pointsBehind > 0) return 0;
    if (leadMargin >= 100) return 3;
    if (leadMargin >= 40) return 2;
    if (leadMargin > 0) return 1;
    return Math.random() < 0.2 ? 1 : 0;
  }

  /**
   * Fresh wheel composition for the team about to play, based on standings.
   */
  public getWheelSegmentsForSpin(
    teamId: string | number,
    scores: Record<string | number, number>
  ): SelectablePowerupInfo[] {
    if (!this.config.powerups?.powerupsEnabled) {
      return [];
    }
    if (this.config.gameSlug === 'multiple-choice') return this.getTeamQuizWheel(teamId, scores);

    const teamScore = Number(scores[teamId] ?? 0);
    const scoreValues = Object.values(scores).map(Number);
    const leaderScore = scoreValues.length > 0 ? Math.max(...scoreValues) : 0;
    const pointsBehind = Math.max(0, leaderScore - teamScore);
    const sorted = [...scoreValues].sort((a, b) => b - a);
    const leadMargin =
      teamScore >= leaderScore && sorted.length > 1
        ? Math.max(0, teamScore - (sorted[1] ?? 0))
        : 0;

    const buffs = this.getStandardBuffDefinitions();
    const debuffs = this.getEnabledDebuffDefinitions();
    const comeback = this.availablePowerups.get('comeback');
    const minBehind =
      comeback?.minPointsBehind ??
      (comeback?.effectParams?.minPointsBehind as number | undefined) ??
      100;
    const comebackEligible = Boolean(comeback) && pointsBehind > minBehind;

    let remaining = SCORE_MODE_WHEEL_SEGMENT_COUNT;
    const segments: SelectablePowerupInfo[] = [];
    let slotCounter = 0;

    if (comebackEligible && comeback) {
      const comebackSlots = pointsBehind > 200 ? 2 : 1;
      for (let i = 0; i < comebackSlots && remaining > 0; i++) {
        segments.push(this.toSelectable(comeback, `comeback-${slotCounter++}`));
        remaining--;
      }
    }

    let debuffSlots = this.getDebuffSlotCount(leadMargin, pointsBehind);
    debuffSlots = Math.min(debuffSlots, remaining, debuffs.length > 0 ? remaining : 0);
    for (let i = 0; i < debuffSlots && remaining > 0; i++) {
      const pick = this.pickWeighted(debuffs);
      if (!pick) break;
      segments.push(this.toSelectable(pick, `${pick.id}-${slotCounter++}`));
      remaining--;
    }

    while (remaining > 0) {
      if (buffs.length === 0) break;
      const pick = this.pickWeighted(buffs);
      if (!pick) break;
      segments.push(this.toSelectable(pick, `${pick.id}-${slotCounter++}`));
      remaining--;
    }

    while (segments.length < SCORE_MODE_WHEEL_SEGMENT_COUNT && debuffs.length > 0) {
      const pick = this.pickWeighted(debuffs);
      if (!pick) break;
      segments.push(this.toSelectable(pick, `${pick.id}-${slotCounter++}`));
    }

    return this.shuffle(segments);
  }

  public getPointsBehind(teamId: string | number, scores: Record<string | number, number>): number {
    const teamScore = Number(scores[teamId] ?? 0);
    const scoreValues = Object.values(scores).map(Number);
    const leaderScore = scoreValues.length > 0 ? Math.max(...scoreValues) : 0;
    return Math.max(0, leaderScore - teamScore);
  }

  isPowerUpActiveForTarget(typeId: string, targetId: string | number): boolean {
    for (const powerup of this.activePowerups.values()) {
      if (powerup.id === typeId && powerup.targetId === targetId) {
        return true;
      }
    }
    return false;
  }

  getActivePowerupsForTarget(targetId: string | number): ActivePowerUp[] {
    return Array.from(this.activePowerups.values()).filter(
      (powerup) => powerup.targetId === targetId
    );
  }

  getPowerupDefinition(typeId: string): PowerupDefinition | undefined {
    return this.availablePowerups.get(typeId);
  }

  activatePowerUp(typeId: string, targetId: string | number): ActivePowerUp | null {
    if (typeId === 'none') return null;

    const isTeamQuizDoublePoints = typeId === DOUBLE_POINTS_ID && this.config.gameSlug === 'multiple-choice';
    if (isTeamQuizDoublePoints && !this.canAwardDoublePoints(targetId)) return null;

    const definition = this.getPowerupDefinition(typeId);
    if (!definition) {
      console.warn(`PowerUpManager: Cannot activate unknown power-up type '${typeId}'.`);
      return null;
    }

    const instanceId = crypto.randomUUID();
    const activationTime = Date.now();
    const remainingDurationMs =
      definition.durationSeconds !== undefined
        ? definition.durationSeconds * 1000
        : undefined;

    const activePowerup: ActivePowerUp = {
      ...definition,
      instanceId,
      targetId,
      activationTime,
      remainingDurationMs,
    };

    this.activePowerups.set(instanceId, activePowerup);
    if (isTeamQuizDoublePoints) {
      this.doublePointsAwards.set(targetId, this.getDoublePointsAwards(targetId) + 1);
      this.owesPowerDown.add(targetId);
    } else if (this.config.gameSlug === 'multiple-choice' && definition.polarity === 'debuff') {
      this.owesPowerDown.delete(targetId);
    }
    console.log(
      `PowerUpManager: Activated '${typeId}' (${instanceId}) for '${targetId}'. Duration: ${remainingDurationMs ?? 'until consumed'}ms`
    );

    const payload: PowerUpEventPayload = {
      powerUpId: instanceId,
      type: typeId,
      targetId: targetId,
      duration: definition.durationSeconds,
    };
    this.eventBus.emit(POWERUP_EVENTS.ACTIVATED, payload);

    return { ...activePowerup };
  }

  public deactivatePowerUpByTypeAndTarget(typeId: string, targetId: string | number): boolean {
    let instanceIdToDeactivate: string | null = null;

    for (const [instanceId, powerup] of this.activePowerups.entries()) {
      if (powerup.id === typeId && powerup.targetId === targetId) {
        instanceIdToDeactivate = instanceId;
        break;
      }
    }

    if (instanceIdToDeactivate) {
      this.deactivatePowerUp(instanceIdToDeactivate, false);
      return true;
    }
    return false;
  }

  deactivatePowerUp(instanceId: string, expired = false): void {
    const powerup = this.activePowerups.get(instanceId);
    if (!powerup) return;

    this.activePowerups.delete(instanceId);

    const payload: PowerUpEventPayload = {
      powerUpId: instanceId,
      type: powerup.id,
      targetId: powerup.targetId,
    };
    const eventName = expired ? POWERUP_EVENTS.EXPIRED : POWERUP_EVENTS.DEACTIVATED;
    this.eventBus.emit(eventName, payload);
  }

  /**
   * Tick timed power-ups (including multi-round effects like Comeback).
   * Independent of the per-question countdown timer.
   */
  update(deltaTimeMs: number): void {
    if (deltaTimeMs <= 0) return;

    const instanceIds = Array.from(this.activePowerups.keys());
    for (const instanceId of instanceIds) {
      const powerup = this.activePowerups.get(instanceId);
      if (powerup && powerup.remainingDurationMs !== undefined) {
        powerup.remainingDurationMs -= deltaTimeMs;
        if (powerup.remainingDurationMs <= 0) {
          this.deactivatePowerUp(instanceId, true);
        }
      }
    }
  }

  /** Remaining ms for a timed power-up type on a target, or 0 if inactive. */
  getRemainingDurationMs(typeId: string, targetId: string | number): number {
    for (const powerup of this.activePowerups.values()) {
      if (powerup.id === typeId && powerup.targetId === targetId) {
        return Math.max(0, powerup.remainingDurationMs ?? 0);
      }
    }
    return 0;
  }

  destroy(): void {
    this.availablePowerups.clear();
    this.activePowerups.clear();
    this.doublePointsAwards.clear();
    this.trailingRounds.clear();
    this.owesPowerDown.clear();
  }
}
