import * as PIXI from 'pixi.js';
import { Text } from 'pixi.js';
import { SelectablePowerupInfo } from '../game/PowerUpManager';
import type { PixiThemeConfig } from '../../themes';

export interface PowerupSpinWheelConfig {
  /** Ordered wheel segments (duplicates allowed — one slot per entry). */
  powerups: SelectablePowerupInfo[];
  style?: PixiThemeConfig['powerupWheel'];
  /**
   * Optional predetermined landing powerup id. Prefer preselectedSegmentIndex
   * when duplicates exist so the arrow and result stay in sync.
   */
  preselectedPowerupId?: string | null;
  /** Exact segment index to land on (0-based). Takes precedence over id. */
  preselectedSegmentIndex?: number | null;
  onSelection?: (selectedPowerup: SelectablePowerupInfo, segmentIndex: number) => void;
  onSpinComplete?: () => void;
}

interface WheelSegment {
  powerup: SelectablePowerupInfo | null;
  color: number;
  text: string;
  symbol?: string;
}

const TWO_PI = Math.PI * 2;
const WEDGE_FLASH_MS = 400;
const RESULT_HOLD_MS = 2800;
const INK = 0x114257;
const WHEEL_STYLES = {
  splash: { edge: 0x49c8ff, bevel: 0x98e1ff, bevelShadow: 0x2582ae, pointer: 0xffdc6a },
  'splash-dark': { edge: 0x3c8ed2, bevel: 0x9acbff, bevelShadow: 0x284978, pointer: 0xffdc6a },
  sticker: { edge: 0x42c0a9, bevel: 0xffffff, bevelShadow: 0xffffff, pointer: 0xff9c8c },
};
const POWER_ART: Record<string, { symbol?: string; splash: number; sticker: number }> = {
  double_points: { symbol: '2×', splash: 0xffdb64, sticker: 0xff9c8c },
  time_extension: { symbol: '+5s', splash: 0x69d8c7, sticker: 0xa5d7ff },
  fifty_fifty: { symbol: '½', splash: 0xa2d9ff, sticker: 0xb7e982 },
  comeback: { symbol: '↑', splash: 0xffaca6, sticker: 0xe2c5ff },
  faster_clock: { symbol: '−', splash: 0xffb88b, sticker: 0xffc38f },
  blurred_vision: { symbol: '≈', splash: 0xd8c5fb, sticker: 0xf0bde3 },
  none: { splash: 0xe7edf3, sticker: 0xe7edf3 },
};

/**
 * Spin wheel for powerup selection.
 * A fixed pointer at the top of the wheel indicates the winning segment when spin stops.
 * After stop: brief wedge flash, then a centered result card for classroom visibility.
 */
export class PowerupSpinWheel extends PIXI.Container {
  private wheel: PIXI.Container;
  private pointer: PIXI.Graphics;
  private sparkleContainer: PIXI.Container;
  private overlayContainer: PIXI.Container;
  private sparkles: Sparkle[] = [];
  private powerups: SelectablePowerupInfo[];
  private preselectedPowerupId?: string | null;
  private preselectedSegmentIndex?: number | null;
  private onSelection?: (selectedPowerup: SelectablePowerupInfo, segmentIndex: number) => void;
  private onSpinComplete?: () => void;

  private spinning = false;
  private currentRotation = 0;
  private hasReportedSelection = false;
  private revealInProgress = false;

  /** Time-based spin (delta is milliseconds). */
  private spinElapsedMs = 0;
  private spinDurationMs = 4500;
  private spinStartRotation = 0;
  private spinEndRotation = 0;

  private confettiContainer: PIXI.Container | null = null;
  private wedgeHighlight: PIXI.Graphics | null = null;
  private resultCard: PIXI.Container | null = null;

  private centerX = 0;
  private centerY = 0;
  private radius = 0;

  private readonly style: NonNullable<PixiThemeConfig['powerupWheel']>;
  private readonly palette: (typeof WHEEL_STYLES)[keyof typeof WHEEL_STYLES];
  private readonly reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private readonly wheelLabels: PIXI.Container[] = [];
  private lastPointerSlot = -1;
  private pointerTickMs = -1000;
  private wheelSegments: WheelSegment[] = [];

