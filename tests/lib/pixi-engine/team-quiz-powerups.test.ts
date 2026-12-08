import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_GAME_CONFIG } from '@/lib/pixi-engine/config/GameConfig'
import {
  DOUBLE_POINTS_ID,
  STANDARD_SCORE_MODE_POWERUPS,
} from '@/lib/pixi-engine/config/PowerupConfig'
import { EventBus } from '@/lib/pixi-engine/core/EventBus'
import { PowerUpManager } from '@/lib/pixi-engine/game/PowerUpManager'

function createManager(teamCount: number, enabled = true, disabledPowerups: string[] = []) {
  const teams = Array.from({ length: teamCount }, (_, id) => ({ id, name: 'Team ' + id }))
  return new PowerUpManager(new EventBus(false), {
    ...DEFAULT_GAME_CONFIG,
    quizId: 'team-quiz',
    gameSlug: 'multiple-choice',
    gameMode: { type: 'score', name: 'Team Quiz' },
    teams,
    powerups: {
      powerupsEnabled: enabled,
      availablePowerups: STANDARD_SCORE_MODE_POWERUPS.filter(
        (power) => !disabledPowerups.includes(power.id)
      ),
    },
  })
}

afterEach(() => vi.restoreAllMocks())

describe('Team Quiz Double Points', () => {
  it('blocks repeat awards until every team catches up even when the eligible team leads', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const manager = createManager(3)
    const scores = { 0: 80, 1: 50, 2: 0 }
    const canSpinDouble = (teamId: number) => manager.getWheelSegmentsForSpin(teamId, scores)
      .some((segment) => segment.id === DOUBLE_POINTS_ID)
    const award = (teamId: number) => {
      expect(manager.activatePowerUp(DOUBLE_POINTS_ID, teamId)).not.toBeNull()
      expect(manager.deactivatePowerUpByTypeAndTarget(DOUBLE_POINTS_ID, teamId)).toBe(true)
    }

    expect(canSpinDouble(0)).toBe(true)
    award(0)
    expect(canSpinDouble(0)).toBe(false)
    expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 0)).toBeNull()
    expect(canSpinDouble(1)).toBe(true)
    award(1)
    expect(canSpinDouble(0)).toBe(false)
    award(2)
    expect(canSpinDouble(0)).toBe(true)
    award(0)
    expect(canSpinDouble(0)).toBe(false)
    expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 0)).toBeNull()
  })

  it('does not stack a new Double Points award while the team holds one', () => {
    const manager = createManager(2)
    expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 0)).not.toBeNull()
    expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 1)).not.toBeNull()
    expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 0)).toBeNull()
    manager.deactivatePowerUpByTypeAndTarget(DOUBLE_POINTS_ID, 0)
    expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 0)).not.toBeNull()
  })

  it('uses one eligible Double Points wedge at a tie and two when behind', () => {
    const manager = createManager(2)
    const count = (scores: Record<number, number>) => manager.getWheelSegmentsForSpin(0, scores)
      .filter((segment) => segment.id === DOUBLE_POINTS_ID).length
    expect(count({ 0: 0, 1: 0 })).toBe(1)
    expect(count({ 0: 0, 1: 20 })).toBe(2)
  })

  it.each([[2, 14], [3, 15], [4, 12], [4, 4], [3, 7]])(
    'guarantees a first award for all %i teams in %i questions if every spin misses',
    (teamCount, totalQuestions) => {
      const manager = createManager(teamCount)
      const awardTurns = new Map<number, number>()
      for (let index = 0; index < totalQuestions; index++) {
        const teamId = index % teamCount
        if (manager.shouldGuaranteeDoublePoints(teamId, index, totalQuestions)) {
          expect(manager.activatePowerUp(DOUBLE_POINTS_ID, teamId)).not.toBeNull()
          awardTurns.set(teamId, Math.floor(index / teamCount) + 1)
        }
      }
      expect(awardTurns.size).toBe(teamCount)
      for (const [teamId, turn] of awardTurns) {
        expect(turn).toBe(Math.min(4, Math.ceil((totalQuestions - teamId) / teamCount)))
      }
    }
  )

  it.each([[false, true], [true, false]])(
    'honors disabled power-ups or a disabled Double Points option',
    (enabled, doublePointsEnabled) => {
      const manager = createManager(2, enabled, doublePointsEnabled ? [] : [DOUBLE_POINTS_ID])
      expect(manager.shouldGuaranteeDoublePoints(0, 0, 2)).toBe(false)
      expect(manager.getWheelSegmentsForSpin(0, {}).some((segment) => segment.id === DOUBLE_POINTS_ID)).toBe(false)
      expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 0)).toBeNull()
    }
  )
})

