import * as PIXI from 'pixi.js'
import { GifSprite } from 'pixi.js/gif'
import { EventBus } from '@/lib/pixi-engine/core/EventBus'
import { ENGINE_EVENTS, TIMER_EVENTS, TimerEventPayload } from '@/lib/pixi-engine/core/EventTypes'
import type { PixiApplication } from '@/lib/pixi-engine/core/PixiApplication'
import { gameChromePalette, type PixiSpecificConfig } from '@/lib/themes'
import { AssetLoader } from '@/lib/pixi-engine/assets/AssetLoader'
import { AnswerCloudShape } from '@/lib/pixi-engine/fx/AnswerCloudShape'
import { PixiTimer } from '@/lib/pixi-games/multiple-choice/ui/PixiTimer'
import { TURN_POWER_GAP, TURN_POWER_HEIGHT, TURN_POWER_LABEL_WIDTH, TURN_POWER_WIDTH, type NinjaClimbLayoutManager } from './NinjaClimbLayoutManager'
import type { NinjaPowerupId } from '../ninjaPowerups'
import { NINJA_POWERUP_DEFINITIONS, SHORTCUT_ART } from '../ninjaPowerups'
import type { ShortcutKind, ShortcutNodeDef } from './NinjaClimbRaceManager'
import { NinjaClimbGuide } from './NinjaClimbGuide'

const ASSET_BASE = '/images/ninja-climb'
export const QUESTION_TIMER_ID = 'ninja-climb-question-timer'
const TIMER_BASE_RADIUS = 52

type PowerTile = { container: PIXI.Container; label: PIXI.Text; name: string }

export interface NinjaAnswerOption {
  id: string
  text: string
  isCorrect: boolean
}

export interface ShortcutPromptInfo {
  kind: ShortcutKind
  ladderChance: number
}

interface TurnPowerInfo {
  teamId: string
  charges: Record<NinjaPowerupId, number>
  ropePullPoints: number
  interactive: boolean
}

/**
 * The question bar, sky answer clouds, and active team's power-up controls.
 */
export class NinjaClimbUIManager {
  private view: PIXI.Container
  private bottomBar: PIXI.Container
  private bottomBg: PIXI.Graphics
  private readonly questionCard = new PIXI.Graphics()
  private readonly palette: ReturnType<typeof gameChromePalette>
  private questionContainer: PIXI.Container
  private questionText: PIXI.Text
  private questionCounter: PIXI.Text
  private questionImage: ReturnType<typeof AssetLoader.getDisplayObject> = null
  private questionImageSize: { width: number; height: number } | null = null
  private cloudPanel: PIXI.Container
  private feedbackPanel: PIXI.Container
  private shortcutPanel: PIXI.Container
  private readonly turnPowers = new PIXI.Container()
  private readonly turnPowerLabel = new PIXI.Container()
  private readonly turnPowerTiles = new Map<NinjaPowerupId, PowerTile>()
  private activePowerTeamId: string | null = null
  private hasQuestion = false
  private readonly icons = new Map<NinjaPowerupId, PIXI.Texture>()
  private readonly shortcutArt = new Map<ShortcutKind, PIXI.Texture>()
  private readonly guide: NinjaClimbGuide
  private feedbackTimeout: ReturnType<typeof setTimeout> | null = null
  private cloudButtons: Array<{
    container: PIXI.Container
    label: PIXI.Text
    option: NinjaAnswerOption
    baseX: number
    baseY: number
  }> = []
  private timer: PixiTimer
  private answersEnabled = false
  private destroyed = false
  private shortcutResolve: ((choice: 'enter' | 'skip') => void) | null = null
  private shortcutTimeoutId: ReturnType<typeof setTimeout> | null = null
  private bobPhase = 0
  private onAnswerSelected: ((optionId: string) => void) | null = null
  private onPowerupSelected: ((teamId: string, id: NinjaPowerupId) => void) | null = null