  constructor(config: PowerupSpinWheelConfig) {
    super();
    this.powerups = config.powerups;
    this.preselectedPowerupId = config.preselectedPowerupId;
    this.preselectedSegmentIndex = config.preselectedSegmentIndex;
    this.onSelection = config.onSelection;
    this.onSpinComplete = config.onSpinComplete;

    this.style = config.style ?? 'splash';
    this.palette = WHEEL_STYLES[this.style];

    this.wheel = new PIXI.Container();
    this.pointer = new PIXI.Graphics();
    this.sparkleContainer = new PIXI.Container();
    this.overlayContainer = new PIXI.Container();

    this.addChild(this.wheel);
    this.addChild(this.pointer);
    this.addChild(this.sparkleContainer);
    this.addChild(this.overlayContainer);

    this.eventMode = 'static';
    this.cursor = 'default';
    this.on('pointerdown', this.handleClick.bind(this));

    this.createWheelSegments();
  }

  private get segmentCount(): number {
    return Math.max(this.wheelSegments.length, 1);
  }

  private get segmentAngle(): number {
    return TWO_PI / this.segmentCount;
  }

  private createWheelSegments(): void {
    this.wheelSegments = [];

    const slots: (SelectablePowerupInfo | null)[] = [...this.powerups];
    while (slots.length < 4) {
      slots.push(null);
    }

    for (let i = 0; i < slots.length; i++) {
      const powerup = slots[i];
      const art = POWER_ART[powerup?.id ?? 'none'] ?? POWER_ART.none;
      const color = this.style === 'sticker' ? art.sticker : art.splash;
      const text = powerup ? powerup.displayName : 'No Power-up';
      this.wheelSegments.push({ powerup, color, text, symbol: art.symbol });
    }
  }

  public initialize(screenWidth: number, screenHeight: number): void {
    this.layoutForScreen(screenWidth, screenHeight);

    this.createWheel();
    this.createPointer();

    setTimeout(() => {
      if (!this.destroyed && !this.spinning && !this.revealInProgress && !this.hasReportedSelection) {
        this.spin();
      }
    }, 500);
  }

  /** Full wheel on screen — centered in the lower half with room for the pointer. */
  private layoutForScreen(screenWidth: number, screenHeight: number): void {
    this.centerX = screenWidth / 2;
    this.radius = Math.min(screenWidth * 0.38, screenHeight * 0.34);
    this.centerY = screenHeight * 0.58;
    const minCenterY = this.radius + 56;
    const maxCenterY = screenHeight - this.radius - 24;
    this.centerY = Math.min(maxCenterY, Math.max(minCenterY, this.centerY));
  }

  private segmentCenterLocalAngle(index: number): number {
    return -Math.PI / 2 + (index + 0.5) * this.segmentAngle;
  }

  private rotationForSegment(index: number, extraSpins = 4): number {
    const localCenter = this.segmentCenterLocalAngle(index);
    let delta = -Math.PI / 2 - localCenter;
    while (delta <= 0) {
      delta += TWO_PI;
    }
    return delta + TWO_PI * extraSpins;
  }

  private segmentIndexAtPointer(rotation: number): number {
    const rot = ((rotation % TWO_PI) + TWO_PI) % TWO_PI;
    const localUnderPointer = (((-Math.PI / 2 - rot) % TWO_PI) + TWO_PI) % TWO_PI;
    const fromSeg0Start = (((localUnderPointer - (-Math.PI / 2)) % TWO_PI) + TWO_PI) % TWO_PI;
    return Math.floor(fromSeg0Start / this.segmentAngle) % this.segmentCount;
  }

  private resolveTargetSegmentIndex(): number {
    if (
      this.preselectedSegmentIndex != null &&
      this.preselectedSegmentIndex >= 0 &&
      this.preselectedSegmentIndex < this.segmentCount
    ) {
      return this.preselectedSegmentIndex;
    }

    if (this.preselectedPowerupId) {
      const idx = this.wheelSegments.findIndex((s) => s.powerup?.id === this.preselectedPowerupId);
      if (idx !== -1) return idx;
    }

    const filled = this.wheelSegments
      .map((s, i) => (s.powerup ? i : -1))
      .filter((i) => i >= 0);
    if (filled.length > 0) {
      return filled[Math.floor(Math.random() * filled.length)];
    }
    return Math.floor(Math.random() * this.segmentCount);
  }

