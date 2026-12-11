import {
  Application,
  Assets,
  Container,
  DisplacementFilter,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  type FederatedPointerEvent,
  Texture,
  type Ticker,
  TilingSprite,
} from 'pixi.js'
import { ensureFontIsLoaded } from '@/lib/pixi-engine/utils/ensureFontIsLoaded'
import type { GrammarFocus } from '@/lib/pixi-games/sentence-builder/content'
import { drawCrocodile, drawHeadingDots, mixWhite } from './crocodile'
import {
  biteQuestions,
  type BiteKind,
  type BiteQuestion,
  type ChomperMode,
  type PlayerCount,
} from './content'
import { swimFrames, type SwimFrame } from './swimContent'
import { SWIM_DOCK_MARGIN, SWIM_SLOT_EDGE, drawSwimDocks, keepOutOfSwimDocks, swimDocksFor, type SwimDock } from './swimDocks'
import { SWIM_CRATE_IMAGE, SWIM_PICKUP_MS, SWIM_POWER_MS, SWIM_POWERUPS, type SwimPowerup } from './swimPowerups'
import { SwimWake } from './swimWake'
import { SWIM_SPRITE_SIZE, swimSpriteUrl } from './swimSprites'
import {
  BITE_ROUND_MS,
  BITE_ROUNDS,
  DEFAULT_SWIM_MATCH,
  KEY_LABEL,
  ROTATION_SPEED,
  STUN_MS,
  keysForPlayers,
  swimBubblePool,
  swimChoices,
  swimMatch,
  swimRoundWinners,
  takeRoundQueue,
  type SwimInput,
  type SwimMatchSettings,
  type SwimRoundResult,
  type SwimScore,
  type TableEdge,
} from './round'

const INK = 0x114257
const PAPER = 0xf7fbff
const GOOD = 0xdcfce7
const GOOD_INK = 0x15803d
const BAD = 0xdc2626
const ANGLES = (Math.PI * 2) / 10
const PULSE = (Math.PI * 2) / 4
export const PLAYER_COLORS = [0xff6b6b, 0x14919b, 0xe09b12, 0x7c5cbf]

/** Sentence Swim poses. Idle is frame 0. */
const SWIM_FILE_IDS = [0, 1, 2, 3, 5] as const
const SWIM_POSE = [0, 2, 1, 3, 5, 3, 2] as const
const SWIM_FRAME_MS = 150
const SWIM_WAVE_OVERLAY = '/images/sentence_swim/wave_overlay.png'
const SWIM_DISPLACEMENT_MAP = '/images/sentence_swim/displacement_map.png'
/** Bite poses, played once on contact. */
const BITE_FILE_IDS = [0, 1, 2] as const
const BITE_FRAME_MS = 100
/**
 * 768px art, snout toward the top of the image. This scale puts the nose
 * just past the eat radius after the swim actor scale.
 */
const SWIM_SPRITE_SCALE = 0.18
const SWIM_RECOVERY_MS = 1000
const SWIM_SPEED = { keyboard: 0.28, touch: 0.35 }

export const SEATS: Record<PlayerCount, { x: number; y: number; edge: TableEdge }[]> = {
  2: [
    { x: 0.18, y: 0.74, edge: 'bottom' },
    { x: 0.82, y: 0.26, edge: 'top' },
  ],
  3: [
    { x: 0.22, y: 0.82, edge: 'bottom' },
    { x: 0.84, y: 0.58, edge: 'right' },
    { x: 0.24, y: 0.28, edge: 'top' },
  ],
  4: [
    { x: 0.18, y: 0.82, edge: 'bottom' },
    { x: 0.84, y: 0.78, edge: 'right' },
    { x: 0.16, y: 0.22, edge: 'left' },
    { x: 0.82, y: 0.18, edge: 'top' },
  ],
}

const EDGE_ROTATION: Record<TableEdge, number> = { bottom: 0, top: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }

interface SwimFloat {
  view: Container
  x: number
  y: number
  hw: number
  hh: number
  heading: number
  speed: number
}

interface SwimPickup extends SwimFloat {
  power: SwimPowerup
  expiresAt: number
}

interface Token extends SwimFloat {
  shadow: Graphics
  body: Graphics
  label: Text
  text: string
  correct: boolean
  power: 'reverse' | 'skip' | null
  angle: number
  phase: number
  near: boolean
  good: boolean
  hidden: boolean
}

interface Chomper {
  index: number
  name: string
  color: number
  score: number
  anchorX: number
  anchorY: number
  dir: number
  view: Container
  facing: Container
  face: Graphics
  powerHalo: Graphics
  sprite: Sprite | null
  /** `this.now` when the current swim cycle started, or -1 while still. */
  swimStarted: number
  /** `this.now` when the bite started, or -1 when not biting. */
  biteStarted: number
  badge: Container
  badgeBg: Graphics
  badgeText: Text
  mouth: number
  stunUntil: number
  missUntil: number
  jx: number
  jy: number
  knob: Graphics | null
  lunge: { t0: number; dir: number; hit: boolean } | null
  x: number
  y: number
  thrusting: boolean
  swimPointer: { id: number; x: number; y: number } | null
  seq: string[]
  built: number
  totalBuilt: number
  done: Set<string>
  choices: string[]
  lockUntil: number
  swimming: boolean
  touchedBubbles: Set<Token>
  touchedOpponents: Set<number>
  powerUntil: Record<SwimPowerup, number>
  joy: Container
  keyLabel: Text
  heading: Graphics
  slots: Container
  edge: TableEdge
  keyCode: string
}

export interface WordChompersOptions {
  mode: ChomperMode
  focus: GrammarFocus
  biteKind: BiteKind
  players: PlayerCount
  sounds: boolean
  swimInput: SwimInput
  swimMatchSettings?: SwimMatchSettings
}

export interface WordChompersHooks {
  onStatus?: (text: string) => void
  onSwimRound?: (round: number) => void
  onSwimRoundResult?: (result: SwimRoundResult) => void
  onSwimComplete?: (scores: SwimScore[]) => void
}

type Phase = 'countdown' | 'bite' | 'swim' | 'toast' | 'final'

function tableRotation(y: number, height: number): number {
  const mid = height * 0.5
  const band = Math.max(24, height * 0.06)
  if (y <= mid - band) return Math.PI
  if (y >= mid + band) return 0
  return ((mid + band - y) / (band * 2)) * Math.PI
}

export class WordChompersGame {
  sounds: boolean
  over = false

  private readonly handleTick: (ticker: Ticker) => void
  private readonly handleResize: () => void
  private destroyed = false
  private built = false
  private ticking = false
  private paused = false
  private now = 0
  private phase: Phase = 'countdown'
  private phaseUntil = 0
  private countdownStep = 0
  private roundIndex = 0
  private globalDir = 1
  private pendingSkip = false
  private immuneUntil = 0
  private stretch = 150
  private compact = false
  private joyRadius = 50
  private swimDocks: SwimDock[] = []
  private lastW = 0
  private lastH = 0
  private resolution = 1
  private bannerUntil: number | null = null
  private aim: Chomper | null = null
  private biteQueue: BiteQuestion[] = []
  private swimQueue: SwimFrame[] = []
  private readonly swimMatchSettings: SwimMatchSettings
  private question: BiteQuestion | null = null
  private swimFrame: SwimFrame | null = null
  private missed: string[] = []
  private words: Token[] = []
  private swimPickup: SwimPickup | null = null
  private nextSwimPickupAt = 0
  private nextSwimPower: SwimPowerup = 'immunity'
  private swimCrateTexture: Texture | null = null
  private players: Chomper[] = []
  private flying: { view: Container; player: Chomper; t0: number; fromX: number; fromY: number }[] = []
  private audioContext: AudioContext | null = null
  private swimControlListeners?: AbortController
  private readonly onKeyDown = (event: KeyboardEvent) => this.handleKey(event, true)
  private readonly onKeyUp = (event: KeyboardEvent) => this.handleKey(event, false)

  private bg!: Graphics
  private bubbles!: Graphics
  private currents!: Container
  private swimWake?: SwimWake
  private dockArt!: Graphics
  private water?: Sprite
  private waves?: { crests: TilingSprite; reflections: TilingSprite }
  private waveDisplacement?: { sprite: Sprite; filter: DisplacementFilter }
  private world!: Container
  private hud!: Container
  private clueTop!: Container
  private clueBottom!: Container
  private clueTopText!: Text
  private clueBottomText!: Text
  private clueTopBg!: Graphics
  private clueBottomBg!: Graphics
  private clueTopShadow!: Graphics
  private clueBottomShadow!: Graphics
  private dots!: Graphics
  private timerView!: Container
  private timerTrack!: Graphics
  private timerArc!: Graphics
  private timerText!: Text
  private banner!: Container
  private bannerBg!: Graphics
  private bannerShadow!: Graphics
  private bannerTop!: Text
  private bannerBottom!: Text
  private scoreBoard!: Container
  private finalView!: Container
  private swimTextures: Map<number, Texture> | null = null
  private biteTextures: Texture[] | null = null
  private swimTextureUrls: string[] = []

  constructor(
    private readonly app: Application,
    private readonly options: WordChompersOptions,
    private readonly hooks: WordChompersHooks = {}
  ) {
    this.sounds = options.sounds
    this.swimMatchSettings = options.swimMatchSettings ?? DEFAULT_SWIM_MATCH
    this.handleTick = (ticker) => this.update(ticker)
    this.handleResize = () => {
      if (!this.destroyed && this.built) this.layout()
    }
    if (options.mode === 'swim') {
      this.swimControlListeners = new AbortController()
      const { signal } = this.swimControlListeners
      const canvas = app.canvas
      canvas.addEventListener('pointerdown', this.onSwimPointerDown, { signal })
      canvas.addEventListener('pointermove', this.onSwimPointerMove, { signal })
      canvas.addEventListener('pointerup', this.onSwimPointerEnd, { signal })
      canvas.addEventListener('pointercancel', this.onSwimPointerEnd, { signal })
      canvas.addEventListener('lostpointercapture', this.onSwimPointerEnd, { signal })
      window.addEventListener('blur', this.resetSwimControls, { signal })
      if (options.swimInput === 'keyboard') {
        window.addEventListener('keydown', this.onKeyDown, { signal })
        window.addEventListener('keyup', this.onKeyUp, { signal })
      }
    }
  }