  constructor(
    private pixiApp: PixiApplication,
    private eventBus: EventBus,
    private assetLoader: typeof AssetLoader,
    private pixiConfig: PixiSpecificConfig,
    private layoutManager: NinjaClimbLayoutManager
  ) {
    this.palette = gameChromePalette(pixiConfig)
    this.guide = new NinjaClimbGuide(this.icons, this.shortcutArt, this.palette)
    this.view = new PIXI.Container()
    this.bottomBar = new PIXI.Container()
    this.bottomBg = new PIXI.Graphics()
    this.questionContainer = new PIXI.Container()
    this.cloudPanel = new PIXI.Container()
    this.feedbackPanel = new PIXI.Container()
    this.shortcutPanel = new PIXI.Container()
    this.shortcutPanel.visible = false

    this.questionText = new PIXI.Text({
      text: '',
      style: {
        fontFamily: pixiConfig.fontFamilyTheme || 'Grandstander',
        fontSize: 22,
        fill: this.palette.cardInk,
        fontWeight: 'bold',
        wordWrap: true,
        wordWrapWidth: 400,
        align: 'left',
      },
    })
    this.questionText.anchor.set(0, 0.5)

    this.questionCounter = new PIXI.Text({
      text: '',
      style: {
        fontFamily: pixiConfig.fontFamilyTheme || 'Grandstander',
        fontSize: 14,
        fill: this.palette.cardMuted,
        fontWeight: 'bold',
      },
    })
    this.questionCounter.anchor.set(0, 0)

    this.timer = new PixiTimer({
      radius: TIMER_BASE_RADIUS,
      textColor: this._hex(pixiConfig.timerColor || pixiConfig.textColor),
      textSize: 40,
      fontFamily: pixiConfig.fontFamilyTheme || 'Grandstander',
      progressBarColor: this._hex(pixiConfig.primaryAccent || '#49C8FF'),
      progressBarWidth: 11,
      backgroundAlpha: 1,
      backgroundColor: pixiConfig.timerBackground ?? 0xffffff,
    })

    this.bottomBar.addChild(this.bottomBg)
    this.questionContainer.addChild(this.questionCard, this.questionText)
    this.questionContainer.addChild(this.questionCounter)
    const powerLabel = new PIXI.Text({
      text: 'Use power-up',
      style: {
        fontFamily: pixiConfig.fontFamilyTheme || 'Grandstander',
        fill: this.palette.cardInk,
        fontSize: 16,
        fontWeight: 'bold',
      },
    })
    powerLabel.anchor.set(0.5)
    this.turnPowerLabel.addChild(new PIXI.Graphics()
      .roundRect(-TURN_POWER_LABEL_WIDTH / 2, -15, TURN_POWER_LABEL_WIDTH, 30, 11)
      .fill(0xffffff).stroke({ color: this.palette.border, width: 2 }), powerLabel)
    this.turnPowerLabel.visible = false
    this.bottomBar.addChild(this.questionContainer, this.turnPowers, this.turnPowerLabel)
    this.turnPowers.visible = false
    this.view.addChild(this.cloudPanel)
    this.view.addChild(this.bottomBar)
    this.view.addChild(this.feedbackPanel)
    this.view.addChild(this.timer)
    this.view.addChild(this.shortcutPanel, this.guide.view)
    this.timer.visible = false

    this.eventBus.on(ENGINE_EVENTS.RESIZED, this._onResize)
    this.eventBus.on(TIMER_EVENTS.TIMER_TICK, this._onTimerTick)
  }

  public getView(): PIXI.Container {
    return this.view
  }

  public setAnswerHandler(handler: (optionId: string) => void): void {
    this.onAnswerSelected = handler
  }

  public setPowerupHandler(handler: (teamId: string, id: NinjaPowerupId) => void): void {
    this.onPowerupSelected = handler
  }