  public spin(): void {
    if (this.destroyed || this.spinning || this.revealInProgress || this.hasReportedSelection) return;

    this.spinning = true;
    this.hasReportedSelection = false;
    this.spinElapsedMs = 0;
    this.spinDurationMs = this.reducedMotion ? 160 : this.style === 'sticker' ? 2900 : 2450;
    this.lastPointerSlot = -1;
    this.pointerTickMs = -1000;

    const targetIndex = this.resolveTargetSegmentIndex();
    const extraSpins = 4 + Math.floor(Math.random() * 3);
    const base = this.rotationForSegment(targetIndex, extraSpins);
    const currentMod = ((this.currentRotation % TWO_PI) + TWO_PI) % TWO_PI;
    const baseMod = ((base % TWO_PI) + TWO_PI) % TWO_PI;
    let forward = baseMod - currentMod;
    if (forward < TWO_PI * extraSpins) {
      forward += TWO_PI * extraSpins;
    }

    this.spinStartRotation = this.currentRotation;
    this.spinEndRotation = this.currentRotation + forward;
    this.preselectedSegmentIndex = targetIndex;

    this.cursor = 'not-allowed';
    this.eventMode = 'none';
  }

  private easeOutCubic(t: number): number {
    return 1 - Math.pow(1 - t, 3);
  }

  private _flashWinningWedge(index: number): void {
    if (this.wedgeHighlight) {
      this.wedgeHighlight.destroy();
      this.wedgeHighlight = null;
    }

    const startAngle = index * this.segmentAngle - Math.PI / 2;
    const endAngle = (index + 1) * this.segmentAngle - Math.PI / 2;

    // Draw in local wheel space so it rotates with the stopped wheel
    const highlight = new PIXI.Graphics();
    highlight.beginFill(0xffd700, 0.35);
    highlight.moveTo(this.centerX, this.centerY);
    highlight.arc(this.centerX, this.centerY, this.radius, startAngle, endAngle);
    highlight.lineTo(this.centerX, this.centerY);
    highlight.endFill();

    highlight.lineStyle(8, 0xffd700, 1);
    highlight.moveTo(this.centerX, this.centerY);
    highlight.arc(this.centerX, this.centerY, this.radius, startAngle, endAngle);
    highlight.lineTo(this.centerX, this.centerY);

    this.wheel.addChild(highlight);
    this.wedgeHighlight = highlight;

    // Pulse opacity
    let elapsed = 0;
    const pulse = () => {
      if (this.destroyed || !this.wedgeHighlight) return;
      elapsed += 16;
      const t = (elapsed % 200) / 200;
      this.wedgeHighlight.alpha = 0.55 + 0.45 * Math.sin(t * Math.PI);
      if (elapsed < WEDGE_FLASH_MS) {
        requestAnimationFrame(pulse);
      } else if (this.wedgeHighlight) {
        this.wedgeHighlight.alpha = 0.7;
      }
    };
    if (!this.reducedMotion) requestAnimationFrame(pulse);
  }

