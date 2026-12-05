import * as PIXI from 'pixi.js'
import { AnswerCloudShape } from '@/lib/pixi-engine/fx/AnswerCloudShape'
import { gameChromePalette, getPixiThemeConfig } from '@/lib/themes'
import { NINJA_POWERUP_DEFINITIONS, type NinjaPowerupId } from '../ninjaPowerups'
import type { ShortcutKind, ShortcutNodeDef } from './NinjaClimbRaceManager'

/** Screen-space tutorial and rewards, scaled as one composition on resize. */
export class NinjaClimbGuide {
  readonly view = new PIXI.Container()
  private readonly backdrop = new PIXI.Graphics()
  private readonly content = new PIXI.Container()
  private timeout: ReturnType<typeof setTimeout> | null = null
  private countdown: ReturnType<typeof setInterval> | null = null
  private cancelPending: (() => void) | null = null
  private contentWidth = 1
  private contentHeight = 1
  private width = 1
  private height = 1

  constructor(
    private readonly icons: ReadonlyMap<NinjaPowerupId, PIXI.Texture>,
    private readonly shortcutArt: ReadonlyMap<ShortcutKind, PIXI.Texture> = new Map(),
    private readonly palette = gameChromePalette(getPixiThemeConfig('default'))
  ) {
    this.view.visible = false
    this.backdrop.eventMode = 'static'
    this.view.addChild(this.backdrop, this.content)
  }

  resize(width: number, height: number): void {
    this.width = width
    this.height = height
    this.backdrop.clear().rect(0, 0, width, height).fill({ color: this.palette.cardInk, alpha: 0.78 })
    const scale = Math.min(1, (Math.max(32, width - 24)) / this.contentWidth,
      (Math.max(32, height - 24)) / this.contentHeight)
    this.content.scale.set(scale)
    this.content.position.set((width - this.contentWidth * scale) / 2, (height - this.contentHeight * scale) / 2)
  }

  tutorial(
    enabled: readonly NinjaPowerupId[],
    shortcuts: readonly ShortcutNodeDef[],
    summitPoints: number
  ): Promise<boolean> {
    const powers = NINJA_POWERUP_DEFINITIONS.filter((def) => enabled.includes(def.id))
    const width = 1120
    const inset = 32
    const gap = 18
    const innerWidth = width - 2 * inset
    const headerHeight = 110
    const powerHeight = 182
    const lowerHeight = 196
    const hasLowerRow = shortcuts.length > 0 || powers.length > 0
    const lowerY = headerHeight + (powers.length ? powerHeight + gap : 0)
    const footerHeight = 88
    const bottomPadding = 16
    const height = lowerY + (hasLowerRow ? lowerHeight : 0) + footerHeight + bottomPadding
    this.open(width, height)
    const panel = new PIXI.Graphics()
    panel.roundRect(5, 6, width - 10, height - 12, 28)
      .fill(this.palette.panel).stroke({ color: this.palette.border, width: 4 })
    this.content.addChild(panel)
    this.label('How to Play', inset + 4, 57, 42, undefined, this.palette.panelInk).anchor.x = 0
    const tip = new AnswerCloudShape({ width: 310, height: 76, seed: 3 })
    tip.position.set(width - inset - 165, 57)
    this.content.addChild(tip)
    this.label(`Answer fast.\nSummit at ${summitPoints.toLocaleString('en-US')} pts`, tip.x, tip.y, 22)

    if (powers.length) {
      const cardWidth = (innerWidth - gap * (powers.length - 1)) / powers.length
      powers.forEach((power, index) => {
        const left = inset + index * (cardWidth + gap)
        const x = left + cardWidth / 2
        this.tutorialCard(left, headerHeight, cardWidth, powerHeight)
        this.label(power.shortName, x, headerHeight + 26, 26)
        this.icon(power.id, x, headerHeight + 89, 84)
        const description = this.label(power.playerHint, x, headerHeight + 151, 17, Math.min(288, cardWidth - 36))
        description.style.fontWeight = 'normal'
      })
    }

    const shortcutWidth = powers.length ? 650 : innerWidth
    if (shortcuts.length) {
      this.tutorialCard(inset, lowerY, shortcutWidth, lowerHeight)
      this.label('Shortcuts', inset + shortcutWidth / 2, lowerY + 22, 23)
      shortcuts.forEach((node, index) => {
        const x = inset + shortcutWidth * (index + 0.5) / shortcuts.length
        const forward = Math.round(node.ladderChance * 100)
        this.label(node.kind === 'forest' ? 'Forest' : 'Cave', x, lowerY + 49, 20)
        this.picture(this.shortcutArt.get(node.kind), x, lowerY + 99, 78)
        this.label(`Extra points ${forward}%`, x, lowerY + 151, 17, undefined, 0x176631)
        this.label(`Lose points ${100 - forward}%`, x, lowerY + 176, 17, undefined, 0xa92328)
      })
      if (shortcuts.length === 2) {
        const dividerX = inset + shortcutWidth / 2
        this.content.addChild(new PIXI.Graphics()
          .moveTo(dividerX, lowerY + 47).lineTo(dividerX, lowerY + 177)
          .stroke({ color: this.palette.border, alpha: 0.45, width: 2 }))
      }
    }

    if (powers.length) {
      const left = shortcuts.length ? inset + shortcutWidth + gap : inset
      this.tutorialCard(left, lowerY, width - inset - left, lowerHeight)
      this.label('Using power-ups', left + 25, lowerY + 33, 23).anchor.x = 0
      const steps = ['Pick a cloud', 'Press Submit', 'Use one power per turn']
      steps.forEach((step, index) => {
        const y = lowerY + 77 + index * 41
        this.label('•', left + 29, y, 22, undefined, this.palette.accent)
        const label = this.label(step, left + 49, y, 20)
        label.anchor.x = 0
        label.style.fontWeight = 'normal'
      })
    }

    return new Promise((resolve) => {
      const finish = (start: boolean) => {
        this.clear()
        resolve(start)
      }
      this.cancelPending = () => finish(false)
      this.button('Start Climb', width / 2, height - bottomPadding - 43, () => finish(true))
    })
  }