  public async initialize(
    enabled: readonly NinjaPowerupId[],
    shortcuts: readonly ShortcutNodeDef[]
  ): Promise<void> {
    await Promise.all([
      ...enabled.map(async (id) => {
        try {
          this.icons.set(id, await PIXI.Assets.load(`${ASSET_BASE}/icon_${id}.png`))
        } catch (error) {
          console.warn('Ninja Climb power icon could not load', error)
        }
      }),
      ...Array.from(new Set(shortcuts.map((node) => node.kind)), async (kind) => {
        try {
          this.shortcutArt.set(kind, await PIXI.Assets.load(SHORTCUT_ART[kind]))
        } catch (error) {
          console.warn('Ninja Climb shortcut art could not load', error)
        }
      }),
    ])
    if (this.destroyed) return
    this._buildTurnPowerTiles(enabled)
    this._layoutAll()
  }

  public showTutorial(
    enabled: readonly NinjaPowerupId[],
    shortcuts: readonly ShortcutNodeDef[],
    summitPoints: number
  ): Promise<boolean> {
    return this.guide.tutorial(enabled, shortcuts, summitPoints)
  }

  public offerPowerup(teamName: string, options: readonly NinjaPowerupId[]): Promise<NinjaPowerupId | null> {
    return this.guide.offer(teamName, options)
  }

  public cancelPrompts(): void {
    this.guide.cancel()
    this._resolveShortcut('skip')
  }

  public async showQuestion(
    questionText: string,
    imageUrl: string | undefined,
    options: NinjaAnswerOption[],
    questionDurationMs: number,
    counter: { current: number; total: number }
  ): Promise<void> {
    this.clearAnswers()
    this.hasQuestion = true
    this.questionText.text = questionText
    this.questionCounter.text = `Question ${counter.current} of ${counter.total}`

    this._clearQuestionImage()

    if (imageUrl) {
      try {
        const display = this.assetLoader.getDisplayObject(imageUrl)
        if (display) {
          display.anchor.set(0.5)
          this.questionImageSize = { width: display.width, height: display.height }
          this.questionImage = display
          this.questionContainer.addChild(display)
        }
      } catch {
        /* ignore */
      }
    }

    await this._buildAnswerClouds(options)
    this.timer.visible = true
    this.updateTimerDisplay(questionDurationMs, questionDurationMs)
    this.setAnswerButtonsEnabled(true)
    this._layoutAll()
    const media = this.questionImage
    // Team Quiz uses the same cached source and starts playback on each new display object.
    if ((media instanceof GifSprite || media instanceof PIXI.AnimatedSprite) && !media.playing) {
      media.play()
    }
  }

  public updateTimerDisplay(remainingMs: number, durationMs?: number): void {
    this.timer.updateDisplay(remainingMs, Math.max(1, durationMs ?? remainingMs))
  }

  public setAnswerButtonsEnabled(enabled: boolean): void {
    this.answersEnabled = enabled
    for (const btn of this.cloudButtons) {
      btn.container.eventMode = enabled ? 'static' : 'none'
      btn.container.cursor = enabled ? 'pointer' : 'default'
      // Do not fade the container — text stays opaque; cloud shape owns its alpha.
    }
  }

  public setTurnPowers(active: TurnPowerInfo): void {
    this.activePowerTeamId = active.interactive ? active.teamId : null
    let slot = 0
    for (const [id, tile] of this.turnPowerTiles) {
      const count = active.charges[id]
      tile.container.visible = count > 0
      tile.container.eventMode = count > 0 && this.activePowerTeamId ? 'static' : 'none'
      tile.container.cursor = this.activePowerTeamId ? 'pointer' : 'default'
      tile.container.x = slot * (TURN_POWER_WIDTH + TURN_POWER_GAP)
      const name = count > 1 ? `${tile.name} ×${count}` : tile.name
      const showPull = id === 'rope' && active.interactive && active.ropePullPoints > 0
      tile.label.text = showPull ? `${name}\nPull ${active.ropePullPoints}` : name
      tile.label.style.fontSize = showPull || count > 1 ? 13 : 16
      if (count > 0) slot++
    }
    this._layoutBottomBar()
  }