  private _showResultCard(powerup: SelectablePowerupInfo): void {
    if (this.resultCard) {
      this.overlayContainer.removeChild(this.resultCard);
      this.resultCard.destroy({ children: true });
      this.resultCard = null;
    }

    // Dim the wheel slightly so the card owns focus
    this.wheel.alpha = 0.45;
    this.pointer.alpha = 0.5;

    const isDebuff = powerup.polarity === 'debuff';
    const isNeutral = powerup.id === 'none';
    const accent = this.style === 'splash-dark' ? this.palette.bevel : this.palette.edge;
    const borderColor = isDebuff ? 0xffb797 : isNeutral ? 0xe7edf3 : accent;

    const card = new PIXI.Container();
    const padX = 48;
    const padY = 28;

    const label = new Text(powerup.displayName, {
      fontFamily: 'Grandstander',
      fontSize: 56,
      fontWeight: 'bold',
      fill: INK,
      align: 'center',
    });
    label.anchor.set(0.5);

    const subtitle = new Text(isNeutral ? '' : isDebuff ? 'Power-down!' : 'Power-up!', {
      fontFamily: 'Grandstander',
      fontSize: 22,
      fontWeight: 'bold',
      fill: INK,
      align: 'center',
    });
    subtitle.anchor.set(0.5);

    const cardWidth = Math.max(label.width, subtitle.width) + padX * 2;
    const subtitleSpace = isNeutral ? 0 : subtitle.height + 10;
    const cardHeight = label.height + subtitleSpace + padY * 2;

    const borderWidth = 6;
    const bg = new PIXI.Graphics()
      .roundRect(6 - cardWidth / 2, 6 - cardHeight / 2, cardWidth, cardHeight, 20).fill(INK)
      .roundRect(-cardWidth / 2, -cardHeight / 2, cardWidth, cardHeight, 20).fill(borderColor)
      .roundRect(borderWidth - cardWidth / 2, borderWidth - cardHeight / 2,
        cardWidth - 2 * borderWidth, cardHeight - 2 * borderWidth, 20 - borderWidth).fill(0xffffff);

    subtitle.y = -cardHeight / 2 + padY + subtitle.height / 2;
    label.y = subtitleSpace / 2;

    card.addChild(bg);
    card.addChild(subtitle);
    card.addChild(label);
    card.x = this.centerX;
    card.y = this.centerY;
    const fit = Math.min(1, this.centerX * 1.8 / cardWidth);
    card.scale.set(this.reducedMotion ? fit : fit * 0.6);
    card.alpha = this.reducedMotion ? 1 : 0;

    this.overlayContainer.addChild(card);
    this.resultCard = card;

    // Pop-in
    const start = performance.now();
    const animateIn = () => {
      if (this.destroyed || this.resultCard !== card) return;
      const t = Math.min(1, (performance.now() - start) / 280);
      const eased = 1 - Math.pow(1 - t, 3);
      card.scale.set(fit * (0.6 + 0.4 * eased));
      this.resultCard.alpha = eased;
      if (t < 1) requestAnimationFrame(animateIn);
    };
    if (!this.reducedMotion) {
      requestAnimationFrame(animateIn);
      if (!isNeutral && !isDebuff) this._createConfettiAroundCard();
    }
  }

  private _createConfettiAroundCard(): void {
    if (this.confettiContainer) {
      this.overlayContainer.removeChild(this.confettiContainer);
      this.confettiContainer.destroy({ children: true });
    }

    this.confettiContainer = new PIXI.Container();
    this.overlayContainer.addChild(this.confettiContainer);

    const colors = [0xffd700, 0xffffff, 0x5eead4, 0xfbbf24, 0xf472b6];
    for (let i = 0; i < 28; i++) {
      const confetti = new PIXI.Graphics();
      confetti.beginFill(colors[Math.floor(Math.random() * colors.length)]);
      confetti.drawRect(0, 0, 5, 5);
      confetti.endFill();

      confetti.x = this.centerX + (Math.random() - 0.5) * 220;
      confetti.y = this.centerY - 40 + (Math.random() - 0.5) * 40;
      this.confettiContainer.addChild(confetti);

      const fallSpeed = Math.random() * 2.5 + 1.5;
      const rotationSpeed = (Math.random() - 0.5) * 0.15;

      const animate = () => {
        if (this.destroyed || confetti.destroyed) return;
        confetti.y += fallSpeed;
        confetti.rotation += rotationSpeed;
        confetti.alpha -= 0.012;
        if (confetti.alpha > 0 && confetti.y < this.centerY + 220) {
          requestAnimationFrame(animate);
        } else {
          confetti.destroy();
        }
      };
      requestAnimationFrame(animate);
    }
  }

