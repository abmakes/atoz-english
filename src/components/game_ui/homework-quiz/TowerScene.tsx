'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import { TOWER_FLOORS, type TowerHazard, type TowerScene } from '@/lib/homework/tower'
import { sceneShell } from './HomeworkScreens'
import styles from './tower.module.css'

const ROOT = '/images/homework-tower'
const WIDTH = 1024
const HEIGHT = 1536
const TILE = 320
const CENTER = 512
const ENTRY = TOWER_FLOORS[0].landing
const GONG_X = 505
const GONG_Y = 232
const GONG_HIT_MS = 534

export const TOWER_VALLEY = `${ROOT}/valley.webp`
export const CELEBRATION_MS = 660

const sources = {
  valley: TOWER_VALLEY,
  background: `${ROOT}/valley-base.webp`,
  topPair: `${ROOT}/tower-1.webp`,
  upperPair: `${ROOT}/tower-2.webp`,
  middlePair: `${ROOT}/tower-3.webp`,
  lowerPair: `${ROOT}/tower-4.webp`,
  basePair: `${ROOT}/tower-5.webp`,
  standing: `${ROOT}/standing.webp`,
  running: `${ROOT}/running.webp`,
  scared: `${ROOT}/scared.webp`,
  gong: `${ROOT}/gong.webp`,
  celebrate: `${ROOT}/celebrate.webp`,
  fist: `${ROOT}/fist-pump-hold.webp`,
  aura: `${ROOT}/aura-farming-slap-and-roll.webp`,
  pig: `${ROOT}/pig.webp`,
  crocodile: `${ROOT}/crocodile.webp`,
  redNinja: '/images/ninja-climb/ninja_red_cheer.png',
  blueNinja: '/images/ninja-climb/ninja_blue_cheer.png',
}

type Art = keyof typeof sources
type Images = Partial<Record<Art, HTMLImageElement>>
const art: Images = {}
const towerPieces = [
  ['topPair', 0], ['upperPair', 463], ['middlePair', 709], ['lowerPair', 944], ['basePair', 1175],
] as const

function image(name: Art): HTMLImageElement {
  if (!art[name]) {
    const sprite = new Image()
    sprite.src = sources[name]
    art[name] = sprite
  }
  return art[name]!
}

export function preloadTowerEntrance() {
  image('valley')
  image('standing')
  image('running')
}

export function preloadTowerArt() {
  for (const name of Object.keys(sources) as Art[]) image(name)
}

function ready(name: Art) {
  const sprite = image(name)
  return sprite.complete && sprite.naturalWidth > 0 ? sprite : null
}

function sprite(ctx: CanvasRenderingContext2D, name: Art, frame: number, x: number, feet: number, size: number) {
  const bitmap = ready(name)
  if (!bitmap) return
  const columns = bitmap.naturalWidth / TILE
  const baseline = name === 'pig' || name === 'crocodile' ? 283 / TILE : 296 / TILE
  ctx.drawImage(bitmap, frame % columns * TILE, Math.floor(frame / columns) * TILE, TILE, TILE,
    x - size / 2, feet - size * baseline, size, size)
}

function picture(ctx: CanvasRenderingContext2D, name: Art, x: number, feet: number, size: number) {
  const bitmap = ready(name)
  if (!bitmap) return
  const width = size * bitmap.naturalWidth / bitmap.naturalHeight
  ctx.drawImage(bitmap, x - width / 2, feet - size, width, size)
}

function clamp(value: number) { return Math.max(0, Math.min(1, value)) }
function ease(value: number) {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}
function between(a: number, b: number, t: number) { return a + (b - a) * t }

function floor(number: number) { return TOWER_FLOORS[number - 1] }

function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()
}

function arc(ctx: CanvasRenderingContext2D, x: number, y: number, endX: number, endY: number, color: string, width: number) {
  ctx.beginPath()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo((x + endX) / 2, Math.min(y, endY) - 47, endX, endY)
  ctx.stroke()
}

function drawProjectile(ctx: CanvasRenderingContext2D, type: TowerHazard, x: number, y: number, t: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(t * 5)
  if (type === 'tomato') {
    oval(ctx, 0, 0, 15, 13, '#e94b45')
    oval(ctx, -3, -11, 8, 3, '#517638')
  } else if (type === 'fire') {
    ctx.fillStyle = '#9b5830'
    ctx.fillRect(-13, -3, 25, 7)
    oval(ctx, 13, 0, 10, 7, '#ff8a26')
    oval(ctx, 14, 0, 6, 4, '#ffdc6a')
  } else {
    oval(ctx, 0, 0, 13, 10, type === 'crack' ? '#777785' : '#50475c')
    oval(ctx, -4, -3, 5, 3, 'rgba(255,255,255,.34)')
  }
  ctx.restore()
}

