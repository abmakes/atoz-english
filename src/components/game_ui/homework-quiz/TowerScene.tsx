'use client'

import { useEffect, useRef, type CSSProperties } from 'react'
import { TOWER_FLOORS, type TowerHazard, type TowerActor, type TowerScene } from '@/lib/homework/tower'
import { sceneShell } from './HomeworkScreens'
import { artwork, between, clamp, ease, oval, preloadTowerArt, ready, sprite, TILE } from './towerArt'
import { drawRock } from './TowerHazards'
import { paintBamboo, paintDrip, paintFlame, paintFracture, paintSmoke } from './towerEffectsArt'
import styles from './tower.module.css'

const WIDTH = 1024
const HEIGHT = 1536
const CENTER = WIDTH / 2
const GROUND = 1488
const ENTRY = TOWER_FLOORS[0].landing
const GONG_X = 505
const GONG_Y = 232
const GONG_HIT_MS = 534
const PAN_START = 970
const ARRIVAL = 2190
const CHASE_START = 2630
const CHASE_SCARE = 3230

const towerPieces = [
  ['topPair', 0], ['upperPair', 463], ['middlePair', 709], ['lowerPair', 944], ['basePair', 1175],
] as const
const sides = ['pig', 'crocodile'] as const
type Side = typeof sides[number]

function floor(number: number) { return TOWER_FLOORS[number - 1] }

function picture(ctx: CanvasRenderingContext2D, name: 'redNinja' | 'blueNinja', x: number, feet: number, size: number) {
  const bitmap = ready(name)
  if (!bitmap) return
  const width = size * bitmap.naturalWidth / bitmap.naturalHeight
  ctx.drawImage(bitmap, x - width / 2, feet - size, width, size)
}

function arc(ctx: CanvasRenderingContext2D, x: number, y: number, endX: number, endY: number, color: string, width: number) {
  ctx.beginPath()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.moveTo(x, y)
  ctx.quadraticCurveTo((x + endX) / 2, Math.min(y, endY) - 35, endX, endY)
  ctx.stroke()
}

function attackFor(actor: TowerActor | undefined, hazards: readonly TowerHazard[], side: Side) {
  if (actor !== 'both') return actor === side ? hazards[0] : 'none'
  if (hazards.includes('fire')) return side === 'pig' ? 'smoke' : 'fire'
  if (hazards.includes('crack')) return side === 'pig' ? 'shake' : 'crack'
  return 'shake'
}

function drawProjectile(ctx: CanvasRenderingContext2D, type: TowerHazard, x: number, y: number, t: number) {
  if (type === 'crack') {
    drawRock(ctx, x, y, 17, t * 5)
    return
  }
  if (type === 'tomato') {
    oval(ctx, x, y, 14, 13, '#e94b45')
    oval(ctx, x + 2, y - 12, 8, 3, '#517638')
  } else if (type === 'fire') {
    paintFlame(ctx, x, y + 13, 41, 'small', t * 950)
  } else if (type === 'water') {
    oval(ctx, x, y, 9, 15, '#6bd8f4')
    oval(ctx, x - 3, y - 5, 4, 5, '#e8fbff')
  } else {
    oval(ctx, x, y, 12, 10, '#55425e')
    oval(ctx, x - 4, y - 3, 5, 3, '#80708a')
  }
}

function drawImpact(ctx: CanvasRenderingContext2D, type: TowerHazard, x: number, y: number, age: number, reduced: boolean) {
  const time = reduced ? 260 : age
  const spread = ease(time / 390)
  if (type === 'tomato') {
    artwork(ctx, 'splat', x, y, 62 + spread * 24)
  } else if (type === 'fire') {
    paintFlame(ctx, x - 46, y + 26, 51, 'small', time, reduced)
    paintFlame(ctx, x + 26, y + 34, 101, 'large', time + 135, reduced)
  } else if (type === 'smoke') {
    paintSmoke(ctx, x, y + 27, 115, (time + 210) / 1450)
  } else if (type === 'water') {
    paintDrip(ctx, x - 15, y - 15, 124, 9, (time + 240) / 1540)
    paintDrip(ctx, x + 29, y - 3, 151, 11, time / 1540)
  } else if (type === 'crack') {
    paintFracture(ctx, x, y, 51, time, 2, 'wood')
    if (time < 440 && !reduced) {
      const fall = time / 440
      drawRock(ctx, x + 31 * fall, y + 85 * fall * fall, 15 - 7 * fall, 5 + fall * 5)
    }
  } else if (type === 'shake') {
    for (let i = 0; i < 6; i += 1) {
      const angle = i * 2.4
      const distance = 8 + spread * (24 + i * 4)
      oval(ctx, x + Math.cos(angle) * distance, y + Math.sin(angle) * distance, 5, 3, '#e8d7ab')
    }
  }
}