  private async _runSelectionReveal(
    selected: SelectablePowerupInfo,
    winningIndex: number
  ): Promise<void> {
    this.revealInProgress = true;
    this._flashWinningWedge(winningIndex);

    await new Promise((r) => setTimeout(r, WEDGE_FLASH_MS));
    if (this.destroyed) return;

    this._showResultCard(selected);

    if (this.onSelection) {
      this.onSelection(selected, winningIndex);
    }

    await new Promise((r) => setTimeout(r, RESULT_HOLD_MS));
    if (this.destroyed) return;

    this.revealInProgress = false;
    this.onSpinComplete?.();
  }

  private _reportSelectionFromPointer(): void {
    if (this.hasReportedSelection) return;
    this.hasReportedSelection = true;

    const winningIndex = this.segmentIndexAtPointer(this.currentRotation);
    const selectedSegment = this.wheelSegments[winningIndex];
    const selected: SelectablePowerupInfo = selectedSegment?.powerup ?? {
      id: 'none',
      displayName: 'No Power-up',
    };

    void this._runSelectionReveal(selected, winningIndex);
  }

  private handleClick(): void {
    this.spin();
  }

  private createWheel(): void {
    for (const child of this.wheel.removeChildren()) child.destroy({ children: true });
    this.wheelLabels.length = 0;
    this.wedgeHighlight = null;

    const segmentAngle = this.segmentAngle;
    this.wheel.addChild(this.createRim());

    this.wheelSegments.forEach((segmentData, index) => {
      const segment = new PIXI.Graphics();
      const startAngle = index * segmentAngle - Math.PI / 2;
      const endAngle = (index + 1) * segmentAngle - Math.PI / 2;

      segment.beginFill(segmentData.color);
      segment.moveTo(this.centerX, this.centerY);
      segment.arc(this.centerX, this.centerY, this.radius, startAngle, endAngle);
      segment.lineTo(this.centerX, this.centerY);
      segment.endFill();

      segment.lineStyle(3, INK);
      segment.moveTo(this.centerX, this.centerY);
      segment.arc(this.centerX, this.centerY, this.radius, startAngle, endAngle);
      segment.lineTo(this.centerX, this.centerY);

      this.wheel.addChild(segment);
      this.addPowerupText(segmentData, segmentAngle, startAngle);
    });

    const hub = new PIXI.Graphics()
      .circle(this.centerX, this.centerY, this.radius * 0.24).fill(INK)
      .circle(this.centerX, this.centerY, this.radius * 0.215).fill(this.palette.edge)
      .circle(this.centerX, this.centerY, this.radius * 0.175).fill(0xffffff)
      .star(this.centerX, this.centerY, 4, this.radius * 0.095, this.radius * 0.03).fill(INK);
    this.wheel.addChild(hub);

    this.wheel.pivot.set(this.centerX, this.centerY);
    this.wheel.x = this.centerX;
    this.wheel.y = this.centerY;
    this.wheel.alpha = 1;
    this.applyWheelRotation(this.currentRotation);
  }

  private createRim(): PIXI.Graphics {
    const rim = new PIXI.Graphics();
    const { centerX: x, centerY: y, radius } = this;
    const { edge, bevel, bevelShadow } = this.palette;

    if (this.style === 'sticker') {
      const scallops = (centerX: number, centerY: number, scale: number) => {
        const outline: number[] = [];
        for (let point = 0; point < 128; point++) {
          const angle = point * TWO_PI / 128;
          const distance = radius * (scale + 0.038 * Math.cos(8 * angle));
          outline.push(centerX + Math.cos(angle) * distance, centerY + Math.sin(angle) * distance);
        }
        return outline;
      };
      return rim.poly(scallops(x + 5, y + 6, 1.13)).fill(INK)
        .poly(scallops(x, y, 1.13)).fill(INK)
        .poly(scallops(x, y, 1.105)).fill(edge)
        .poly(scallops(x, y, 1.075)).fill(bevel)
        .circle(x, y, radius * 1.017).fill(INK);
    }

    return rim.circle(x + 5, y + 6, radius * 1.14).fill(INK)
      .circle(x, y, radius * 1.14).fill(INK)
      .circle(x, y, radius * 1.115).fill(edge)
      .circle(x, y, radius * 1.085).fill(bevelShadow)
      .arc(x, y, radius * 1.067, Math.PI * 0.97, Math.PI * 1.96)
      .stroke({ color: bevel, width: Math.max(2, radius * 0.035), cap: 'round' })
      .circle(x, y, radius * 1.017).fill(INK);
  }