  public showAnswerFeedback(correct: boolean, points: number): void {
    this._clearFeedback()
    const { width } = this.pixiApp.getScreenSize()
    const layout = this.layoutManager.getLayoutParams()
    const text = new PIXI.Text({
      text: correct ? (points > 0 ? `+${points} CLIMB!` : 'CORRECT!') : 'MISSED!',
      style: {
        fontFamily: this.pixiConfig.fontFamilyTheme || 'Grandstander',
        fontSize: 34,
        fontWeight: 'bold',
        fill: correct ? 0x16a34a : 0xdc2626,
        align: 'center',
        stroke: { color: 0xffffff, width: 4 },
      },
    })
    text.anchor.set(0.5)
    text.x = width / 2
    text.y = layout.skyBandHeight * 0.55
    this.feedbackPanel.addChild(text)
    this.feedbackTimeout = setTimeout(() => this._clearFeedback(), 1400)
  }

  public showPowerupFeedback(message: string, id?: NinjaPowerupId): void {
    this._clearFeedback()
    const { width } = this.pixiApp.getScreenSize()
    const layout = this.layoutManager.getLayoutParams()
    const text = new PIXI.Text({
      text: message,
      style: {
        fontFamily: this.pixiConfig.fontFamilyTheme || 'Grandstander',
        fontSize: 26,
        fontWeight: 'bold',
        fill: 0x123047,
        wordWrap: true,
        wordWrapWidth: width * 0.68,
        align: 'center',
        stroke: { color: 0xffffff, width: 4 },
      },
    })
    text.anchor.set(0.5)
    text.x = width / 2
    text.y = layout.skyBandHeight + 24
    this.feedbackPanel.addChild(text)
    const texture = id ? this.icons.get(id) : undefined
    if (texture) {
      const icon = new PIXI.Sprite(texture)
      icon.anchor.set(0.5)
      icon.scale.set(34 / Math.max(texture.width, texture.height))
      icon.position.set(text.x - text.width / 2 - 24, text.y)
      this.feedbackPanel.addChild(icon)
    }
    this.feedbackTimeout = setTimeout(() => this._clearFeedback(), 1600)
  }

  private _clearFeedback(): void {
    if (this.feedbackTimeout !== null) clearTimeout(this.feedbackTimeout)
    this.feedbackTimeout = null
    for (const child of this.feedbackPanel.removeChildren()) child.destroy({ children: true })
  }