function drawImpact(ctx: CanvasRenderingContext2D, type: TowerHazard, x: number, y: number, t: number) {
  if (type === 'tomato') {
    oval(ctx, x, y, 29, 18, '#e45147')
    oval(ctx, x - 32, y - 12, 5, 4, '#f46d5a')
    oval(ctx, x + 23, y - 20, 8, 4, '#f46d5a')
    return
  }
  if (type === 'crack' || type === 'bamboo' || type === 'shake') {
    for (let i = 0; i < 7; i += 1) {
      const angle = i * 2.4
      const distance = 8 + t * (26 + i * 4)
      oval(ctx, x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, 5, 3, '#e8d7ab')
    }
    if (type !== 'crack') return
    arc(ctx, x, y - 22, x - 19, y + 29, '#4d3a36', 3)
    arc(ctx, x, y, x + 22, y + 12, '#4d3a36', 3)
    return
  }
  for (let i = 0; i < 6; i += 1) {
    const sway = Math.sin(t * 7 + i * 1.9)
    if (type === 'smoke') oval(ctx, x - 31 + i * 13 + sway * 6, y - i * 6 - t * 19, 24, 16, 'rgba(192,182,208,.61)')
    if (type === 'fire') {
      oval(ctx, x - 37 + 14 * i, y + sway * 6, 10, 20, '#f37a35')
      oval(ctx, x - 37 + 14 * i, y + 6, 5, 12, '#ffd46d')
    }
    if (type === 'water') oval(ctx, x - 19 + i * 7 + sway * 8, y + i * 5, 5, 9, '#7de1fb')
  }
}

function drawLedge(ctx: CanvasRenderingContext2D, side: 'pig' | 'crocodile', y: number) {
  const left = side === 'pig' ? 211 : 692
  ctx.fillStyle = '#6f422e'
  ctx.fillRect(left, y, 116, 9)
  ctx.fillStyle = '#bd7844'
  ctx.fillRect(left, y - 3, 116, 6)
  ctx.fillStyle = '#6f422e'
  ctx.fillRect(side === 'pig' ? left + 86 : left + 20, y + 8, 8, 15)
}

function drawClimb(ctx: CanvasRenderingContext2D, scene: TowerScene, time: number, reduced: boolean) {
  const goal = floor(scene.floor)
  const from = floor(scene.floor - 1).landing
  const climb = reduced ? 1 : ease((time - 190) / 1080)
  const hazard = goal.hazards[0]
  const attack = time - 1280
  const afterImpact = clamp((attack - 700) / 500)
  const x = reduced ? CENTER : CENTER - Math.sin(climb * Math.PI) * 26
  const capyArt = attack > 640 ? 'scared' : climb >= 1 || climb <= 0 ? 'standing' : 'running'
  const capyFrame = capyArt === 'running' ? Math.floor(time / 100) % 4 : capyArt === 'scared' ? 2 : 0
  sprite(ctx, capyArt, capyFrame, x, between(from, goal.landing, climb), 84)

  const sides = ['pig', 'crocodile'] as const
  for (const side of sides) {
    if (goal.actor !== 'both' && goal.actor !== side) continue
    const left = side === 'pig'
    const startX = left ? 246 : 770
    const deck = goal.landing + 32
    const targetX = left ? 412 : 617
    const targetY = goal.landing - 49
    drawLedge(ctx, side, deck)
    const tool = hazard === 'water' ? 8 : hazard === 'bamboo' ? 9 : null
    const shoving = hazard === 'shake' || (goal.actor === 'both' && side === 'pig')
    const step = reduced ? 1 : ease((time - 430) / 650)
    const walking = step > 0 && step < 1
    const frame = attack < 0 ? (walking ? 1 + Math.floor(time / 145) % 2 : 0) : tool ?? (shoving
      ? (reduced || Math.floor(attack / 110) % 2 === 0 ? 6 : 7)
      : attack < 300 ? 3 : attack < 450 ? 4 : 5)
    sprite(ctx, side, frame, startX + (left ? -28 : 28) * (1 - step), deck, 130)
    if (attack < 330) continue
    if (shoving) {
      drawImpact(ctx, 'shake', left ? 310 : 704, deck - 44, afterImpact)
      continue
    }
    if (hazard === 'water') arc(ctx, startX + 46, deck - 53, targetX, targetY, '#8de3fb', 5)
    if (tool === null) {
      const t = reduced ? 1 : clamp((attack - 330) / 370)
      if (t < 1) {
        const y = between(deck - 91, targetY, t) - Math.sin(t * Math.PI) * 61
        drawProjectile(ctx, hazard, between(startX + (left ? 29 : -38), targetX, t), y, t)
        continue
      }
    }
    drawImpact(ctx, hazard, targetX, targetY, afterImpact)
  }
  if (goal.hazards.length > 1 && goal.hazards.includes('smoke') && attack > 690) {
    drawImpact(ctx, 'smoke', 540, goal.landing - 61, afterImpact)
  }
}