  private applyWheelRotation(angle: number): void {
    this.wheel.rotation = angle;
    for (const label of this.wheelLabels) label.rotation = -angle;
  }

  private addPowerupText(
    segmentData: WheelSegment,
    segmentAngle: number,
    startAngle: number
  ): void {
    const midAngle = startAngle + segmentAngle / 2;
    const textRadius = this.radius * 0.7;
    const words = segmentData.text.split(' ');
    const lines = segmentData.symbol ? [segmentData.symbol, ...words] : words;

    const fontSize = Math.min(this.radius * 0.088, 28);
    const lineHeight = fontSize * 1.3;

    const textContainer = new PIXI.Container();
    textContainer.x = this.centerX + Math.cos(midAngle) * textRadius;
    textContainer.y = this.centerY + Math.sin(midAngle) * textRadius;

    lines.forEach((word, wordIndex) => {
      const wordText = new Text(word, {
        fontFamily: 'Grandstander',
        fontSize: segmentData.symbol && wordIndex === 0 ? fontSize * 1.6 : fontSize,
        fill: INK,
        fontWeight: 'bold',
        align: 'center',
      });

      wordText.anchor.set(0.5);
      wordText.x = 0;
      wordText.y = (wordIndex - (lines.length - 1) / 2) * lineHeight;
      textContainer.addChild(wordText);
    });

    this.wheelLabels.push(textContainer);
    this.wheel.addChild(textContainer);
  }

  private createPointer(): void {
    this.pointer.clear();

    const halfWidth = Math.min(30, this.radius * 0.14);
    const tipY = this.radius * 0.21;
    this.pointer.poly([-halfWidth, 0, halfWidth, 0, halfWidth * 0.82, tipY * 0.38,
      0, tipY, -halfWidth * 0.82, tipY * 0.38])
      .fill(this.palette.pointer).stroke({ color: INK, width: 4, join: 'round' });
    this.pointer.position.set(this.centerX, this.centerY - this.radius * 1.18);
    this.pointer.alpha = 1;
  }

  /** Quiet accent sparkles — never dense enough to cover labels. */
  private createSparkles(): void {
    if (!this.spinning || this.reducedMotion) return;

    const progress = Math.min(1, this.spinElapsedMs / this.spinDurationMs);
    const velocityRatio = Math.max(0, 1 - progress);
    const particleIntensity = Math.pow(velocityRatio, 2);
    // ~5× quieter than before
    const shouldCreateParticle = Math.random() < particleIntensity * 0.55;

    if (shouldCreateParticle) {
      const burstSize = Math.min(2, Math.max(1, Math.ceil(particleIntensity * 2)));
      for (let i = 0; i < burstSize; i++) {
        const angle = Math.random() * Math.PI * 2;
        const sparkleRadius = this.radius + (Math.random() - 0.5) * 40;
        const x = this.centerX + Math.cos(angle) * sparkleRadius;
        const y = this.centerY + Math.sin(angle) * sparkleRadius;
        this.sparkles.push(new Sparkle(x, y, this.sparkleContainer));
      }
    }
  }