function drawGroundAttack(ctx: CanvasRenderingContext2D, scene: TowerScene, time: number, reduced: boolean) {
  const goal = floor(scene.floor)
  for (const side of sides) {
    const type = attackFor(goal.actor, goal.hazards, side)
    const left = side === 'pig'
    const x = type === 'shake' ? (left ? 252 : 773) : (left ? 216 : 811)
    const tool = type === 'water' ? 8 : type === 'bamboo' ? 9 : null
    const action = time >= 280 && type !== 'none'
    const frame = !action ? 0 : tool ?? (type === 'shake'
      ? (reduced || Math.floor(time / 120) % 2 === 0 ? 6 : 7)
      : time < 775 ? 3 : time < 945 ? 4 : 5)
    sprite(ctx, side, frame, x, GROUND, 150)

    if (type === 'none' || time < 800) continue
    if (type === 'shake') {
      drawImpact(ctx, 'shake', left ? 276 : 744, GROUND - 48, time % 460, reduced)
      continue
    }
    const throwX = x + (left ? 40 : -44)
    const throwY = GROUND - 106
    const targetX = left ? 410 : 610
    const targetY = goal.landing - 46
    if (type === 'bamboo') {
      const reach = reduced ? 1 : ease((time - 800) / (ARRIVAL - 800)) * (1 - ease((time - 2400) / 600))
      paintBamboo(ctx, { x: throwX, y: throwY + 30 }, {
        x: between(throwX, targetX, reach), y: between(throwY - 85, targetY, reach),
      }, 26)
      continue
    }
    const progress = reduced ? 1 : clamp((time - 800) / (ARRIVAL - 800))
    if (progress < 1) {
      const drawFlyer = (t: number) => {
        drawProjectile(ctx, type, between(throwX, targetX, t),
          between(throwY, targetY, t) - Math.sin(t * Math.PI) * 63, t)
      }
      if (type === 'water') {
        for (const delay of [0, .06, .12, .18, .24]) {
          if (progress >= delay) drawFlyer(progress - delay)
        }
      } else {
        drawFlyer(progress)
      }
    } else {
      drawImpact(ctx, type, targetX, targetY, time - ARRIVAL, reduced)
    }
  }
}

function drawPursuers(ctx: CanvasRenderingContext2D, visibleWidth: number, feet: number, offset: number, size: number, elapsed: number, reduced: boolean) {
  if (elapsed < 0 && !reduced) return
  const approach = reduced ? 1 : ease(elapsed / 740)
  const frame = approach < 1 ? 1 + Math.floor(elapsed / 125) % 2 : 0
  const distance = between(visibleWidth / 2 + size * .45, offset, approach)
  sprite(ctx, 'pig', frame, CENTER - distance, feet, size)
  sprite(ctx, 'crocodile', frame, CENTER + distance, feet, size)
}

function scaredFrame(elapsed: number, reduced: boolean) {
  const frames = [1, 2, 3, 2]
  return reduced ? 2 : frames[Math.floor(Math.max(0, elapsed) / 140) % frames.length]
}

function drawEntrance(ctx: CanvasRenderingContext2D, visibleWidth: number, time: number, reduced: boolean) {
  const approach = reduced ? 1 : ease((time - 2040) / 650)
  const running = approach > 0 && approach < 1
  const scared = reduced || time >= CHASE_SCARE
  const frame = scared ? scaredFrame(time - CHASE_SCARE, reduced) : running ? Math.floor(time / 100) % 4 : 0
  sprite(ctx, scared ? 'scared' : running ? 'running' : 'standing', frame,
    between(362, CENTER, approach), between(GROUND, ENTRY + 5, approach), 125)
  drawPursuers(ctx, visibleWidth, GROUND, 242, 150, time - CHASE_START, reduced)
}

function drawCaught(ctx: CanvasRenderingContext2D, visibleWidth: number, landing: number, time: number, reduced: boolean) {
  const scared = reduced || time >= 520
  sprite(ctx, scared ? 'scared' : 'standing', scared ? scaredFrame(time - 520, reduced) : 0, CENTER, landing, 119)
  drawPursuers(ctx, visibleWidth, landing, 118, 134, time - 150, reduced)
}