  public promptShortcut(info: ShortcutPromptInfo): Promise<'enter' | 'skip'> {
    return new Promise((resolve) => {
      this._clearShortcutTimeout()
      this.shortcutResolve = resolve
      this.shortcutPanel.removeChildren()
      this.shortcutPanel.visible = true

      const { width, height } = this.pixiApp.getScreenSize()
      const overlay = new PIXI.Graphics()
      overlay.rect(0, 0, width, height).fill({ color: 0x000000, alpha: 0.45 })
      overlay.eventMode = 'static'
      this.shortcutPanel.addChild(overlay)

      const cardW = Math.min(320, width * 0.78)
      const cardH = 280
      const card = new PIXI.Graphics()
      card
        .roundRect(0, 0, cardW, cardH, 18)
        .fill({ color: 0xfffbeb, alpha: 0.97 })
        .stroke({ width: 4, color: 0x92400e })
      card.x = (width - cardW) / 2
      card.y = (height - cardH) / 2
      this.shortcutPanel.addChild(card)

      const cx = width / 2
      const pieY = card.y + 88
      const pieR = 48
      const ladderPct = Math.max(0, Math.min(1, info.ladderChance))
      const pie = this._makeChancePie(pieR, ladderPct)
      const texture = this.shortcutArt.get(info.kind)
      pie.x = texture ? cx + 61 : cx
      pie.y = pieY
      this.shortcutPanel.addChild(pie)
      if (texture) {
        const art = new PIXI.Sprite(texture)
        art.anchor.set(0.5)
        art.scale.set(108 / Math.max(texture.width, texture.height))
        art.position.set(cx - 61, pieY)
        this.shortcutPanel.addChild(art)
      }

      const fwdLabel = new PIXI.Text({
        text: `${Math.round(ladderPct * 100)}% ↑`,
        style: {
          fontFamily: this.pixiConfig.fontFamilyTheme || 'Grandstander',
          fontSize: 13,
          fill: 0x15803d,
          fontWeight: 'bold',
        },
      })
      fwdLabel.anchor.set(0.5)
      fwdLabel.x = cx - 70
      fwdLabel.y = pieY + pieR + 18
      this.shortcutPanel.addChild(fwdLabel)

      const backLabel = new PIXI.Text({
        text: `${Math.round((1 - ladderPct) * 100)}% ↓`,
        style: {
          fontFamily: this.pixiConfig.fontFamilyTheme || 'Grandstander',
          fontSize: 13,
          fill: 0xb91c1c,
          fontWeight: 'bold',
        },
      })
      backLabel.anchor.set(0.5)
      backLabel.x = cx + 70
      backLabel.y = pieY + pieR + 18
      this.shortcutPanel.addChild(backLabel)

      const prompt = new PIXI.Text({
        text: info.kind === 'forest' ? 'Take the forest shortcut?' : 'Take the cave shortcut?',
        style: {
          fontFamily: this.pixiConfig.fontFamilyTheme || 'Grandstander',
          fontSize: 22,
          fill: 0x1f2937,
          fontWeight: 'bold',
          align: 'center',
        },
      })
      prompt.anchor.set(0.5)
      prompt.x = cx
      prompt.y = card.y + cardH - 88
      this.shortcutPanel.addChild(prompt)

      const yesBtn = this._makeCircleChoiceButton(0x16a34a, '✓', () =>
        this._resolveShortcut('enter')
      )
      const noBtn = this._makeCircleChoiceButton(0xdc2626, '✕', () =>
        this._resolveShortcut('skip')
      )
      yesBtn.x = cx - 52
      noBtn.x = cx + 52
      yesBtn.y = card.y + cardH - 42
      noBtn.y = card.y + cardH - 42
      this.shortcutPanel.addChild(yesBtn)
      this.shortcutPanel.addChild(noBtn)

      this.shortcutTimeoutId = setTimeout(() => {
        if (this.shortcutResolve) this._resolveShortcut('skip')
      }, 8000)
    })
  }

  /** Green slice = move forward, red slice = go back. Starts at 12 o'clock. */
  private _makeChancePie(radius: number, ladderChance: number): PIXI.Container {
    const c = new PIXI.Container()
    const g = new PIXI.Graphics()
    const start = -Math.PI / 2
    const ladderAngle = Math.max(0.001, ladderChance * Math.PI * 2)
    const snakeAngle = Math.max(0.001, (1 - ladderChance) * Math.PI * 2)

    g.moveTo(0, 0)
    g.arc(0, 0, radius, start, start + ladderAngle)
    g.lineTo(0, 0)
    g.fill({ color: 0x22c55e })

    g.moveTo(0, 0)
    g.arc(0, 0, radius, start + ladderAngle, start + ladderAngle + snakeAngle)
    g.lineTo(0, 0)
    g.fill({ color: 0xef4444 })

    g.circle(0, 0, radius).stroke({ width: 3, color: 0x1f2937 })
    c.addChild(g)
    return c
  }

  private _makeCircleChoiceButton(
    color: number,
    glyph: string,
    onClick: () => void
  ): PIXI.Container {
    const c = new PIXI.Container()
    const bg = new PIXI.Graphics()
    bg.circle(0, 0, 26).fill({ color }).stroke({ width: 3, color: 0x111827 })
    const text = new PIXI.Text({
      text: glyph,
      style: {
        fontFamily: this.pixiConfig.fontFamilyTheme || 'Grandstander',
        fontSize: 26,
        fill: 0xffffff,
        fontWeight: 'bold',
      },
    })
    text.anchor.set(0.5)
    c.addChild(bg)
    c.addChild(text)
    c.eventMode = 'static'
    c.cursor = 'pointer'
    c.on('pointertap', onClick)
    return c
  }