  /**
   * @param deltaMs Frame delta in milliseconds.
   */
  public update(deltaMs: number): void {
    if (this.spinning) {
      this.spinElapsedMs += Math.max(0, deltaMs);
      const t = Math.min(1, this.spinElapsedMs / this.spinDurationMs);
      const anticipation = this.reducedMotion ? 0 : 0.07;
      const windup = this.reducedMotion ? 0 : 0.18;
      if (t < anticipation) {
        this.currentRotation = this.spinStartRotation - windup * this.easeOutCubic(t / anticipation);
      } else {
        const progress = (t - anticipation) / (1 - anticipation);
        this.currentRotation = this.spinStartRotation - windup +
          (this.spinEndRotation - this.spinStartRotation + windup) * this.easeOutCubic(progress);
        if (!this.reducedMotion && this.style === 'sticker' && progress > 0.83) {
          const bounce = (progress - 0.83) / 0.17;
          this.currentRotation += Math.sin(bounce * TWO_PI) * (1 - bounce) * 0.11;
        }
      }
      this.applyWheelRotation(this.currentRotation);
      const slot = this.segmentIndexAtPointer(this.currentRotation);
      if (slot !== this.lastPointerSlot) {
        this.lastPointerSlot = slot;
        this.pointerTickMs = this.spinElapsedMs;
      }
      if (!this.reducedMotion) {
        this.pointer.rotation = 0.23 * Math.max(0, 1 - (this.spinElapsedMs - this.pointerTickMs) / 95);
      }
      this.createSparkles();

      if (t >= 1) {
        this.currentRotation = this.spinEndRotation;
        this.applyWheelRotation(this.currentRotation);
        this.pointer.rotation = 0;
        this.spinning = false;
        this.cursor = 'pointer';
        this.eventMode = 'static';
        this._reportSelectionFromPointer();
      }
    }

    this.updateSparkles();
  }

  private updateSparkles(): void {
    this.sparkles = this.sparkles.filter((sparkle) => {
      const alive = sparkle.update();
      if (!alive) sparkle.destroy();
      return alive;
    });
  }

  public resize(screenWidth: number, screenHeight: number): void {
    this.layoutForScreen(screenWidth, screenHeight);

    this.sparkles.forEach((sparkle) => sparkle.destroy());
    this.sparkles = [];

    this.createWheel();
    this.createPointer();
  }

  public destroy(options?: boolean | PIXI.DestroyOptions | undefined): void {
    this.sparkles.forEach((sparkle) => sparkle.destroy());
    this.sparkles = [];
    super.destroy(options ?? { children: true });
  }
}

class Sparkle {
  private sprite: PIXI.Graphics;
  private x: number;
  private y: number;
  private vx: number;
  private vy: number;
  private life: number;
  private decay: number;
  private size: number;
  private rotation: number;
  private rotationSpeed: number;

  constructor(x: number, y: number, container: PIXI.Container) {
    this.sprite = new PIXI.Graphics();
    this.x = x;
    this.y = y;
    this.vx = (Math.random() - 0.5) * 6;
    this.vy = (Math.random() - 0.5) * 6;
    this.life = 1.0;
    this.decay = Math.random() * 0.014 + 0.01; // faster fade
    this.size = Math.random() * 5 + 4; // smaller
    this.rotation = Math.random() * Math.PI * 2;
    this.rotationSpeed = (Math.random() - 0.5) * 0.2;

    const colors = [0xffd700, 0xff69b4, 0x00ced1, 0xff6347];
    const color = colors[Math.floor(Math.random() * colors.length)];

    this.sprite.beginFill(color, 0.85);
    this.drawStar(this.sprite, 0, 0, 5, this.size, this.size * 0.4);
    this.sprite.endFill();

    this.sprite.x = x;
    this.sprite.y = y;
    this.sprite.rotation = this.rotation;
    container.addChild(this.sprite);
  }

  private drawStar(
    graphics: PIXI.Graphics,
    x: number,
    y: number,
    points: number,
    outerRadius: number,
    innerRadius: number
  ): void {
    const step = Math.PI / points;
    graphics.moveTo(x, y - outerRadius);
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? outerRadius : innerRadius;
      const angle = i * step - Math.PI / 2;
      graphics.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    }
    graphics.closePath();
  }

  public update(): boolean {
    this.x += this.vx;
    this.y += this.vy;
    this.rotation += this.rotationSpeed;
    this.life -= this.decay;

    this.sprite.x = this.x;
    this.sprite.y = this.y;
    this.sprite.rotation = this.rotation;
    this.sprite.alpha = this.life;
    this.sprite.scale.set(this.life);
    this.vy += 0.12;

    return this.life > 0;
  }

  public destroy(): void {
    if (this.sprite.parent) {
      this.sprite.parent.removeChild(this.sprite);
    }
    this.sprite.destroy();
  }
}