  offer(teamName: string, options: readonly NinjaPowerupId[]): Promise<NinjaPowerupId | null> {
    if (!options.length) return Promise.resolve(null)
    this.open(1160, 488)
    this.label(`${teamName}, choose a power!`, 580, 40, 40, 1060, 0xffffff)
    const clock = this.label('8 seconds', 580, 82, 23, undefined, 0xffffff)
    let selected: NinjaPowerupId | null = null
    return new Promise((resolve) => {
      const finish = (id: NinjaPowerupId | null) => {
        if (!this.cancelPending) return
        this.clear()
        resolve(id)
      }
      this.cancelPending = () => finish(null)
      const submit = this.button('Submit', 580, 432, () => {
        if (selected) finish(selected)
      })
      submit.alpha = 0.55
      submit.eventMode = 'none'

      const clouds: Array<{ id: NinjaPowerupId; halo: PIXI.Graphics; check: PIXI.Text }> = []
      options.forEach((id, index) => {
        const power = NINJA_POWERUP_DEFINITIONS.find((def) => def.id === id)!
        const card = new PIXI.Container()
        card.position.set(580 + (index - (options.length - 1) / 2) * 542, 245)
        const halo = new PIXI.Graphics()
        halo.roundRect(-214, -112, 428, 224, 76).fill({ color: this.palette.border, alpha: 0.85 })
        halo.visible = false
        card.addChild(halo, new AnswerCloudShape({ width: 458, height: 242, seed: index * 17 + 3 }))
        this.content.addChild(card)
        this.icon(id, 0, -56, 75, card)
        this.label(power.shortName, 0, 1, 38, undefined, this.palette.cardInk, card)
        this.label(power.playerHint, 0, 56, 24, 300, this.palette.cardInk, card)
        const check = this.label('✓', 148, -53, 40, undefined, this.palette.cardInk, card)
        check.visible = false
        clouds.push({ id, halo, check })
        card.hitArea = new PIXI.Ellipse(0, 0, 241, 124)
        card.eventMode = 'static'
        card.cursor = 'pointer'
        card.on('pointertap', () => {
          selected = id
          for (const cloud of clouds) {
            cloud.halo.visible = cloud.id === selected
            cloud.check.visible = cloud.id === selected
          }
          submit.alpha = 1
          submit.eventMode = 'static'
        })
      })

      const deadline = performance.now() + 8000
      this.countdown = setInterval(() => {
        clock.text = `${Math.max(0, Math.ceil((deadline - performance.now()) / 1000))} seconds`
      }, 200)
      this.timeout = setTimeout(() => {
        finish(selected ?? options[Math.floor(Math.random() * options.length)])
      }, 8000)
    })
  }

  cancel(): void {
    this.cancelPending?.()
  }

  private open(width: number, height: number): void {
    this.cancel()
    this.contentWidth = width
    this.contentHeight = height
    this.resize(this.width, this.height)
    this.view.visible = true
  }

  private clear(): void {
    this.cancelPending = null
    if (this.timeout !== null) clearTimeout(this.timeout)
    if (this.countdown !== null) clearInterval(this.countdown)
    this.timeout = null
    this.countdown = null
    this.view.visible = false
    for (const child of this.content.removeChildren()) child.destroy({ children: true })
  }

  private label(text: string, x: number, y: number, size: number, wrap?: number, color: string | number = this.palette.cardInk, parent = this.content): PIXI.Text {
    const label = new PIXI.Text({
      text,
      style: {
        fontFamily: 'Grandstander', fontSize: size, fontWeight: 'bold', fill: color,
        align: 'center', wordWrap: wrap !== undefined, wordWrapWidth: wrap,
      },
    })
    label.anchor.set(0.5)
    label.position.set(x, y)
    parent.addChild(label)
    return label
  }

  private icon(id: NinjaPowerupId, x: number, y: number, size: number, parent = this.content): void {
    this.picture(this.icons.get(id), x, y, size, parent)
  }

  private picture(texture: PIXI.Texture | undefined, x: number, y: number, size: number, parent = this.content): void {
    if (!texture) return
    const sprite = new PIXI.Sprite(texture)
    sprite.anchor.set(0.5)
    sprite.position.set(x, y)
    sprite.scale.set(size / Math.max(texture.width, texture.height))
    parent.addChild(sprite)
  }

  private tutorialCard(x: number, y: number, width: number, height: number): void {
    this.content.addChild(new PIXI.Graphics()
      .roundRect(x + 3, y + 4, width, height, 18).fill({ color: this.palette.border, alpha: 0.35 })
      .roundRect(x, y, width, height, 18).fill(0xffffff)
      .stroke({ color: this.palette.border, width: 2 }))
  }

  private button(text: string, x: number, y: number, onPress: () => void): PIXI.Container {
    const button = new PIXI.Container()
    button.position.set(x, y)
    button.addChild(new PIXI.Graphics()
      .roundRect(-123, -26, 246, 58, 20).fill(this.palette.cardInk)
      .roundRect(-123, -30, 246, 56, 20).fill(this.palette.action).stroke({ color: this.palette.cardInk, width: 3 }))
    this.label(text, 0, 0, 27, undefined, this.palette.actionInk, button)
    button.eventMode = 'static'
    button.cursor = 'pointer'
    button.on('pointertap', onPress)
    this.content.addChild(button)
    return button
  }
}