  public clearQuestionState(): void {
    this.hasQuestion = false
    this.questionCard.clear()
    this.turnPowers.visible = false
    this.turnPowerLabel.visible = false
    this.activePowerTeamId = null
    this.clearAnswers()
    this.timer.visible = false
    this.questionText.text = ''
    this.questionCounter.text = ''
    this._clearQuestionImage()
  }

  public clearAnswers(): void {
    for (const child of this.cloudPanel.removeChildren()) child.destroy({ children: true })
    this.cloudButtons = []
  }

  public hideShortcutPrompt(): void {
    this._clearShortcutTimeout()
    this.shortcutPanel.visible = false
    for (const child of this.shortcutPanel.removeChildren()) child.destroy({ children: true })
    this.shortcutResolve = null
  }

  public update(deltaMs: number): void {
    // Half the previous drift rate so side-to-side motion reads calmer.
    this.bobPhase += deltaMs * 0.0015
    for (let i = 0; i < this.cloudButtons.length; i++) {
      const btn = this.cloudButtons[i]
      // Clouds drift side to side instead of bobbing vertically.
      btn.container.x = btn.baseX + Math.sin(this.bobPhase + i * 1.4) * 7
      btn.container.y = btn.baseY
    }
  }

  private _resolveShortcut(choice: 'enter' | 'skip'): void {
    const resolve = this.shortcutResolve
    this.hideShortcutPrompt()
    resolve?.(choice)
  }

  private _clearShortcutTimeout(): void {
    if (this.shortcutTimeoutId != null) {
      clearTimeout(this.shortcutTimeoutId)
      this.shortcutTimeoutId = null
    }
  }

  private async _buildAnswerClouds(options: NinjaAnswerOption[]): Promise<void> {
    this.clearAnswers()
    const { width } = this.pixiApp.getScreenSize()
    const layout = this.layoutManager.getLayoutParams()
    const n = options.length

    // Keep clear of the React score panel (left) and nav + timer (right).
    const leftReserve = 200
    const rightReserve = Math.max(
      layout.timerRadius * 2 + layout.sidePadding + 24,
      180
    )
    const available = Math.max(240, width - leftReserve - rightReserve)

    let cloudW = layout.cloudWidth
    let cloudH = layout.cloudHeight
    let gap = 12
    // Staggered rows let neighbouring clouds overlap up to 22% horizontally.
    const overlapFraction = 0.22
    let totalW = n * cloudW + (n - 1) * gap
    if (totalW > available && n > 1) {
      gap = (available - n * cloudW) / (n - 1)
      const minGap = -overlapFraction * cloudW
      if (gap < minGap) {
        const fit = available / (n * cloudW + (n - 1) * minGap)
        cloudW = Math.round(cloudW * fit)
        cloudH = Math.round(cloudH * fit)
        gap = (available - n * cloudW) / (n - 1)
      }
      totalW = n * cloudW + (n - 1) * gap
    }
    let startX = leftReserve + Math.max(0, (available - totalW) / 2)

    options.forEach((option, index) => {
      const container = new PIXI.Container()
      const cloud = new AnswerCloudShape({
        width: cloudW,
        height: cloudH,
        seed: index * 17 + 3,
      })
      // Flat silhouette — safe to tint transparency without showing puff seams.
      cloud.alpha = 0.9
      container.addChild(cloud)

      const label = new PIXI.Text({
        text: option.text,
        style: {
          fontFamily: this.pixiConfig.fontFamilyTheme || 'Grandstander',
          fontSize: layout.answerFontSize,
          fill: 0x1f2937,
          fontWeight: 'bold',
          wordWrap: true,
          wordWrapWidth: cloud.textSafeWidth,
          align: 'center',
        },
      })
      label.anchor.set(0.5)
      if (label.height > cloud.textSafeHeight) {
        label.style.fontSize = Math.max(12, layout.answerFontSize - 4)
      }
      container.addChild(label)

      // Alternate rows: odd clouds sit half a cloud lower so overlapped
      // neighbours stay readable.
      const x = startX + cloudW / 2
      const y = layout.topPadding + cloudH / 2 + 8 + (index % 2) * cloudH * 0.5
      container.x = x
      container.y = y
      container.zIndex = index % 2 === 0 ? 2 : 1
      container.eventMode = this.answersEnabled ? 'static' : 'none'
      container.cursor = 'pointer'
      container.on('pointertap', () => {
        if (!this.answersEnabled) return
        this.onAnswerSelected?.(option.id)
      })

      this.cloudPanel.addChild(container)
      this.cloudButtons.push({ container, label, option, baseX: x, baseY: y })
      startX += cloudW + gap
    })
    this.cloudPanel.sortableChildren = true
  }