function drawFinale(ctx: CanvasRenderingContext2D, time: number, reduced: boolean) {
  const landing = floor(TOWER_FLOORS.length).landing
  if (time < 1070) {
    const bitmap = ready('gong')
    if (!bitmap) return
    const frame = reduced ? 2 : Math.min(3, Math.floor(time / 267))
    // Keep the tower's own gong and draw Capybara from the character half of its sheet.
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

function drawForest(ctx: CanvasRenderingContext2D, visibleWidth: number, bottom: number) {
  const forest = ready('forest')
  if (!forest) return
  const width = Math.max(visibleWidth, 1050)
  const left = (WIDTH - width) / 2
  const top = 930
  const height = 614
  const foreground = top + height - 83
  ctx.drawImage(forest, left, top, width, height)
  if (bottom > top + height) {
    const end = Math.max(top + height + 420, bottom)
    const grass = ctx.createLinearGradient(0, foreground, 0, end)
    grass.addColorStop(0, '#a7c78900')
    grass.addColorStop((top + height - foreground) / (end - foreground), '#a7c789')
    grass.addColorStop(1, '#739f6b')
    ctx.fillStyle = grass
    ctx.fillRect(left, foreground, width, end - foreground)
  }
  oval(ctx, CENTER, GROUND - 1, 256, 17, '#394b332c')
}

function drawStructure(ctx: CanvasRenderingContext2D, shake: boolean, time: number) {
  const tower = ready('tower')
  const pieces = towerPieces.map(([name, y]) => ({ art: ready(name), y }))
  if (shake && pieces.every(({ art }) => art)) {
    pieces.forEach(({ art, y }, i) => {
      if (art) ctx.drawImage(art, Math.sin(time / 25 - i * .36) * (6 - i), y)
    })
  } else if (tower) {
    ctx.drawImage(tower, 0, 0)
  }
}

function drawTower(ctx: CanvasRenderingContext2D, width: number, height: number, scene: TowerScene, time: number, reduced: boolean) {
  if (width <= 0 || height <= 0) return
  const goal = floor(scene.floor)
  const intro = scene.kind === 'intro'
  const caught = scene.kind === 'caught'
  const overview = Math.min(width / WIDTH, height / HEIGHT)
  const groundScale = Math.min(width / 1000, height / 695)
  const closeScale = Math.min(width / (caught ? 515 : 705), height / 620)
  const pan = reduced ? 1 : ease((time - PAN_START) / (ARRIVAL - PAN_START))
  const zoom = reduced ? 1 : ease((time - 1450) / 750)
  const scale = intro ? between(overview, closeScale, zoom)
    : scene.kind === 'climb' ? between(groundScale, closeScale, pan) : closeScale
  const introY = between(-height / (2 * overview) - 35, ENTRY - 178, reduced ? 1 : ease(time / 2230))
  const cameraY = intro ? introY
    : scene.kind === 'climb' ? between(GROUND - 165, goal.landing - 63, pan) : goal.landing - 69
  const visibleWidth = width / scale

  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate((width - WIDTH * scale) / 2, height * .49 - cameraY * scale)
  ctx.scale(scale, scale)
  drawForest(ctx, visibleWidth, cameraY + height * .51 / scale)
  drawStructure(ctx, !reduced && scene.kind === 'climb' && goal.hazards.includes('shake') && time > 680, time)

  if (intro) {
    drawEntrance(ctx, visibleWidth, time, reduced)
  } else if (caught) {
    drawCaught(ctx, visibleWidth, goal.landing, time, reduced)
  } else if (scene.kind === 'finale') {
    drawFinale(ctx, time, reduced)
  } else {
    drawGroundAttack(ctx, scene, time, reduced)
    if (time >= ARRIVAL - 140 || reduced) {
      sprite(ctx, time < ARRIVAL + 230 && !reduced ? 'scared' : 'standing',
        time < ARRIVAL + 230 && !reduced ? 2 : 0, CENTER, goal.landing, 109)
    }
  }
  ctx.restore()
}

const sceneLength = { intro: 4400, climb: 3270, finale: 3100, caught: 2520 }

export function TowerCutscene({ scene, sky, onComplete }: { scene: TowerScene; sky: string; onComplete: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const complete = useRef(onComplete)
  complete.current = onComplete
  const { kind, floor: number } = scene
  const goal = floor(number)
  const caught = kind === 'caught'
  const caption = caught ? `Caught on level ${number}` : kind === 'finale' ? 'Tower cleared' : `Level ${number}`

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
    <section
      className={`${styles.cutscene} ${caught ? styles.caughtScene : ''}`}
      aria-label="Tower cutscene"
      style={{ ...sceneShell(sky), '--scene-duration': `${sceneLength[kind]}ms` } as CSSProperties}
    >
      <canvas ref={canvas} className={styles.stage} aria-hidden="true" />
      <div className={`${styles.sceneCaption} ${kind === 'intro' || kind === 'climb' ? styles.arrivalCaption : ''}`} role="status">
        <strong>{caption}</strong>
        {kind === 'finale' && <p>The ninjas heard the gong!</p>}
        {kind === 'climb' && <p>{goal.name}</p>}
        {kind === 'intro' && <p className={styles.chaseCaption}>Run to the gong!</p>}
        {kind === 'climb' && number === 3 && <p>Extra life earned</p>}
      </div>
      {caught && <div className={styles.blackout} aria-hidden="true" />}
    </section>
  )
}