describe('Team Quiz wheel composition', () => {
  it('fills missing leader power-down slots with No Power-up when power-downs are disabled', () => {
    const manager = createManager(2, true, ['faster_clock', 'blurred_vision'])
    const wheel = manager.getWheelSegmentsForSpin(0, { 0: 200, 1: 100 })

    expect(wheel.map((segment) => segment.id).sort()).toEqual([
      'fifty_fifty', 'none', 'none', 'none',
      'time_extension', 'time_extension', 'time_extension', 'time_extension',
    ])
  })

  it('keeps the normal 50/50 slot count when Time Extension is disabled', () => {
    const manager = createManager(2, true, [DOUBLE_POINTS_ID, 'time_extension'])
    const wheel = manager.getWheelSegmentsForSpin(0, { 0: 100, 1: 100 })

    expect(wheel.map((segment) => segment.id).sort()).toEqual([
      'fifty_fifty', 'fifty_fifty', 'fifty_fifty', 'none', 'none', 'none', 'none', 'none',
    ])
  })

  it('unlocks one Comeback wedge at a 100-point deficit without waiting three rounds', () => {
    const manager = createManager(2)
    const behind = { 0: 100, 1: 0 }
    const comebackCount = (scores = behind) => manager.getWheelSegmentsForSpin(1, scores)
      .filter((segment) => segment.id === 'comeback').length

    manager.recordTeamQuizRound(behind)
    expect(comebackCount({ 0: 99, 1: 0 })).toBe(0)
    expect(comebackCount()).toBe(1)
    expect(comebackCount({ 0: 300, 1: 0 })).toBe(1)

    manager.recordTeamQuizRound(behind)
    manager.recordTeamQuizRound(behind)
    expect(comebackCount()).toBe(1)
    manager.recordTeamQuizRound(behind)
    expect(comebackCount()).toBe(2)
  })

  it('adds one Comeback wedge after three completed rounds behind and two after four', () => {
    const manager = createManager(2)
    const behind = { 0: 100, 1: 99 }
    const wheel = (scores = behind) => manager.getWheelSegmentsForSpin(1, scores)
    const comeback = () => wheel().filter((segment) => segment.id === 'comeback').length
    for (let round = 0; round < 2; round++) manager.recordTeamQuizRound(behind)
    expect(comeback()).toBe(0)
    expect(comeback()).toBe(0)

    manager.recordTeamQuizRound(behind)
    expect(comeback()).toBe(1)
    manager.recordTeamQuizRound(behind)
    expect(comeback()).toBe(2)
    expect(wheel().map((segment) => segment.id).sort()).toEqual([
      'comeback', 'comeback', 'double_points', 'double_points',
      'fifty_fifty', 'time_extension', 'time_extension', 'time_extension',
    ])
    expect(wheel({ 0: 100, 1: 100 }).some((segment) => segment.id === 'comeback')).toBe(false)
    manager.recordTeamQuizRound({ 0: 100, 1: 100 })
    expect(comeback()).toBe(0)
  })

  it('locks out Double Points at +100 and clears the fourth power-down after a hit', () => {
    const manager = createManager(2)
    const ahead = { 0: 200, 1: 100 }
    const close = { 0: 199, 1: 100 }
    const wheel = (scores = ahead) => manager.getWheelSegmentsForSpin(0, scores)
    const count = (id: string) => wheel().filter((segment) => segment.id === id).length
    const powerDownCount = () => wheel().filter((segment) => segment.polarity === 'debuff').length

    expect(manager.shouldGuaranteeDoublePoints(0, 6, 20, ahead)).toBe(false)
    expect(manager.shouldGuaranteeDoublePoints(0, 6, 20, close)).toBe(true)
    expect(count(DOUBLE_POINTS_ID)).toBe(0)
    expect(powerDownCount()).toBe(3)
    expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 0)).not.toBeNull()
    manager.deactivatePowerUpByTypeAndTarget(DOUBLE_POINTS_ID, 0)
    expect(powerDownCount()).toBe(4)
    expect(count('time_extension')).toBe(3)
    const powerDown = wheel().find((segment) => segment.polarity === 'debuff')!
    expect(manager.activatePowerUp(powerDown.id, 0)).not.toBeNull()
    expect(powerDownCount()).toBe(3)
    expect(count('time_extension')).toBe(4)
    expect(wheel(close).some((segment) => segment.polarity === 'debuff')).toBe(false)
    expect(wheel(close).some((segment) => segment.id === DOUBLE_POINTS_ID)).toBe(false)
    expect(manager.activatePowerUp(DOUBLE_POINTS_ID, 1)).not.toBeNull()
    expect(wheel(close).some((segment) => segment.id === DOUBLE_POINTS_ID)).toBe(true)
  })
})