  private _buildTurnPowerTiles(enabled: readonly NinjaPowerupId[]): void {
    for (const power of NINJA_POWERUP_DEFINITIONS) {
      if (!enabled.includes(power.id)) continue
      const container = new PIXI.Container()
      container.addChild(new PIXI.Graphics()
        .roundRect(2, 4, TURN_POWER_WIDTH, TURN_POWER_HEIGHT, 14).fill({ color: this.palette.border, alpha: 0.45 })
        .roundRect(0, 0, TURN_POWER_WIDTH, TURN_POWER_HEIGHT, 14).fill(0xffffff)
        .stroke({ color: this.palette.border, width: 2 }))
      const texture = this.icons.get(power.id)
      if (texture) {
        const icon = new PIXI.Sprite(texture)
        icon.anchor.set(0.5)
        icon.scale.set(56 / Math.max(texture.width, texture.height))
        icon.position.set(TURN_POWER_WIDTH / 2, 37)
        container.addChild(icon)
      }
      const label = new PIXI.Text({
        text: power.shortName,
        style: {
          fontFamily: this.pixiConfig.fontFamilyTheme || 'Grandstander',
          fill: this.palette.cardInk,
          fontSize: 16,
          fontWeight: 'bold',
          align: 'center',
        },
      })
      label.anchor.set(0.5)
      label.position.set(TURN_POWER_WIDTH / 2, 81)
      container.addChild(label)
      container.visible = false
      container.eventMode = 'none'
      container.on('pointertap', () => {
        if (this.activePowerTeamId && this.hasQuestion) {
          this.onPowerupSelected?.(this.activePowerTeamId, power.id)
        }
      })
      this.turnPowers.addChild(container)
      this.turnPowerTiles.set(power.id, { container, label, name: power.shortName })
    }
  }

  private _layoutAll(): void {
    this._layoutBottomBar()
    const { width, height } = this.pixiApp.getScreenSize()
    const layout = this.layoutManager.getLayoutParams()
    this.guide.resize(width, height)
    this.timer.resize(layout.timerRadius / TIMER_BASE_RADIUS)
    this.timer.x = width - layout.sidePadding - layout.timerRadius - 8
    this.timer.y = layout.timerNavClearance + layout.timerRadius
  }