function drawFinale(ctx: CanvasRenderingContext2D, time: number, reduced: boolean) {
  const landing = floor(TOWER_FLOORS.length).landing
  if (time < 1070) {
    const bitmap = ready('gong')
    if (!bitmap) return
    const frame = reduced ? 2 : Math.min(3, Math.floor(time / 267))
    // The right side of the source frame contains a separate gong stand. The tower already has its gong.
    ctx.drawImage(bitmap, frame * TILE, 0, 155, TILE, 390, landing - 151, 155 * .56, TILE * .56)
    if (frame === 2) {
      arc(ctx, 471, GONG_Y + 18, GONG_X - 1, GONG_Y, '#7b4a2f', 5)
      oval(ctx, GONG_X - 2, GONG_Y, 7, 6, '#ffe5ab')
    }
    return
  }
  const arrival = reduced ? 1 : ease((time - 1090) / 760)
  if (arrival > 0) {
    picture(ctx, 'redNinja', between(324, 447, arrival), landing, 87)
    picture(ctx, 'blueNinja', between(701, 584, arrival), landing, 87)
  }
  sprite(ctx, 'celebrate', reduced ? 2 : Math.floor((time - 1070) / 175) % 4, CENTER, landing, 92)
  if (time < 1670 && !reduced) {
    ctx.beginPath()
    ctx.strokeStyle = `rgba(255,222,118,${1 - (time - 1070) / 600})`
    ctx.lineWidth = 4
    ctx.arc(GONG_X, GONG_Y, 18 + (time - 1070) / 10, 0, Math.PI * 2)
    ctx.stroke()
  }
}

function drawTower(ctx: CanvasRenderingContext2D, width: number, height: number, scene: TowerScene, time: number, reduced: boolean) {
  const valley = ready('valley')
  if (!valley) return
  const goal = floor(scene.floor)
  const intro = scene.kind === 'intro'
  const finale = scene.kind === 'finale'
  const from = scene.kind === 'climb' ? floor(scene.floor - 1).landing : goal.landing
  const glide = reduced ? 1 : ease((time - 150) / 1150)
  const introZoom = reduced ? 1 : ease((time - 1300) / 660)
  const fullScale = Math.max(width / WIDTH, height / HEIGHT)
  const detailScale = Math.max(fullScale, Math.min(width / 730, height / 665))
  const scale = intro ? between(height / HEIGHT, detailScale, introZoom) : detailScale
  const detailY = finale ? goal.landing - 59 : between(from, goal.landing, glide) - 64
  const centerY = intro ? between(HEIGHT / 2, ENTRY - 85, introZoom) : detailY
  const left = (width - WIDTH * scale) / 2
  const top = Math.max(height - HEIGHT * scale, Math.min(0, height * 0.49 - centerY * scale))
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  const shaking = !reduced && goal.hazards.includes('shake') && time > 1600 && scene.kind === 'climb'
  ctx.translate(left, top)
  ctx.scale(scale, scale)
  const background = ready('background')
  const pieces = towerPieces.map(([name, y]) => ({ art: ready(name), y }))
  if (background && pieces.every((piece) => piece.art)) {
    ctx.drawImage(background, 0, 0)
    pieces.forEach(({ art: piece, y }, index) => {
      const shift = shaking ? Math.sin(time / 25 - index * .37) * (6 - index) : 0
      if (piece) ctx.drawImage(piece, shift, y)
    })
  } else {
    ctx.drawImage(valley, 0, 0, WIDTH, HEIGHT)
  }
  if (intro) {
    const approach = reduced ? 1 : ease((time - 1670) / 710)
    sprite(ctx, approach > 0 && approach < 1 ? 'running' : 'standing', approach > 0 && approach < 1 ? Math.floor(time / 100) % 4 : 0,
      between(355, CENTER, approach), ENTRY + 18 * (1 - approach), 118)
  } else if (finale) {
    drawFinale(ctx, time, reduced)
  } else {
    drawClimb(ctx, scene, time, reduced)
  }
  ctx.restore()
  if (width > 500) {
    const visibleLeft = Math.max(0, left)
    const visibleRight = Math.min(width, left + WIDTH * scale)
    const feather = Math.min(48, (visibleRight - visibleLeft) / 6)
    const edge = ctx.createLinearGradient(visibleLeft, 0, visibleRight, 0)
    const softEdge = feather / (visibleRight - visibleLeft)
    edge.addColorStop(0, 'transparent')
    edge.addColorStop(softEdge, '#000')
    edge.addColorStop(1 - softEdge, '#000')
    edge.addColorStop(1, 'transparent')
    ctx.save()
    ctx.globalCompositeOperation = 'destination-in'
    ctx.fillStyle = edge
    ctx.fillRect(0, 0, width, height)
    ctx.restore()
  }
}