  async init() {
    await ensureFontIsLoaded('Grandstander', '700 32px')
    if (this.destroyed) return
    this.resolution = Math.min(window.devicePixelRatio || 1, 2)
    const waterTextures = await this.loadSwimTextures()
    if (this.destroyed) return
    this.prepareQueue()
    this.buildStage()
    if (waterTextures) this.buildSwimWaves(...waterTextures)
    this.buildPlayers()
    this.layout()
    this.app.renderer.on('resize', this.handleResize)
    this.app.ticker.add(this.handleTick)
    this.ticking = true
    this.built = true
    this.beginRound()
  }

  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    if (this.ticking) this.app.ticker.remove(this.handleTick)
    if (this.built) this.app.renderer.off('resize', this.handleResize)
    this.app.stage.removeAllListeners()
    this.swimControlListeners?.abort()
    this.resetSwimControls()
    window.speechSynthesis?.cancel()
    void this.audioContext?.close()
    if (!this.built) {
      this.releaseSwimTextures()
      return
    }
    this.bg.destroy()
    this.bubbles.destroy()
    this.currents.destroy({ children: true })
    this.swimWake?.destroy()
    this.dockArt.destroy()
    this.water?.destroy({ texture: true, textureSource: true })
    this.waveDisplacement?.filter.destroy()
    this.waveDisplacement?.sprite.destroy()
    this.world.destroy({ children: true })
    this.hud.destroy({ children: true })
    this.releaseSwimTextures()
  }

  private async loadSwimTextures() {
    if (this.options.mode !== 'swim') return
    const textures = new Map<number, Texture>()
    const bites: Texture[] = []
    const crate = Assets.load<Texture>(SWIM_CRATE_IMAGE).catch(() => null)
    const water = Promise.all([
      Assets.load<Texture>(SWIM_WAVE_OVERLAY).catch(() => null),
      Assets.load<Texture>(SWIM_DISPLACEMENT_MAP).catch(() => null),
    ])
    const frameUrls = SWIM_FILE_IDS.map((id) => swimSpriteUrl('swim', id))
    const biteUrls = BITE_FILE_IDS.map((id) => swimSpriteUrl('bite', id))
    this.swimTextureUrls = [...frameUrls, ...biteUrls]
    await Promise.all([
      ...SWIM_FILE_IDS.map(async (id, index) => {
        const url = frameUrls[index]
        if (!url) return
        textures.set(id, await Assets.load<Texture>(url))
      }),
      ...BITE_FILE_IDS.map(async (_id, index) => {
        const url = biteUrls[index]
        if (!url) return
        bites[index] = await Assets.load<Texture>(url)
      }),
    ])
    if (this.destroyed) {
      if (this.swimTextureUrls.length > 0) this.releaseSwimTextures()
      return
    }
    this.swimTextures = textures
    this.biteTextures = bites
    const [crateTexture, waterTextures] = await Promise.all([crate, water])
    if (this.destroyed) return
    this.swimCrateTexture = crateTexture
    return waterTextures
  }

  private releaseSwimTextures() {
    const urls = this.swimTextureUrls
    this.swimTextureUrls = []
    this.swimTextures = null
    this.biteTextures = null
    for (const url of urls) void Assets.unload(url)
  }

  /** Snout-up art, rotated so the nose points along +x like the drawn crocodile. */
  private makeSwimSprite(): Sprite | null {
    const idle = this.swimTextures?.get(0)
    if (!idle) return null
    const sprite = new Sprite(idle)
    sprite.anchor.set(0.5)
    sprite.rotation = Math.PI / 2
    // The hit and wake distances still use the original 768px animation coordinates.
    sprite.scale.set(SWIM_SPRITE_SCALE * 768 / SWIM_SPRITE_SIZE)
    return sprite
  }

  setPaused(paused: boolean) {
    this.paused = paused
    if (paused) this.resetSwimControls()
  }

  advanceSwimRound() {
    if (this.destroyed || this.paused || this.options.mode !== 'swim' || this.phase !== 'toast') return
    this.advanceRound()
  }

  private advanceRound() {
    this.roundIndex += 1
    this.beginRound()
  }

  private prepareQueue() {
    if (this.options.mode === 'bite') {
      this.biteQueue = takeRoundQueue(biteQuestions(this.options.focus, this.options.biteKind), BITE_ROUNDS)
    } else {
      this.swimQueue = swimFrames(this.options.focus).slice(0, this.swimMatchSettings.rounds)
    }
  }

  private buildStage() {
    this.bg = new Graphics()
    this.bubbles = new Graphics()
    this.currents = new Container()
    this.currents.eventMode = 'none'
    this.dockArt = new Graphics()
    this.world = new Container()
    this.world.sortableChildren = true
    this.hud = new Container()
    this.app.stage.addChild(this.bg, this.currents)
    if (this.options.mode === 'swim') {
      this.swimWake = new SwimWake()
      this.swimWake.eventMode = 'none'
      this.app.stage.addChild(this.swimWake)
    }
    this.app.stage.addChild(this.bubbles, this.dockArt, this.world, this.hud)
    this.app.stage.eventMode = 'static'
    this.app.stage.on('pointerdown', (event) => this.onTap(event))

    this.clueTopShadow = new Graphics()
    this.clueTopBg = new Graphics()
    this.clueTopText = this.makeLabel('', 30)
    this.clueTop = new Container()
    this.clueTop.visible = this.options.mode === 'bite'
    this.clueTop.addChild(this.clueTopShadow, this.clueTopBg, this.clueTopText)
    this.clueBottomShadow = new Graphics()
    this.clueBottomBg = new Graphics()
    this.clueBottomText = this.makeLabel('', 30)
    this.clueBottom = new Container()
    this.clueBottom.visible = this.options.mode === 'bite'
    this.clueBottom.addChild(this.clueBottomShadow, this.clueBottomBg, this.clueBottomText)

    this.dots = new Graphics()
    this.timerTrack = new Graphics()
    this.timerArc = new Graphics()
    this.timerText = this.makeLabel('', 26)
    this.timerView = new Container()
    this.timerView.addChild(this.timerTrack, this.timerArc, this.timerText)
    this.timerView.visible = false
    this.bannerShadow = new Graphics()
    this.bannerBg = new Graphics()
    this.bannerTop = this.makeLabel('', 26)
    this.bannerBottom = this.makeLabel('', 26)
    this.banner = new Container()
    this.banner.addChild(this.bannerShadow, this.bannerBg, this.bannerTop, this.bannerBottom)
    this.banner.visible = false
    this.scoreBoard = new Container()
    this.scoreBoard.visible = false
    this.finalView = new Container()
    this.finalView.visible = false
    this.hud.addChild(
      this.clueTop,
      this.clueBottom,
      this.dots,
      this.timerView,
      this.banner,
      this.scoreBoard,
      this.finalView
    )
  }

  private buildPlayers() {
    const swim = this.options.mode === 'swim'
    const keyboard = swim && this.options.swimInput === 'keyboard'
    const keys = keysForPlayers(this.options.players)
    SEATS[this.options.players].forEach((seat, index) => {
      const color = PLAYER_COLORS[index]
      const view = new Container()
      view.eventMode = 'none'
      view.zIndex = 3
      const facing = new Container()
      const face = new Graphics()
      const powerHalo = new Graphics()
      const heading = new Graphics()
      const sprite = this.makeSwimSprite()
      facing.addChild(powerHalo)
      if (sprite) facing.addChild(sprite)
      facing.addChild(face, heading)
      view.addChild(facing)

      const badge = new Container()
      badge.eventMode = 'none'
      badge.zIndex = 6
      const badgeBg = new Graphics()
      const badgeText = this.makeLabel('1', 20)
      badge.addChild(badgeBg, badgeText)

      const joy = new Container()
      joy.eventMode = 'none'
      joy.visible = swim
      joy.zIndex = 5
      const joyBg = new Graphics()
      const keyLabel = this.makeLabel('', 14)
      const knob = keyboard ? null : new Graphics()
      joy.addChild(joyBg, keyLabel)
      if (knob) joy.addChild(knob)

      const slots = new Container()
      slots.eventMode = 'none'
      slots.visible = swim
      slots.zIndex = 4

      const player: Chomper = {
        index,
        name: `Player ${index + 1}`,
        color,
        score: 0,
        anchorX: 0,
        anchorY: 0,
        dir: -Math.PI / 2,
        view,
        facing,
        face,
        powerHalo,
        sprite,
        swimStarted: -1,
        biteStarted: -1,
        badge,
        badgeBg,
        badgeText,
        mouth: 0,
        stunUntil: 0,
        missUntil: 0,
        jx: 0,
        jy: 0,
        knob,
        lunge: null,
        x: 0,
        y: 0,
        thrusting: false,
        swimPointer: null,
        seq: [],
        built: 0,
        totalBuilt: 0,
        done: new Set(),
        choices: [],
        lockUntil: 0,
        swimming: false,
        touchedBubbles: new Set(),
        touchedOpponents: new Set(),
        powerUntil: { immunity: 0, radioactive: 0 },
        joy,
        keyLabel,
        heading,
        slots,
        edge: seat.edge,
        keyCode: keys[seat.edge] ?? '',
      }
      if (!sprite) drawCrocodile(face, color, 0, false)
      drawHeadingDots(heading, color, sprite ? Math.round(390 * SWIM_SPRITE_SCALE) + 6 : 46)
      heading.visible = swim
      this.paintBadge(player)
      this.world.addChild(view, badge, joy, slots)
      this.players.push(player)
    })
  }

  private makeLabel(text: string, size: number) {
    const label = new Text({
      text,
      resolution: this.resolution,
      style: {
        fontFamily: 'Grandstander',
        fontSize: size,
        fontWeight: '700',
        fill: INK,
        align: 'center',
      },
    })
    label.anchor.set(0.5)
    return label
  }

  private layout() {
    const width = this.app.screen.width
    const height = this.app.screen.height
    if (width < 10 || height < 10) return
    if (width !== this.lastW || height !== this.lastH) this.swimWake?.reset()
    const wasCompact = this.compact
    this.compact = this.options.mode === 'swim' && (Math.min(width, height) < 560 || width < 500)
    this.stretch = Math.max(120, Math.min(190, Math.min(width, height) * 0.34))
    this.app.stage.hitArea = new Rectangle(0, 0, width, height)
    const swim = this.options.mode === 'swim'
    const seats = SEATS[this.options.players]
    this.swimDocks = swim ? swimDocksFor(width, height, this.options.players) : []
    if (swim) {
      const dockRadius = this.swimDocks[0].radius
      this.joyRadius = this.options.swimInput === 'keyboard' ? Math.min(37, dockRadius * 0.64) : dockRadius
      drawSwimDocks(this.dockArt, this.swimDocks)
    }
    this.players.forEach((player, index) => {
      const dock = this.swimDocks[index]
      const homeX = dock ? dock.x + Math.cos(dock.facing) * (dock.radius + 34) : seats[index].x * width
      const homeY = dock ? dock.y + Math.sin(dock.facing) * (dock.radius + 34) : seats[index].y * height
      if (swim && this.phase === 'swim' && this.lastW > 0) {
        player.x = (player.x / this.lastW) * width
        player.y = (player.y / this.lastH) * height
      } else if (this.phase !== 'swim') {
        player.x = homeX
        player.y = homeY
      }
      player.anchorX = homeX
      player.anchorY = homeY
      if (dock) {
        player.joy.position.set(dock.x, dock.y)
        if (this.options.swimInput === 'keyboard') player.joy.rotation = EDGE_ROTATION[player.edge]
        this.paintButton(player, this.joyRadius)
        if (this.swimFrame && wasCompact !== this.compact) this.syncSlots(player)
        else this.placeSlots(player)
      }
      if (this.phase !== 'swim') {
        const centerX = width / 2
        const centerY = height / 2
        player.dir = Math.atan2(centerY - player.anchorY, centerX - player.anchorX)
        player.view.position.set(player.x, player.y)
      }
    })
    this.drawBackground()
    if (!swim) this.layoutClues()
    this.layoutTimer()
    if (swim) {
      for (const item of this.swimFloats()) {
        if (this.lastW > 0 && this.lastH > 0) {
          item.x = item.x / this.lastW * width
          item.y = item.y / this.lastH * height
        }
      }
      for (const word of this.words) this.paintWord(word)
      this.spaceSwimWords()
    }
    if (this.phase === 'bite') this.updateBiteWords(0)
    if (this.phase === 'final') this.drawFinal()
    this.lastW = width
    this.lastH = height
  }

  private drawBackground() {
    const width = this.app.screen.width
    const height = this.app.screen.height
    this.bg.clear()
    if (this.options.mode === 'bite') {
      this.bg.rect(0, 0, width, height).fill(PAPER)
      this.bg.circle(width * 0.08, height * 0.1, width * 0.2).fill({ color: 0xbae6fd, alpha: 0.45 })
      this.bg.circle(width * 0.92, height * 0.12, width * 0.18).fill({ color: 0xddd0ff, alpha: 0.35 })
      this.bg.ellipse(width / 2, height / 2, width * 0.34, height * 0.28).fill(0xe7f5ff)
      this.bg.ellipse(width / 2, height / 2, width * 0.34, height * 0.28).stroke({ width: 8, color: 0xc5e4f7 })
      for (const player of this.players) {
        this.bg.circle(player.anchorX, player.anchorY, 58).fill({ color: player.color, alpha: 0.16 })
      }
      this.bubbles.visible = false
      return
    }
    if (!this.water) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const context = canvas.getContext('2d')
      if (context) {
        const gradient = context.createLinearGradient(12, 0, 110, 128)
        gradient.addColorStop(0, '#8befde')
        gradient.addColorStop(0.55, '#48c5dc')
        gradient.addColorStop(1, '#2896c5')
        context.fillStyle = gradient
        context.fillRect(0, 0, canvas.width, canvas.height)
        this.water = new Sprite(Texture.from(canvas))
        this.app.stage.addChildAt(this.water, 0)
      }
    }
    if (this.water) {
      this.water.width = width
      this.water.height = height
    } else {
      this.bg.rect(0, 0, width, height).fill(0x48c5dc)
    }
    this.layoutSwimWaves(width, height)
    this.bubbles.visible = true
    this.drawWaterDetails()
  }

  private buildSwimWaves(wave: Texture | null, displacement: Texture | null) {
    if (!wave) return
    const crests = new TilingSprite({ texture: wave, alpha: 0.9 })
    const reflections = new TilingSprite({ texture: wave, alpha: 0.43, tileRotation: -0.48 })
    this.waves = { crests, reflections }
    this.currents.addChild(reflections, crests)

    if (displacement) {
      const sprite = new Sprite({ texture: displacement, eventMode: 'none' })
      const filter = new DisplacementFilter({ sprite, scale: { x: 28, y: 18 } })
      this.waveDisplacement = { sprite, filter }
      this.app.stage.addChildAt(sprite, this.app.stage.getChildIndex(this.currents))
      this.currents.filters = [filter]
    }
  }

  private layoutSwimWaves(width: number, height: number) {
    if (this.waves) {
      const scale = Math.max(0.46, Math.min(1, Math.min(width, height) / 700))
      this.waves.crests.setSize(width, height)
      this.waves.crests.tileScale.set(scale)
      this.waves.reflections.setSize(width, height)
      this.waves.reflections.tileScale.set(scale * 0.78)
      // Keep the map over the entire viewport as it drifts.
      this.waveDisplacement?.sprite.setSize(width + 160, height + 128)
      return
    }
    for (const child of this.currents.removeChildren()) child.destroy()
    const ripples = new Graphics()
    const step = Math.max(74, Math.min(width, height) * 0.17)
    for (let row = -1; row <= height / step + 1; row += 1) {
      for (let col = -1; col <= width / step + 1; col += 1) {
        const x = (col + (row % 2) * 0.5) * step
        const y = (row + Math.cos(col * 3 + row) * 0.16) * step
        ripples.moveTo(x - step * 0.4, y)
          .bezierCurveTo(x - step * 0.12, y + 16, x + step * 0.1, y - 18, x + step * 0.46, y - 6)
          .stroke({ width: 9, color: 0xe7fffa, alpha: 0.09, cap: 'round' })
          .moveTo(x - step * 0.31, y + 2)
          .bezierCurveTo(x - step * 0.09, y + 13, x + step * 0.11, y - 13, x + step * 0.38, y - 8)
          .stroke({ width: 2, color: 0xe7fffa, alpha: 0.25, cap: 'round' })
      }
    }
    this.currents.addChild(ripples)
  }

  private drawWaterDetails() {
    const width = this.app.screen.width
    const height = this.app.screen.height
    if (this.waves) {
      const time = this.now / 1000
      this.waves.crests.tilePosition.set(time * 11, time * 5)
      this.waves.reflections.tilePosition.set(106 - time * 7, 64 - time * 4)
      this.waveDisplacement?.sprite.position.set(-80 + Math.sin(time * 0.45) * 68, -64 + Math.cos(time * 0.37) * 52)
    } else {
      this.currents.position.set(Math.sin(this.now / 2500) * 24, Math.cos(this.now / 1800) * 9)
    }
    this.bubbles.clear()
    const seeds = [
      [0.18, 0.3, 4],
      [0.72, 0.42, 6],
      [0.4, 0.62, 3],
      [0.84, 0.55, 4],
      [0.28, 0.78, 5],
    ] as const
    for (const [x, y, radius] of seeds) {
      const drift = ((this.now / 40 + y * 200) % (height * 0.7)) / height
      this.bubbles.circle(x * width, ((y + 1 - drift) % 1) * height, radius).fill({ color: 0xffffff, alpha: 0.55 })
      this.bubbles.circle(x * width - 2, ((y + 1 - drift) % 1) * height - 2, 2).fill({ color: 0xffffff, alpha: 0.9 })
    }
  }

  private placeSlots(player: Chomper) {
    const { width, height } = this.app.screen
    const horizontal = player.edge === 'bottom' || player.edge === 'top'
    const farEdge = player.edge === 'bottom' || player.edge === 'right'
    const span = horizontal ? width : height
    const depth = horizontal ? height : width
    let start = 8
    let end = span - 8
    for (const dock of this.swimDocks) {
      const cross = horizontal ? dock.y : dock.x
      if ((cross > depth / 2) !== farEdge) continue
      const along = horizontal ? dock.x : dock.y
      if (along < span / 2) start = Math.max(start, along + dock.radius + 8)
      else end = Math.min(end, along - dock.radius - 8)
    }
    const naturalWidth = Math.max(1, player.slots.width / (player.slots.scale.x || 1))
    const scale = Math.min(1, Math.max(1, end - start) / naturalWidth)
    const half = naturalWidth * scale / 2
    const home = this.swimDocks[player.index]
    const homeAlong = home ? (horizontal ? home.x : home.y) : span / 2
    const shift = Math.min(86, span * 0.12) * Math.sign(homeAlong - span / 2)
    const center = Math.max(start + half, Math.min(end - half, span / 2 + shift))
    const edge = farEdge ? depth - SWIM_SLOT_EDGE : SWIM_SLOT_EDGE
    player.slots.scale.set(scale)
    player.slots.position.set(horizontal ? center : edge, horizontal ? edge : center)
    player.slots.rotation = EDGE_ROTATION[player.edge]
  }

  private paintButton(player: Chomper, radius: number) {
    const bg = player.joy.children[0] as Graphics
    bg.clear()
    const keyboard = this.options.swimInput === 'keyboard'
    if (keyboard) {
      const pressed = player.thrusting || player.swimPointer !== null
      bg.circle(0, 0, radius)
        .fill({ color: pressed ? player.color : 0xffffff, alpha: 0.94 })
        .stroke({ width: 3, color: player.color })
      player.keyLabel.text = KEY_LABEL[player.keyCode] ?? ''
      player.keyLabel.style.fontSize = radius > 36 ? 13 : 10
      player.keyLabel.style.fill = pressed ? 0xffffff : INK
    } else {
      bg.circle(0, 0, radius).fill({ color: 0xf4ffe2, alpha: 0.58 }).stroke({ width: 3, color: player.color })
      player.keyLabel.text = ''
      if (player.knob) {
        player.knob.clear()
        player.knob.circle(0, 0, radius * 0.34).fill(player.color)
      }
    }
  }

  private placeClue(card: Container, shadow: Graphics, bg: Graphics, title: Text, top: boolean) {
    const { width, height } = this.app.screen
    const maxWidth = Math.min(width * 0.8, 860)
    title.style.wordWrap = true
    title.style.wordWrapWidth = maxWidth - 28
    const cardW = Math.min(maxWidth, Math.max(120, title.width + 28))
    const cardH = title.height + 22
    shadow.clear()
    shadow.roundRect(-cardW / 2 + 4, -cardH / 2 + 4, cardW, cardH, 18).fill(INK)
    bg.clear()
    bg.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 18).fill(0xffffff).stroke({ width: 3, color: INK })
    title.position.set(0, 0)
    const cardY = top ? 28 + cardH / 2 : height - 28 - cardH / 2
    card.position.set(width / 2, cardY)
    card.rotation = top ? Math.PI : 0
  }

  private layoutClues() {
    this.placeClue(this.clueTop, this.clueTopShadow, this.clueTopBg, this.clueTopText, true)
    this.placeClue(this.clueBottom, this.clueBottomShadow, this.clueBottomBg, this.clueBottomText, false)
  }

  private setClue(text: string) {
    this.clueTopText.text = text
    this.clueBottomText.text = text
    this.layoutClues()
  }

  private beginRound() {
    if (this.destroyed) return
    this.swimWake?.reset()
    const total = this.options.mode === 'bite' ? this.biteQueue.length : this.swimQueue.length
    if (this.roundIndex >= total) {
      this.showFinal()
      return
    }
    this.clearTokens()
    this.banner.visible = false
    this.scoreBoard.visible = false
    this.bannerUntil = null
    this.globalDir = 1
    this.immuneUntil = 0
    this.finalView.visible = false
    this.clueTop.visible = this.options.mode === 'bite'
    this.clueBottom.visible = this.options.mode === 'bite'
    this.dots.visible = false
    this.timerView.visible = false
    for (const player of this.players) {
      player.lunge = null
      player.mouth = 0
      player.stunUntil = 0
      player.missUntil = 0
      player.view.alpha = 1
      player.view.visible = true
      player.badge.visible = true
      this.paintChomper(player)
      if (this.options.mode === 'swim') {
        player.seq = []
        player.built = 0
        player.done.clear()
        player.touchedBubbles.clear()
        player.touchedOpponents.clear()
        player.choices = []
        player.lockUntil = 0
        player.biteStarted = -1
        player.x = player.anchorX
        player.y = player.anchorY
        player.dir = Math.atan2(this.app.screen.height / 2 - player.y, this.app.screen.width / 2 - player.x)
        player.slots.visible = true
      }
    }
    if (this.options.mode === 'bite') {
      this.question = this.biteQueue[this.roundIndex]
      this.setClue(this.question.clue)
      this.aim = this.pickAim()
      this.hooks.onStatus?.(`Round ${this.roundIndex + 1}. ${this.question.clue.split('___').join('blank')}`)
    } else {
      this.swimFrame = this.swimQueue[this.roundIndex]
      for (const player of this.players) this.syncSlots(player)
      this.hooks.onSwimRound?.(this.roundIndex + 1)
      this.hooks.onStatus?.(`Round ${this.roundIndex + 1} of ${total}. ${this.swimMatchSettings.secondsPerRound} seconds to build sentences.`)
    }
    this.phase = 'countdown'
    this.countdownStep = 3
    this.phaseUntil = this.now + 700
    this.dots.visible = false
    this.drawCountdown()
  }

  private pickAim() {
    if (!this.pendingSkip) return this.players[Math.floor(Math.random() * this.players.length)]
    this.pendingSkip = false
    const lowest = Math.min(...this.players.map((player) => player.score))
    const last = this.players.filter((player) => player.score === lowest)
    this.immuneUntil = -1
    return last[Math.floor(Math.random() * last.length)]
  }

  private startPlaying() {
    this.dots.visible = false
    this.timerView.visible = false
    if (this.options.mode === 'bite' && this.question && this.aim) {
      this.spawnBiteWords(this.question, this.aim)
      this.updateBiteWords(0)
      this.phase = 'bite'
      this.phaseUntil = this.now + BITE_ROUND_MS
      if (this.immuneUntil === -1) {
        this.immuneUntil = this.now + 1500
        this.showMessage('Answer is safe for a moment', this.now + 1300)
      }
      return
    }
    if (this.swimFrame) {
      for (const player of this.players) this.refreshSwimChoices(player)
      this.syncSwimWords()
      this.phase = 'swim'
      this.phaseUntil = this.now + this.swimMatchSettings.secondsPerRound * 1000
      this.nextSwimPickupAt = this.now + 6000 + Math.random() * 4000
      this.nextSwimPower = Math.random() < 0.5 ? 'immunity' : 'radioactive'
    }
  }

  private spawnBiteWords(question: BiteQuestion, aim: Chomper) {
    const centerX = this.app.screen.width / 2
    const centerY = this.app.screen.height / 2
    const target = Math.atan2(aim.anchorY - centerY, aim.anchorX - centerX)
    const choices = [
      { text: question.answer, correct: true, angle: target, phase: Math.PI / 2, power: null as Token['power'] },
      ...question.decoys.map((text, index) => ({
        text,
        correct: false,
        angle: target + ((index + 1) * Math.PI * 2) / (question.decoys.length + 1),
        phase: Math.random() * Math.PI * 2,
        power: null as Token['power'],
      })),
    ]
    if (Math.random() < 0.35) {
      choices.push({
        text: '',
        correct: false,
        angle: Math.random() * Math.PI * 2,
        phase: Math.random() * Math.PI * 2,
        power: Math.random() < 0.5 ? 'reverse' : 'skip',
      })
    }
    for (const choice of takeRoundQueue(choices, choices.length)) {
      const token = this.makeToken(choice.text, choice.correct, choice.power)
      token.angle = choice.angle
      token.phase = choice.phase
      this.words.push(token)
    }
  }

  private refreshSwimChoices(player: Chomper) {
    if (!this.swimFrame) return
    const { sentences } = this.swimFrame
    if (player.seq.length === 0 && player.done.size === sentences.length) player.done.clear()
    player.choices = swimChoices(sentences, player.seq, player.done, Infinity)
  }

  private syncSwimWords() {
    if (!this.swimFrame) return
    const wanted = new Set(swimBubblePool(
      this.swimFrame.vocabularyBySlot, this.players, this.words.map((word) => word.text)
    ))
    this.words = this.words.filter((word) => {
      if (wanted.has(word.text)) return true
      word.view.destroy({ children: true })
      return false
    })
    const visible = new Set(this.words.map((word) => word.text))
    for (const text of wanted) {
      if (visible.has(text)) continue
      const token = this.makeToken(text, false, null)
      token.heading = Math.random() * Math.PI * 2
      token.speed = 7 + Math.random() * 5
      this.placeFish(token)
      this.words.push(token)
    }
    this.spaceSwimWords()
  }

  private swimFloats(): SwimFloat[] {
    return this.swimPickup ? [...this.words, this.swimPickup] : this.words
  }

  private fishBounds(token: SwimFloat) {
    const { width, height } = this.app.screen
    // Keep the drifting words out of the slot rows. Swimmers can still reach this water.
    const slotMargin = SWIM_SLOT_EDGE + 16
    const left = this.options.players === 4 ? slotMargin : 8
    const right = this.options.players > 2 ? slotMargin : 8
    const insetY = Math.min(height * 0.41, slotMargin + token.hh)
    return {
      minX: Math.min(width * 0.39, left + token.hw), maxX: width - Math.min(width * 0.39, right + token.hw),
      minY: insetY, maxY: height - insetY,
    }
  }

  private placeFish(token: SwimFloat) {
    const { minX, maxX, minY, maxY } = this.fishBounds(token)
    const { width, height } = this.app.screen
    let best = -Infinity
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const x = minX + Math.random() * (maxX - minX)
      const y = minY + Math.random() * (maxY - minY)
      const gap = Math.min(
        Math.hypot(x - width / 2, y - height / 2) - token.hw - 35,
        ...this.players.map((player) => Math.hypot(x - player.x, y - player.y) - token.hw - 36),
        ...this.swimDocks.map((dock) => Math.hypot(x - dock.x, y - dock.y) - dock.radius - token.hw),
        ...this.swimFloats().map((word) => {
          // The bubbles are wider than they are tall.
          return Math.hypot(x - word.x, (y - word.y) * 1.6) - token.hw - word.hw
        })
      )
      if (gap <= best) continue
      best = gap
      token.x = x
      token.y = y
    }
    token.view.position.set(token.x, token.y)
  }

  private makeToken(text: string, correct: boolean, power: Token['power']): Token {
    const view = new Container()
    view.eventMode = 'none'
    view.zIndex = 2
    const shadow = new Graphics()
    const body = new Graphics()
    const label = this.makeLabel(text, this.options.mode === 'swim' ? 24 : 28)
    view.addChild(shadow, body, label)
    const token: Token = {
      view,
      shadow,
      body,
      label,
      text,
      correct,
      power,
      x: 0,
      y: 0,
      hw: 40,
      hh: 24,
      angle: 0,
      phase: 0,
      near: false,
      good: false,
      heading: 0,
      speed: 30,
      hidden: false,
    }
    this.paintWord(token)
    this.world.addChild(view)
    return token
  }

  private paintWord(token: Token) {
    if (token.power) {
      this.paintPower(token)
      return
    }
    const swim = this.options.mode === 'swim'
    if (swim) {
      token.label.style.fontSize = this.compact ? 15 : 16
      token.hw = Math.max(21, token.label.width / 2 + 11)
      token.hh = this.compact ? 15 : 17
      token.shadow.clear()
      token.shadow.ellipse(0, 3, token.hw, token.hh).fill({ color: INK, alpha: 0.19 })
      token.body.clear()
      token.body.ellipse(0, 0, token.hw, token.hh)
        .fill({ color: 0xf1ffff, alpha: 0.97 }).stroke({ width: 2, color: 0x24718a })
      token.label.position.set(0, 0)
      return
    }
    const width = Math.max(84, token.label.width + 32)
    const height = Math.max(46, token.label.height + 16)
    token.hw = width / 2
    token.hh = height / 2
    const fill = token.good ? GOOD : 0xffffff
    const border = token.good || token.near ? GOOD_INK : INK
    token.shadow.clear()
    token.shadow.roundRect(-width / 2 + 4, -height / 2 + 4, width, height, height / 2).fill({ color: INK, alpha: 0.9 })
    token.body.clear()
    token.body.roundRect(-width / 2, -height / 2, width, height, height / 2).fill(fill).stroke({ width: 3, color: border })
    token.label.position.set(0, 0)
  }

  private paintPower(token: Token) {
    token.label.text = ''
    token.hw = 28
    token.hh = 28
    token.shadow.clear()
    token.shadow.roundRect(-24, -24, 56, 56, 16).fill({ color: INK, alpha: 0.9 })
    token.body.clear()
    const fill = token.power === 'reverse' ? 0x2f7df6 : BAD
    token.body.roundRect(-28, -28, 56, 56, 16).fill(fill).stroke({ width: 4, color: 0xf5c542 })
    if (token.power === 'reverse') {
      token.body.poly([0, -16, 12, -2, 4, -2, 4, 8, -4, 8, -4, -2, -12, -2]).fill(0xffffff)
      token.body.poly([0, 16, -12, 2, -4, 2, -4, -8, 4, -8, 4, 2, 12, 2]).fill(0xffffff)
    } else {
      token.body.circle(0, 0, 14).stroke({ width: 4, color: 0xffffff })
      token.body.poly([-13, 7, -7, 13, 13, -7, 7, -13]).fill(0xffffff)
    }
  }

  private update(ticker: Ticker) {
    if (this.paused || this.destroyed || !this.built) return
    const width = this.app.screen.width
    const height = this.app.screen.height
    if (width < 10 || height < 10) return
    this.now += this.options.mode === 'swim' ? Math.min(ticker.elapsedMS, 1000) : Math.min(ticker.deltaMS, 100)
    const dt = Math.min(ticker.deltaMS, 50) / 1000
    if (this.bannerUntil !== null && this.now >= this.bannerUntil && this.phase !== 'toast') {
      this.banner.visible = false
      this.bannerUntil = null
    }
    if (this.options.mode === 'swim') {
      this.drawWaterDetails()
      this.drawTimer()
    }
    this.placePlayers(dt)
    this.swimWake?.draw(this.now)

    if (this.phase === 'countdown') {
      this.drawCountdown()
      if (this.now >= this.phaseUntil) {
        if (this.countdownStep <= 1) this.startPlaying()
        else {
          this.countdownStep -= 1
          this.phaseUntil = this.now + 700
        }
      }
      return
    }
    if (this.phase === 'toast') {
      if (this.options.mode === 'swim') this.updateFlies()
      if (this.now >= this.phaseUntil) this.advanceRound()
      return
    }
    if (this.phase === 'bite') {
      this.updateBiteWords(dt)
      for (const player of this.players) this.updateLunge(player)
      if (this.phase === 'bite' && this.now >= this.phaseUntil) this.endBite(null)
      return
    }
    if (this.phase === 'swim') this.updateSwim(dt)
    this.updateFlies()
  }

  private placePlayers(dt: number) {
    const width = this.app.screen.width
    const height = this.app.screen.height
    const actor = this.options.mode === 'swim' ? (this.compact ? 0.72 : 0.64) : 1
    let refill = false
    for (const player of this.players) {
      let swimming = false
      if (this.phase === 'swim') {
        const previous = { x: player.x, y: player.y }
        const stunned = this.now < player.stunUntil
        const keyboard = this.options.swimInput === 'keyboard'
        const radioactive = this.now < player.powerUntil.radioactive
        const speed = Math.min(width, height) * SWIM_SPEED[this.options.swimInput] * (radioactive ? 1.2 : 1)
        if (keyboard) {
          const moving = !stunned && (player.thrusting || player.swimPointer !== null)
          swimming = moving
          if (moving) {
            player.x += Math.cos(player.dir) * speed * dt
            player.y += Math.sin(player.dir) * speed * dt
          } else if (!stunned) {
            player.dir += ROTATION_SPEED * (radioactive ? 1.5 : 1) * dt
          }
        } else {
          const pushed = player.jx !== 0 || player.jy !== 0
          swimming = !stunned && pushed
          if (swimming) {
            player.dir = Math.atan2(player.jy, player.jx)
            player.x += player.jx * speed * dt
            player.y += player.jy * speed * dt
          }
        }
        const edge = Math.min(12, Math.min(width, height) * 0.2)
        keepOutOfSwimDocks(player, this.swimDocks, 8, {
          minX: edge, maxX: width - edge, minY: edge, maxY: height - edge,
        }, previous)
        if (swimming && Math.hypot(player.x - previous.x, player.y - previous.y) > 0.25) {
          const tail = player.sprite ? 370 * SWIM_SPRITE_SCALE * actor + 5 : 32
          this.swimWake?.leaveRipple(
            player.index,
            player.x - Math.cos(player.dir) * tail,
            player.y - Math.sin(player.dir) * tail,
            player.dir,
            this.now,
          )
        }
        if (keyboard) this.paintButton(player, this.joyRadius)
        if ((player.powerUntil.immunity > 0 && this.now >= player.powerUntil.immunity)
          || (player.powerUntil.radioactive > 0 && this.now >= player.powerUntil.radioactive)) {
          if (this.now >= player.powerUntil.immunity) player.powerUntil.immunity = 0
          if (this.now >= player.powerUntil.radioactive) player.powerUntil.radioactive = 0
          this.paintSwimPowers(player)
        }
      }
      player.swimming = swimming
      this.poseSwimmer(player, swimming)
      const bob = Math.sin(this.now / 280 + player.index) * 3
      player.view.scale.set(actor)
      player.view.position.set(player.x, player.y + bob)
      if (!player.lunge) {
        player.facing.rotation = player.dir
        player.facing.position.set(0, 0)
        if (player.mouth > 0 && this.options.mode === 'swim') {
          player.mouth = Math.max(0, player.mouth - dt * 3.2)
          player.facing.scale.set(1 + player.mouth * 0.1, 1 - player.mouth * 0.08)
          this.paintChomper(player)
        } else if (player.mouth <= 0) {
          player.facing.scale.set(1)
        }
      }
      if (this.now >= player.stunUntil) player.view.alpha = 1
      if (player.missUntil > 0 && this.now >= player.missUntil) {
        player.missUntil = 0
        this.paintChomper(player)
      }
      const back = player.dir + Math.PI
      const tailReach = player.sprite ? 370 * SWIM_SPRITE_SCALE * actor + 20 : 0
      const badgeGap = Math.max(this.compact ? 34 : 36, tailReach)
      let badgeX = player.view.x + Math.cos(back) * badgeGap
      let badgeY = player.view.y + Math.sin(back) * badgeGap
      if (this.options.mode === 'swim') {
        const half = player.badgeBg.width / 2 + 3
        badgeX = Math.max(half, Math.min(width - half, badgeX))
        badgeY = Math.max(19, Math.min(height - 19, badgeY))
      }
      player.badge.position.set(badgeX, badgeY)
      player.badge.rotation = player.y < height * 0.5 ? Math.PI : 0
      if (this.phase === 'swim' && player.lockUntil > 0 && this.now >= player.lockUntil) {
        player.seq = []
        player.lockUntil = 0
        this.refreshSwimChoices(player)
        this.syncSlots(player)
        refill = true
      }
    }
    if (refill) this.syncSwimWords()
  }

  private updateBiteWords(dt: number) {
    const width = this.app.screen.width
    const height = this.app.screen.height
    const centerX = width / 2
    const centerY = height / 2
    const halfW = width / 2 - width * 0.08
    const halfH = height / 2 - height * 0.16
    for (const word of this.words) {
      if (word.hidden) continue
      word.angle += dt * ANGLES * this.globalDir
      word.phase += (dt * PULSE) / 2
      const cosine = Math.cos(word.angle)
      const sine = Math.sin(word.angle)
      const reach = Math.min(
        Math.abs(cosine) > 1e-4 ? halfW / Math.abs(cosine) : 1e9,
        Math.abs(sine) > 1e-4 ? halfH / Math.abs(sine) : 1e9
      )
      const scale = 0.22 + 0.7 * Math.abs(Math.sin(word.phase))
      let x = centerX + cosine * reach * scale
      let y = centerY + sine * reach * scale
      let near = false
      for (const player of this.players) {
        const dx = x - player.anchorX
        const dy = y - player.anchorY
        const distance = Math.hypot(dx, dy)
        const gate = this.stretch * 0.78
        if (distance < gate) {
          const ux = distance > 6 ? dx / distance : Math.cos(player.dir)
          const uy = distance > 6 ? dy / distance : Math.sin(player.dir)
          x = player.anchorX + ux * gate
          y = player.anchorY + uy * gate
        }
        if (distance < this.stretch + 48) near = true
      }
      word.x = x
      word.y = y
      word.view.position.set(x, y)
      word.view.rotation = tableRotation(y, height)
      if (word.near !== near) {
        word.near = near
        this.paintWord(word)
      }
    }
  }

  private updateLunge(player: Chomper) {
    const lunge = player.lunge
    if (!lunge) return
    const elapsed = this.now - lunge.t0
    let amount = 0
    if (elapsed < 150) amount = elapsed / 150
    else if (elapsed < 220) amount = 1
    else if (elapsed < 420) amount = 1 - (elapsed - 220) / 200
    const distance = amount * this.stretch
    player.facing.rotation = lunge.dir
    player.facing.position.set(Math.cos(lunge.dir) * distance, Math.sin(lunge.dir) * distance)
    player.facing.scale.set(1 + 0.14 * amount)
    if (Math.abs(amount - player.mouth) > 0.08) {
      player.mouth = amount
      this.paintChomper(player)
    }
    if (!lunge.hit && elapsed <= 220 && this.phase === 'bite') {
      const mouthX = player.anchorX + Math.cos(lunge.dir) * (distance + 34)
      const mouthY = player.anchorY + Math.sin(lunge.dir) * (distance + 34)
      let best: Token | null = null
      let bestDist = 40
      for (const word of this.words) {
        if (word.hidden) continue
        const dx = Math.max(Math.abs(mouthX - word.x) - word.hw, 0)
        const dy = Math.max(Math.abs(mouthY - word.y) - word.hh, 0)
        const dist = Math.hypot(dx, dy)
        if (dist <= bestDist) {
          bestDist = dist
          best = word
        }
      }
      if (best) {
        lunge.hit = true
        lunge.t0 = this.now - 220
        this.resolveBite(player, best)
      }
    } else if (!lunge.hit && elapsed > 220) {
      lunge.hit = true
      this.stun(player, false)
    }
    if (elapsed >= 420) {
      player.lunge = null
      player.mouth = 0
      player.facing.position.set(0, 0)
      player.facing.scale.set(1)
      this.paintChomper(player)
    }
  }

  private resolveBite(player: Chomper, word: Token) {
    if (word.power) {
      this.activatePower(word)
      return
    }
    if (word.correct) {
      if (this.now < this.immuneUntil) {
        this.stun(player, false)
        return
      }
      word.good = true
      this.paintWord(word)
      this.endBite(player)
      return
    }
    this.stun(player, true)
  }

  private activatePower(word: Token) {
    word.hidden = true
    word.view.visible = false
    if (word.power === 'reverse') {
      this.globalDir *= -1
      this.showMessage('Words turned around', this.now + 1100)
    } else {
      this.pendingSkip = true
      this.showMessage('Next round protects the answer', this.now + 1100)
    }
    this.playCue('nibble')
  }

  private endBite(player: Chomper | null) {
    if (this.phase !== 'bite' || !this.question) return
    this.phase = 'toast'
    this.phaseUntil = this.now + 2800
    for (const chomper of this.players) chomper.lunge = null
    if (player) {
      player.score += 1
      this.paintBadge(player)
      this.showMessage(`${player.name} got it!\n${this.question.example}`, null)
      this.playCue('complete')
    } else {
      this.missed.push(this.question.answer)
      const correct = this.words.find((word) => word.correct)
      if (correct) {
        correct.good = true
        this.paintWord(correct)
      }
      this.showMessage(`Time is up!\n${this.question.example}`, null)
    }
  }

  private updateSwim(dt: number) {
    const frame = this.swimFrame
    if (!frame) return
    if (this.now >= this.phaseUntil) {
      this.endSwim()
      return
    }
    this.updateSwimPickup()
    for (const word of this.swimFloats()) {
      const { minX, maxX, minY, maxY } = this.fishBounds(word)
      word.heading += (Math.random() - 0.5) * dt * 3
      word.x += Math.cos(word.heading) * word.speed * dt
      word.y += Math.sin(word.heading) * word.speed * dt
      if (word.x < minX || word.x > maxX) {
        word.heading = Math.PI - word.heading
        word.x = Math.max(minX, Math.min(maxX, word.x))
      }
      if (word.y < minY || word.y > maxY) {
        word.heading = -word.heading
        word.y = Math.max(minY, Math.min(maxY, word.y))
      }
    }
    this.spaceSwimWords()
    this.collectSwimPickup()
    this.resolveSwimmerBites()

    const contacts: { player: Chomper; word: Token; distance: number; fits: boolean }[] = []
    for (const player of this.players) {
      if (!player.swimming || player.stunUntil > this.now || player.lockUntil > this.now) continue
      const touching = new Set<Token>()
      const nose = this.swimNose(player)
      for (const word of this.words) {
        const distance = Math.hypot((nose.x - word.x) / (word.hw + 3), (nose.y - word.y) / (word.hh + 3))
        if (distance > 1) continue
        touching.add(word)
        const fits = player.choices.includes(word.text)
        if (fits || !player.touchedBubbles.has(word)) contacts.push({ player, word, distance, fits })
      }
      player.touchedBubbles = touching
    }
    const fed = new Set<Chomper>()
    for (const { player, word, fits } of contacts.sort((a, b) => Number(b.fits) - Number(a.fits) || a.distance - b.distance)) {
      if (fed.has(player) || word.hidden || player.stunUntil > this.now) continue
      if (fits && this.eatFish(player, word)) fed.add(player)
      else if (this.canStunSwimmer(player) && swimMatch(frame.sentences, [...player.seq, word.text]) === 'reject') {
        this.snapBite(player)
        this.stun(player, false)
      }
    }
    if (fed.size > 0) {
      this.words = this.words.filter((word) => {
        if (!word.hidden) return true
        word.view.destroy({ children: true })
        return false
      })
      this.syncSwimWords()
    }
  }

  private swimNose(player: Chomper) {
    const reach = (player.sprite ? 380 * SWIM_SPRITE_SCALE : 46) * player.view.scale.x
    return { x: player.view.x + Math.cos(player.dir) * reach, y: player.view.y + Math.sin(player.dir) * reach }
  }

  private canStunSwimmer(player: Chomper): boolean {
    const recovered = player.stunUntil === 0 || this.now >= player.stunUntil + SWIM_RECOVERY_MS
    return recovered && this.now >= player.powerUntil.immunity
  }

  private resolveSwimmerBites() {
    const victims = new Set<Chomper>()
    // Read every bite before applying any stun, so two opposing bites can both land.
    for (const attacker of this.players) {
      if (!attacker.swimming || this.now < attacker.stunUntil) continue
      const nose = this.swimNose(attacker)
      const touching = new Set<number>()
      let victim: Chomper | undefined
      let closest = Infinity
      for (const target of this.players) {
        if (target === attacker) continue
        const dx = nose.x - target.view.x
        const dy = nose.y - target.view.y
        const cos = Math.cos(target.dir)
        const sin = Math.sin(target.dir)
        const along = dx * cos + dy * sin
        const across = dy * cos - dx * sin
        const scale = target.view.scale.x
        const front = (target.sprite ? 380 * SWIM_SPRITE_SCALE : 46) * scale
        const distance = Math.hypot(along - Math.max(-front * 0.72, Math.min(front, along)), across)
        if (distance > 16 * scale) continue
        touching.add(target.index)
        if (attacker.touchedOpponents.has(target.index) || !this.canStunSwimmer(target) || distance >= closest) continue
        victim = target
        closest = distance
      }
      attacker.touchedOpponents = touching
      if (victim) {
        this.snapBite(attacker)
        victims.add(victim)
      }
    }
    for (const victim of victims) this.stun(victim, false)
  }

  private updateSwimPickup() {
    if (this.swimPickup && this.now >= this.swimPickup.expiresAt) this.clearSwimPickup()
    if (this.swimPickup || this.now < this.nextSwimPickupAt || this.phaseUntil - this.now < 3000) return

    const power = this.nextSwimPower
    const { glyph, color, label } = SWIM_POWERUPS[power]
    const view = new Container()
    view.eventMode = 'none'
    view.zIndex = 2
    view.addChild(new Graphics().circle(0, 0, 25).fill({ color, alpha: 0.38 })
      .roundRect(-19, -19, 38, 38, 8).fill(0xb98649).stroke({ color: INK, width: 2 }))
    if (this.swimCrateTexture) {
      const crate = new Sprite(this.swimCrateTexture)
      crate.anchor.set(0.5)
      crate.width = crate.height = 38
      view.addChild(crate)
    }
    const plate = new Graphics().circle(0, 0, 15).fill(color).stroke({ color: INK, width: 2 })
    view.addChild(plate, this.makeLabel(glyph, 20))
    const pickup: SwimPickup = {
      view, power, expiresAt: this.now + SWIM_PICKUP_MS, x: 0, y: 0,
      hw: 22, hh: 22, speed: 18, heading: Math.random() * Math.PI * 2,
    }
    this.placeFish(pickup)
    this.swimPickup = pickup
    this.world.addChild(view)
    this.nextSwimPower = power === 'immunity' ? 'radioactive' : 'immunity'
    this.nextSwimPickupAt = this.now + 9000 + Math.random() * 5000
    this.hooks.onStatus?.(`${label} crate in the pool.`)
  }

  private collectSwimPickup() {
    const pickup = this.swimPickup
    if (!pickup) return
    let winner: Chomper | undefined
    let closest = pickup.hw + 3
    for (const player of this.players) {
      if (!player.swimming || this.now < player.stunUntil) continue
      const nose = this.swimNose(player)
      const distance = Math.hypot(nose.x - pickup.x, nose.y - pickup.y)
      if (distance >= closest) continue
      closest = distance
      winner = player
    }
    if (!winner) return
    winner.powerUntil[pickup.power] = this.now + SWIM_POWER_MS
    this.paintSwimPowers(winner)
    this.snapBite(winner)
    this.beep(1047, 0.15)
    this.hooks.onStatus?.(`${winner.name} picked up ${SWIM_POWERUPS[pickup.power].label}.`)
    this.clearSwimPickup()
  }

  private clearSwimPickup() {
    this.swimPickup?.view.destroy({ children: true })
    this.swimPickup = null
  }

  private paintSwimPowers(player: Chomper) {
    player.powerHalo.clear()
    const reach = player.sprite ? 380 * SWIM_SPRITE_SCALE : 46
    if (this.now < player.powerUntil.radioactive) {
      const color = SWIM_POWERUPS.radioactive.color
      player.powerHalo.ellipse(0, 0, reach + 5, reach * 0.45)
        .fill({ color, alpha: 0.27 }).stroke({ color, width: 4 })
    }
    if (this.now < player.powerUntil.immunity) {
      const color = SWIM_POWERUPS.immunity.color
      player.powerHalo.ellipse(0, 0, reach + 9, reach * 0.55)
        .fill({ color, alpha: 0.25 }).stroke({ color, width: 5 })
    }
  }

  private spaceSwimWords() {
    // Separate the wider word bubbles along their elliptical outlines as they drift.
    const floats = this.swimFloats()
    for (let index = 0; index < floats.length; index += 1) {
      const word = floats[index]
      for (let otherIndex = index + 1; otherIndex < floats.length; otherIndex += 1) {
        const other = floats[otherIndex]
        const dx = other.x - word.x || 0.01
        const dy = other.y - word.y
        const gap = Math.hypot(dx / (word.hw + other.hw + 8), dy / (word.hh + other.hh + 8))
        if (gap >= 1) continue
        const push = (1 / gap - 1) * 0.5
        word.x -= dx * push
        word.y -= dy * push
        other.x += dx * push
        other.y += dy * push
      }
    }
    const { width, height } = this.app.screen
    const timerRadius = this.compact ? 28 : 40
    for (const word of floats) {
      const bounds = this.fishBounds(word)
      const dx = word.x - width / 2
      const dy = word.y - height / 2 || 0.01
      const timerGap = Math.hypot(dx / (word.hw + timerRadius + 6), dy / (word.hh + timerRadius + 6))
      if (timerGap < 1) {
        word.x = width / 2 + dx / timerGap
        word.y = height / 2 + dy / timerGap
      }
      keepOutOfSwimDocks(word, this.swimDocks, word.hw, bounds)
      word.view.position.set(word.x, word.y)
      word.view.rotation = word !== this.swimPickup && word.y < height / 2 ? Math.PI : 0
    }
  }

  private eatFish(player: Chomper, fish: Token): boolean {
    const frame = this.swimFrame
    if (!frame) return false
    const next = [...player.seq, fish.text]
    const match = swimMatch(frame.sentences, next)
    if (match === 'reject') return false
    this.snapBite(player)
    player.seq = next
    this.launchWord(player, fish)
    fish.hidden = true
    this.playCue('nibble')
    if (match === 'complete') {
      player.done.add(next.join(' '))
      player.built += 1
      player.totalBuilt += 1
      player.lockUntil = this.now + 650
      player.choices = []
      this.playCue('complete')
    } else {
      this.refreshSwimChoices(player)
    }
    this.syncSlots(player)
    return true
  }

  private snapBite(player: Chomper) {
    const bite = player.sprite && this.biteTextures?.[0]
    if (player.sprite && bite) {
      player.biteStarted = this.now
      player.mouth = 0
      player.facing.scale.set(1)
      player.sprite.texture = bite
      return
    }
    player.mouth = 1
    player.facing.scale.set(1.12, 0.9)
    this.paintChomper(player)
  }

  private endSwim() {
    if (this.phase !== 'swim') return
    this.phase = 'toast'
    this.resetSwimControls()
    this.phaseUntil = this.hooks.onSwimRoundResult ? Infinity : this.now + 1800
    this.timerView.visible = false
    this.banner.visible = false
    this.clearTokens()
    for (const player of this.players) {
      player.powerUntil.immunity = 0
      player.powerUntil.radioactive = 0
      player.powerHalo.clear()
    }
    const winners = swimRoundWinners(this.players).map((index) => this.players[index])
    for (const winner of winners) {
      winner.score += 1
      this.paintBadge(winner)
    }
    const title = winners.length === 1 ? `${winners[0].name} wins`
      : winners.length > 1 ? 'Round tied' : 'No sentences this round'
    if (this.hooks.onSwimRoundResult) {
      this.hooks.onSwimRoundResult({
        round: this.roundIndex + 1,
        scores: this.players.map((player) => ({
          player: player.index + 1,
          sentences: player.built,
          winner: winners.includes(player),
        })),
      })
    } else this.showRoundScores(title)
    this.hooks.onStatus?.(title)
    this.playCue('round')
  }

  private syncSlots(player: Chomper) {
    const frame = this.swimFrame
    player.slots.removeChildren().forEach((child) => child.destroy({ children: true }))
    if (!frame) return
    let cursor = 0
    const compact = this.compact
    const height = compact ? 26 : 34
    const cellFont = compact ? 13 : 16
    const filledColor = mixWhite(player.color, 0.68)
    for (let index = 0; index < frame.slots.length; index += 1) {
      const filled = index < player.seq.length
      const active = index === player.seq.length
      const word = filled ? player.seq[index] : frame.slots[index]
      const label = this.makeLabel(word, filled ? cellFont : cellFont - 3)
      label.style.fill = filled ? 0x071f34 : active ? INK : 0x507183
      const width = Math.max(compact ? 26 : 42, label.width + (compact ? 10 : 14))
      const cell = new Container()
      const plate = new Graphics()
      plate
        .roundRect(0, 0, width, height, 10)
        .fill(filled ? filledColor : active ? 0xffffff : 0xf0f8fa)
        .stroke({ width: active ? 4 : 3, color: player.color })
      label.position.set(width / 2, height / 2)
      cell.addChild(plate, label)
      cell.position.set(cursor, 0)
      player.slots.addChild(cell)
      cursor += width + 6
    }
    const tally = this.makeLabel(String(player.built), compact ? 21 : 27)
    tally.style.fill = 0x071f34
    const tallyWidth = Math.max(compact ? 29 : 37, tally.width + 14)
    const tallyPlate = new Graphics()
      .roundRect(cursor, 0, tallyWidth, height, height / 2)
      .fill(player.color)
      .stroke({ width: 2, color: INK })
    tally.position.set(cursor + tallyWidth / 2, height / 2)
    player.slots.addChild(tallyPlate, tally)
    const rowWidth = cursor + tallyWidth
    player.slots.pivot.set(rowWidth / 2, height / 2)
    this.placeSlots(player)
  }

  private stun(player: Chomper, losePoint: boolean) {
    if (losePoint && player.score > 0) {
      player.score -= 1
      this.paintBadge(player)
    }
    player.stunUntil = this.now + STUN_MS
    player.missUntil = this.now + 360
    player.view.alpha = 0.45
    this.paintChomper(player)
    this.playCue('bump')
  }

  private paintChomper(player: Chomper) {
    if (player.sprite) {
      player.face.clear()
      if (this.now < player.missUntil) {
        player.face.circle(8, 0, 400 * SWIM_SPRITE_SCALE).stroke({ width: 5, color: BAD })
      }
      return
    }
    drawCrocodile(player.face, player.color, player.mouth, this.now < player.missUntil)
  }

  /** Hold frame 0 while still. Loop the swim poses at 150ms while moving. A bite plays once at 100ms per frame. */
  private poseSwimmer(player: Chomper, swimming: boolean) {
    const sprite = player.sprite
    const textures = this.swimTextures
    if (!sprite || !textures) return
    if (player.biteStarted >= 0 && this.biteTextures) {
      const index = Math.floor((this.now - player.biteStarted) / BITE_FRAME_MS)
      const frame = this.biteTextures[index]
      if (frame) {
        if (sprite.texture !== frame) sprite.texture = frame
        return
      }
      player.biteStarted = -1
    }
    const idle = textures.get(0)
    if (!swimming) {
      player.swimStarted = -1
      if (idle && sprite.texture !== idle) sprite.texture = idle
      return
    }
    if (player.swimStarted < 0) player.swimStarted = this.now
    const pose = SWIM_POSE[Math.floor((this.now - player.swimStarted) / SWIM_FRAME_MS) % SWIM_POSE.length]
    const texture = (pose === undefined ? idle : textures.get(pose)) ?? idle
    if (texture && sprite.texture !== texture) sprite.texture = texture
  }

  private paintBadge(player: Chomper) {
    player.badgeText.text = player.score > 0 ? `${player.index + 1} · ${player.score}` : String(player.index + 1)
    const width = Math.max(36, player.badgeText.width + 16)
    const height = 32
    player.badgeBg.clear()
    player.badgeBg.roundRect(-width / 2, -height / 2, width, height, 12).fill(player.color).stroke({ width: 3, color: INK })
  }

  private onTap(event: FederatedPointerEvent) {
    if (this.phase !== 'bite' || this.paused) return
    this.resumeAudio()
    let nearest = this.players[0]
    let best = Number.POSITIVE_INFINITY
    for (const player of this.players) {
      const distance = Math.hypot(event.globalX - player.anchorX, event.globalY - player.anchorY)
      if (distance < best) {
        best = distance
        nearest = player
      }
    }
    if (!nearest || this.now < nearest.stunUntil || nearest.lunge) return
    let dir = nearest.dir
    if (best > 48) {
      const aim = Math.atan2(event.globalY - nearest.anchorY, event.globalX - nearest.anchorX)
      const delta = Math.atan2(Math.sin(aim - nearest.dir), Math.cos(aim - nearest.dir))
      dir = nearest.dir + Math.max(-1, Math.min(1, delta))
    }
    nearest.lunge = { t0: this.now, dir, hit: false }
    nearest.mouth = 0.2
    this.paintChomper(nearest)
  }

  private readonly onSwimPointerDown = (event: PointerEvent) => {
    const touch = this.options.swimInput === 'touch'
    const ready = this.phase === 'swim' || (touch && this.phase === 'countdown')
    if (!ready || this.paused || event.button !== 0) return
    if (this.players.some((player) => player.swimPointer?.id === event.pointerId)) return
    const point = { x: 0, y: 0 }
    this.app.renderer.events.mapPositionToPoint(point, event.clientX, event.clientY)
    const index = this.swimDocks.findIndex((dock) => {
      const dx = Math.abs(point.x - dock.x)
      const dy = Math.abs(point.y - dock.y)
      // The square reaches the corner of the screen and covers the whole lily pad.
      return touch ? Math.max(dx, dy) <= dock.radius + SWIM_DOCK_MARGIN : Math.hypot(dx, dy) <= this.joyRadius + 6
    })
    const player = this.players[index]
    if (!player || player.swimPointer) return
    this.app.canvas.setPointerCapture(event.pointerId)
    player.swimPointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
    this.resumeAudio()
  }

  private readonly onSwimPointerMove = (event: PointerEvent) => {
    if (this.options.swimInput !== 'touch') return
    const player = this.players.find((item) => item.swimPointer?.id === event.pointerId)
    const origin = player?.swimPointer
    if (!player || !origin) return
    // Use the first press as neutral while keeping the drawn base fixed.
    const dx = event.clientX - origin.x
    const dy = event.clientY - origin.y
    const distance = Math.hypot(dx, dy)
    const travel = Math.min(34, this.joyRadius * 0.64)
    const deadZone = Math.min(5, travel * 0.16)
    const scale = distance > deadZone ? Math.min(1, (distance - deadZone) / (travel - deadZone)) / distance : 0
    const x = dx * scale
    const y = dy * scale
    player.jx = x * 0.9
    player.jy = y * 0.9
    player.knob?.position.set(x * this.joyRadius * 0.6, y * this.joyRadius * 0.6)
  }

  private readonly onSwimPointerEnd = (event: PointerEvent) => {
    const player = this.players.find((item) => item.swimPointer?.id === event.pointerId)
    if (player) this.releaseSwimPointer(player)
  }

  private releaseSwimPointer(player: Chomper) {
    const pointer = player.swimPointer
    if (!pointer) return
    player.swimPointer = null
    player.jx = 0
    player.jy = 0
    player.knob?.position.set(0, 0)
    const canvas = this.app.canvas
    if (canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id)
  }

  private readonly resetSwimControls = () => {
    for (const player of this.players) {
      player.thrusting = false
      this.releaseSwimPointer(player)
    }
  }

  private handleKey(event: KeyboardEvent, down: boolean) {
    if (this.options.mode !== 'swim' || this.options.swimInput !== 'keyboard') return
    if (this.paused || this.destroyed) return
    if (down && (this.phase !== 'swim' || event.target instanceof HTMLButtonElement)) return
    if (event.repeat) return
    const player = this.players.find((item) => item.keyCode === event.code)
    if (!player) return
    event.preventDefault()
    this.resumeAudio()
    player.thrusting = down
  }

  private scoreChip(player: Chomper, value: number) {
    const chip = new Container()
    const name = this.makeLabel(`Player ${player.index + 1}`, 16)
    name.position.set(0, -46)
    const circle = new Graphics()
    circle.circle(0, 0, 28).fill(player.color).stroke({ width: 3, color: INK })
    const score = this.makeLabel(String(value), 22)
    chip.addChild(name, circle, score)
    return chip
  }

  private showRoundScores(title: string) {
    this.scoreBoard.removeChildren().forEach((child) => child.destroy({ children: true }))
    const chips = this.players.map((player) => this.scoreChip(player, player.built))
    const heading = this.makeLabel(title, 24)
    heading.position.set(0, -72)
    const step = 85
    const width = Math.max(218, chips.length * step + 16)
    const card = new Graphics().roundRect(-width / 2, -94, width, 151, 18)
      .fill(0xf4fdff).stroke({ width: 3, color: INK })
    this.scoreBoard.addChild(card, heading)
    chips.forEach((chip, index) => {
      chip.position.set((index - (chips.length - 1) / 2) * step, 8)
      this.scoreBoard.addChild(chip)
    })
    this.scoreBoard.position.set(this.app.screen.width / 2, this.app.screen.height / 2)
    this.scoreBoard.scale.set(Math.min(1, (this.app.screen.width - 16) / width))
    this.scoreBoard.visible = true
  }

  private showMessage(text: string, until: number | null) {
    this.bannerTop.text = text
    this.bannerBottom.text = text
    this.bannerUntil = until
    this.banner.visible = true
    const width = this.app.screen.width
    const maxWidth = Math.min(width * 0.7, 640)
    this.bannerTop.style.wordWrap = true
    this.bannerBottom.style.wordWrap = true
    this.bannerTop.style.wordWrapWidth = maxWidth - 36
    this.bannerBottom.style.wordWrapWidth = maxWidth - 36
    const cardW = Math.min(maxWidth, Math.max(220, this.bannerBottom.width + 36))
    const cardH = this.bannerBottom.height * 2 + 36
    this.bannerShadow.clear()
    this.bannerShadow.roundRect(-cardW / 2 + 4, -cardH / 2 + 4, cardW, cardH, 20).fill(INK)
    this.bannerBg.clear()
    this.bannerBg.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, 20).fill(0xffffff).stroke({ width: 3, color: INK })
    this.bannerTop.position.set(0, -cardH / 4)
    this.bannerBottom.position.set(0, cardH / 4)
    this.bannerTop.rotation = Math.PI
    this.banner.position.set(width / 2, this.app.screen.height / 2)
  }

  private layoutTimer() {
    this.timerView.position.set(this.app.screen.width / 2, this.app.screen.height / 2)
  }

  private drawTimer() {
    const running = this.phase === 'swim'
    this.timerView.visible = running
    if (!running) return
    const remaining = Math.max(0, this.phaseUntil - this.now)
    this.paintRing(Math.min(0.99999, remaining / (this.swimMatchSettings.secondsPerRound * 1000)), String(Math.ceil(remaining / 1000)))
  }

  private drawCountdown() {
    this.timerView.visible = true
    const progress = Math.max(0.08, (this.phaseUntil - this.now) / 700)
    this.paintRing(progress, String(this.countdownStep))
  }

  private paintRing(progress: number, label: string) {
    if (this.timerText.text !== label) this.timerText.text = label
    this.timerText.style.fontSize = this.compact ? 18 : 26
    const radius = this.compact ? 28 : 40
    const bar = this.compact ? 5 : 7
    const rim = radius - bar / 2
    this.timerTrack.clear()
    this.timerTrack.circle(0, 0, radius - bar).fill({ color: 0xffffff, alpha: 0.94 })
    this.timerTrack.circle(0, 0, rim).stroke({ width: bar, color: 0xd7e8f2 })
    this.timerArc.clear()
    if (progress > 0.01) {
      const start = -Math.PI / 2
      this.timerArc
        .moveTo(0, -rim)
        .arc(0, 0, rim, start, start + progress * Math.PI * 2, false)
        .stroke({ width: bar, color: 0x49c8ff, cap: 'round' })
    }
  }

  private showFinal() {
    this.phase = 'final'
    this.over = true
    this.clearTokens()
    this.banner.visible = false
    this.scoreBoard.visible = false
    this.dots.visible = false
    this.timerView.visible = false
    this.clueTop.visible = false
    this.clueBottom.visible = false
    for (const player of this.players) {
      player.view.visible = false
      player.badge.visible = false
      player.joy.visible = false
      player.slots.visible = false
    }
    if (this.options.mode === 'swim' && this.hooks.onSwimComplete) {
      this.hooks.onSwimComplete(this.players.map((player) => ({
        player: player.index + 1,
        roundsWon: player.score,
        sentences: player.totalBuilt,
      })))
      return
    }
    this.drawFinal()
    this.hooks.onStatus?.('Game over')
  }

  private drawFinal() {
    this.finalView.visible = true
    this.finalView.removeChildren().forEach((child) => child.destroy({ children: true }))
    const width = this.app.screen.width
    const height = this.app.screen.height
    this.finalView.addChild(this.scoreColumn(width / 2, height / 2))
  }

  private scoreColumn(x: number, y: number) {
    const column = new Container()
    const sorted = [...this.players].sort((a, b) => b.score - a.score)
    const best = sorted[0]?.score ?? 0
    const title = this.makeLabel('Game over', 36)
    column.addChild(title)
    let cursor = 48
    for (const player of sorted) {
      const row = new Container()
      const dot = new Graphics()
      dot.circle(0, 0, 9).fill(player.color)
      const wins = player.score === best && best > 0
      const label = this.makeLabel(`${player.name}${wins ? ' wins' : ''}   ${player.score}`, wins ? 28 : 24)
      label.anchor.set(0, 0.5)
      label.position.set(22, 0)
      dot.position.set(0, 0)
      row.addChild(dot, label)
      row.position.set(-120, cursor)
      column.addChild(row)
      cursor += 42
    }
    if (this.options.mode === 'bite') {
      const review = this.makeLabel(
        this.missed.length > 0 ? `Practice: ${this.missed.join(', ')}` : 'No missed words',
        18
      )
      review.style.wordWrap = true
      review.style.wordWrapWidth = Math.min(420, this.app.screen.width * 0.7)
      review.position.set(0, cursor + 8)
      column.addChild(review)
      cursor += review.height + 20
    }
    const button = this.makeButton('Play again')
    button.position.set(0, cursor + 20)
    button.on('pointertap', (event) => {
      event.stopPropagation()
      this.playAgain()
    })
    column.addChild(button)
    column.pivot.set(0, cursor / 2)
    column.position.set(x, y)
    return column
  }

  private makeButton(label: string) {
    const button = new Container()
    const text = this.makeLabel(label, 24)
    const width = text.width + 48
    const height = 52
    const shadow = new Graphics()
    const bg = new Graphics()
    shadow.roundRect(-width / 2 + 4, -height / 2 + 4, width, height, 26).fill(INK)
    bg.roundRect(-width / 2, -height / 2, width, height, 26).fill(0xffffff).stroke({ width: 3, color: INK })
    button.addChild(shadow, bg, text)
    button.eventMode = 'static'
    button.cursor = 'pointer'
    return button
  }

  private playAgain() {
    if (this.destroyed || this.phase !== 'final') return
    this.over = false
    this.missed = []
    this.roundIndex = 0
    this.pendingSkip = false
    this.prepareQueue()
    for (const player of this.players) {
      player.score = 0
      player.totalBuilt = 0
      this.paintBadge(player)
      player.joy.visible = this.options.mode === 'swim'
      player.slots.visible = this.options.mode === 'swim'
    }
    this.beginRound()
  }

  private clearTokens() {
    for (const word of this.words) word.view.destroy({ children: true })
    this.words = []
    this.clearSwimPickup()
  }

  private launchWord(player: Chomper, fish: Token) {
    const view = new Container()
    const body = new Graphics()
    const label = this.makeLabel(fish.text, this.compact ? 15 : 16)
    const radius = Math.max(this.compact ? 16 : 18, label.width / 2 + 8)
    body.circle(0, 0, radius).fill({ color: player.color, alpha: 0.92 }).stroke({ width: 3, color: INK })
    label.style.fill = 0xffffff
    view.addChild(body, label)
    view.position.set(fish.x, fish.y)
    view.zIndex = 8
    this.world.addChild(view)
    this.flying.push({ view, player, t0: this.now, fromX: fish.x, fromY: fish.y })
  }

  private updateFlies() {
    const duration = 420
    this.flying = this.flying.filter((fly) => {
      const t = Math.min(1, (this.now - fly.t0) / duration)
      const target = fly.player.slots.getGlobalPosition()
      const lift = Math.sin(t * Math.PI) * 36
      fly.view.position.set(
        fly.fromX + (target.x - fly.fromX) * t,
        fly.fromY + (target.y - fly.fromY) * t - lift
      )
      fly.view.scale.set(1 - t * 0.35)
      if (t < 1) return true
      fly.view.destroy({ children: true })
      return false
    })
  }

  private playCue(name: 'nibble' | 'complete' | 'bump' | 'round') {
    if (name === 'nibble') {
      this.beep(720, 0.06)
      return
    }
    if (name === 'complete') {
      this.beep(880, 0.1)
      this.beep(1174, 0.16)
      return
    }
    if (name === 'bump') {
      this.beep(140, 0.16)
      return
    }
    this.beep(523, 0.1)
    this.beep(659, 0.14)
  }

  private beep(frequency: number, duration: number) {
    if (!this.sounds) return
    const context = this.resumeAudio()
    if (!context) return
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.value = frequency
    gain.gain.value = 0.05
    oscillator.connect(gain)
    gain.connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + duration)
  }

  private resumeAudio() {
    if (!this.sounds || typeof window === 'undefined') return null
    if (typeof window.AudioContext === 'undefined') return null
    const Context = window.AudioContext
    this.audioContext = this.audioContext ?? new Context()
    if (this.audioContext.state === 'suspended') void this.audioContext.resume()
    return this.audioContext
  }
}