  private _layoutBottomBar(): void {
    const { width, height } = this.pixiApp.getScreenSize()
    const layout = this.layoutManager.getLayoutParams()

    this.bottomBar.y = height - layout.bottomBarHeight
    this.bottomBg.clear()
    this.bottomBg.rect(0, 0, width, layout.bottomBarHeight).fill(this.palette.bar)
    this.bottomBg.rect(0, 0, width, 3).fill(this.palette.border)

    const powerCount = this.hasQuestion ? this.turnPowers.children.filter((tile) => tile.visible).length : 0
    const bar = this.layoutManager.getQuestionBarLayout(powerCount)
    this.turnPowers.visible = powerCount > 0
    this.turnPowerLabel.visible = powerCount > 0
    this.turnPowerLabel.scale.set(bar.powerScale)
    this.turnPowerLabel.position.set(bar.powerLabelX, 1.5)
    this.turnPowers.scale.set(bar.powerScale)
    const powersY = (layout.bottomBarHeight - TURN_POWER_HEIGHT * bar.powerScale) / 2
    this.turnPowers.position.set(bar.powerX, Math.max(powersY, 19 * bar.powerScale + 2))

    this.questionContainer.x = bar.questionX
    this.questionContainer.y = layout.bottomBarHeight / 2

    const image = this.questionImage
    const imageSize = this.questionImageSize
    let imageW = 0
    if (image && imageSize) {
      const maxW = Math.min(layout.questionImageMaxWidth, bar.questionWidth * 0.38)
      const scale = Math.min(maxW / Math.max(1, imageSize.width),
        layout.questionImageMaxHeight / Math.max(1, imageSize.height), layout.questionImageMaxUpscale)
      image.scale.set(scale)
      image.position.set(image.width / 2, -image.height * 0.22)
      imageW = image.width + Math.min(20, bar.questionWidth * 0.07)
    }
    const cardWidth = Math.max(1, bar.questionWidth - imageW)
    const insetX = Math.min(18, cardWidth * 0.09)
    const insetY = 12
    this.questionText.x = imageW + insetX
    this.questionText.style.fontSize = layout.questionFontSize
    this.questionText.style.wordWrapWidth = Math.max(1, cardWidth - insetX * 2)
    this.questionText.style.breakWords = true
    this.questionCounter.x = this.questionText.x
    this.questionCounter.style.fontSize = layout.questionCounterFontSize
    this.questionCounter.style.wordWrap = true
    this.questionCounter.style.wordWrapWidth = this.questionText.style.wordWrapWidth
    const counterGap = 6
    const counterHeight = this.questionCounter.height
    const maxTextHeight = layout.bottomBarHeight - counterGap - counterHeight - 2 * insetY - 16
    while (this.questionText.height > maxTextHeight && this.questionText.style.fontSize > 12) {
      this.questionText.style.fontSize -= 1
    }
    this.questionText.y = -(counterGap + counterHeight) / 2
    this.questionCounter.y = this.questionText.y + this.questionText.height / 2 + counterGap
    this.questionCard.clear()
    if (this.hasQuestion) {
      const cardTop = this.questionText.y - this.questionText.height / 2 - insetY
      const cardHeight = this.questionText.height + counterGap + counterHeight + 2 * insetY
      this.questionCard
        .roundRect(imageW + 2, cardTop + 3, cardWidth, cardHeight, 14)
        .fill({ color: this.palette.border, alpha: 0.45 })
        .roundRect(imageW, cardTop, cardWidth, cardHeight, 14)
        .fill(0xffffff)
        .stroke({ color: this.palette.border, width: 2 })
    }
  }

  private _onResize = (): void => {
    if (this.destroyed) return
    const { width, height } = this.pixiApp.getScreenSize()
    this.layoutManager.updateLayout(width, height)
    this._layoutAll()
    // Reposition clouds if present
    if (this.cloudButtons.length > 0) {
      const options = this.cloudButtons.map((b) => b.option)
      void this._buildAnswerClouds(options)
    }
  }

  private _onTimerTick = (payload: TimerEventPayload): void => {
    if (payload.timerId !== QUESTION_TIMER_ID) return
    this.updateTimerDisplay(payload.remaining ?? 0, payload.duration)
  }

  private _clearQuestionImage(): void {
    if (this.questionImage) {
      this.questionContainer.removeChild(this.questionImage)
      // GifSprite.destroy takes a destroy-source flag. Keep the cached frames for later turns.
      this.questionImage.destroy()
      this.questionImage = null
      this.questionImageSize = null
    }
  }

  private _hex(color: string | number): number {
    if (typeof color === 'number') return color
    const cleaned = color.replace('#', '')
    return parseInt(
      cleaned.length === 3 ? cleaned.split('').map((c) => c + c).join('') : cleaned,
      16
    )
  }

  public destroy(): void {
    this.destroyed = true
    this._clearFeedback()
    this.cancelPrompts()
    this._clearQuestionImage()
    this.eventBus.off(ENGINE_EVENTS.RESIZED, this._onResize)
    this.eventBus.off(TIMER_EVENTS.TIMER_TICK, this._onTimerTick)
    this.view.destroy({ children: true })
  }
}