const sceneLength = { intro: 2900, climb: 2700, finale: 3100 }

export function TowerCutscene({ scene, sky, onComplete }: { scene: TowerScene; sky: string; onComplete: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const complete = useRef(onComplete)
  complete.current = onComplete
  const { kind, floor: number } = scene
  const goal = floor(number)

  useEffect(() => {
    preloadTowerArt()
    const node = canvas.current
    const ctx = node?.getContext('2d')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    let frame = 0
    const render = (now: number) => {
      if (!node || !ctx) return
      const width = node.clientWidth
      const height = node.clientHeight
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const bitmapWidth = Math.round(width * ratio)
      const bitmapHeight = Math.round(height * ratio)
      if (node.width !== bitmapWidth || node.height !== bitmapHeight) {
        node.width = bitmapWidth
        node.height = bitmapHeight
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      drawTower(ctx, width, height, { kind, floor: number }, Math.min(now - start, sceneLength[kind]), reduced)
      frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    const timer = window.setTimeout(() => complete.current(), sceneLength[kind])
    let gong: HTMLAudioElement | undefined
    const sound = kind === 'finale' ? window.setTimeout(() => {
      gong = new Audio('/audio/default/tower-gong.wav')
      gong.volume = .45
      void gong.play().catch(() => undefined)
    }, GONG_HIT_MS) : undefined
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      window.clearTimeout(sound)
      gong?.pause()
    }
  }, [kind, number])

  return (
    <section className={styles.cutscene} aria-label="Tower cutscene" style={{ '--scene-duration': `${sceneLength[kind]}ms` } as CSSProperties}>
      <div className={kind === 'intro' ? styles.panorama : undefined}>
        {kind === 'intro' && <div className={styles.sky} style={sceneShell(sky)} />}
        <div className={styles.valley}>
          <canvas ref={canvas} className={styles.stage} aria-hidden="true" />
        </div>
      </div>
      <div className={`${styles.sceneCaption} ${kind === 'intro' ? styles.entranceCaption : ''}`} role="status">
        <p>{kind === 'finale' ? 'Tower cleared' : `Floor ${number} of ${TOWER_FLOORS.length}`}</p>
        <strong>{kind === 'finale' ? 'The ninjas heard the gong!' : goal.name}</strong>
        {kind === 'climb' && number === 3 && <p>Extra life earned</p>}
      </div>
    </section>
  )
}

const fistFrames = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const auraFrames = [0, 2, 5, 7, 8, 10, 12, 14, 0, 2, 5, 7]

export function TowerReaction({ reaction }: { reaction: 'fist' | 'aura' | 'scared' }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const node = canvas.current
    const ctx = node?.getContext('2d')
    if (!node || !ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    let animation = 0
    const frames = reaction === 'fist' ? fistFrames : reaction === 'aura' ? auraFrames : [1, 2, 3, 2]
    const draw = (now: number) => {
      const progress = clamp((now - start) / CELEBRATION_MS)
      const frame = reduced ? (reaction === 'fist' ? 5 : reaction === 'scared' ? 2 : 0)
        : frames[Math.min(frames.length - 1, Math.floor(progress * frames.length))]
      ctx.clearRect(0, 0, node.width, node.height)
      sprite(ctx, reaction, frame, 80, 151, 156)
      if (progress < 1) animation = requestAnimationFrame(draw)
    }
    animation = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(animation)
  }, [reaction])
  return <canvas ref={canvas} width={160} height={160} className={styles.reaction} aria-hidden="true" />
}

export function TowerQuizEffects({ floor: number }: { floor: number }) {
  const { hazards } = floor(number)
  const effects = hazards.filter((hazard) => hazard !== 'none' && hazard !== 'shake')
  return (
    <div className={styles.effects} aria-hidden="true">
      {effects.map((hazard) => (
        <div className={styles[hazard]} key={hazard}>
          {hazard === 'crack' ? (
            <svg width="100%" height="100%" viewBox="0 0 400 600" preserveAspectRatio="none" fill="none">
              <path d="M0 77L40 126 35 172 73 205 57 246 M40 126L97 118 113 151 M35 172L0 188 M400 398L352 423 361 465 325 490 336 555 294 600 M361 465L400 470 M325 490L276 483 254 512" />
            </svg>
          ) : <><span /><span /><span /></>}
        </div>
      ))}
    </div>
  )
}
