'use client'

import { useEffect, useRef } from 'react'
import { TOWER_FLOORS, type TowerHazard } from '@/lib/homework/tower'
import { artwork, between, CELEBRATION_MS, clamp, ease, sprite } from './towerArt'
import { paintBamboo, paintDrip, paintFlame, paintFracture, paintSmoke, type EffectPoint as Point } from './towerEffectsArt'
import styles from './tower.module.css'

export type TowerReactionKind = 'fist' | 'aura' | 'scared'

type Targets = { question: Point; positions: Point[] }

function center(target: DOMRect, canvas: DOMRect): Point {
  return { x: target.left + target.width / 2 - canvas.left, y: target.top + target.height / 2 - canvas.top }
}

function readTargets(node: HTMLCanvasElement): Targets {
  const canvas = node.getBoundingClientRect()
  const board = node.parentElement
  const prompt = board?.querySelector('[data-tower-target="question"]')
  const photo = board?.querySelector('[data-tower-target="image"]')
  const answers = Array.from(board?.querySelectorAll('[data-tower-target="answer"]') ?? [])
  const question = prompt ? center(prompt.getBoundingClientRect(), canvas) : { x: canvas.width / 2, y: canvas.height * .46 }
  const answerTargets = answers.slice(0, 3).map((answer) => center(answer.getBoundingClientRect(), canvas))
  return { question, positions: [...(photo ? [center(photo.getBoundingClientRect(), canvas)] : []), question, ...answerTargets] }
}

function poly(ctx: CanvasRenderingContext2D, points: Point[]) {
  ctx.beginPath()
  points.forEach(({ x, y }, index) => index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y))
}

export function drawRock(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, rotation: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  const points = [[-.88, -.28], [-.28, -.82], [.43, -.68], [.92, -.18], [.65, .55], [-.21, .77], [-.79, .44]]
    .map(([x, y]) => ({ x: x * size, y: y * size }))
  poly(ctx, points)
  ctx.closePath()
  ctx.fillStyle = '#787e89'
  ctx.fill()
  ctx.lineWidth = size * .12
  ctx.strokeStyle = '#40414d'
  ctx.stroke()
  poly(ctx, [points[0], points[1], points[2], { x: size * .2, y: size * .03 }])
  ctx.fillStyle = '#aeb3bb'
  ctx.fill()
  ctx.restore()
}

const seedOffsets = [0, -.15, .15, -.1, .12]

function aim(targets: Targets, index: number, width: number): Point {
  const chosen = targets.positions[index % targets.positions.length]
  return { x: chosen.x + width * seedOffsets[index % seedOffsets.length], y: chosen.y }
}

function drawCracks(ctx: CanvasRenderingContext2D, time: number, targets: Targets, width: number, height: number, reduced: boolean) {
  const radius = Math.min(width * .58, height * .37)
  for (let i = 0; i < 3; i += 1) {
    const age = time - 380 - i * 1510
    const point = aim(targets, i, width)
    const hit = 335
    if (age < 0) break
    if (age < hit && !reduced) {
      const flight = ease(age / hit)
      drawRock(ctx, between(width + 24, point.x, flight), between(height * .84, point.y, flight), 17 - flight * 5, flight * 4)
    } else {
      const impact = reduced ? 400 : age - hit
      paintFracture(ctx, point.x, point.y, radius, impact, i, 'glass')
      if (impact >= 0 && impact < 285 && !reduced) {
        const recoil = impact / 285
        drawRock(ctx, point.x + recoil * 42, point.y + recoil * recoil * 87, 12 - recoil * 4, 4 + recoil * 3)
      }
    }
  }
}

const fireSpread = [
  { size: 'small', start: 210, span: .34, x: -.22 },
  { size: 'medium', start: 1070, span: .42, x: .17 },
  { size: 'large', start: 2060, span: .64, x: -.13 },
] as const

function drawFire(ctx: CanvasRenderingContext2D, time: number, targets: Targets, width: number, height: number, reduced: boolean) {
  const frame = reduced ? 3600 : time % 7800
  const size = Math.min(width, height * .78)
  const positions = [targets.positions.at(-1) ?? targets.question, targets.question, targets.positions[0]]
  for (const [i, flame] of fireSpread.entries()) {
    const age = frame - flame.start
    if (age <= 0) continue
    const growth = ease(age / 730)
    const fade = 1 - ease((frame - 6500 - i * 140) / 920)
    const point = positions[i]
    ctx.save()
    ctx.globalAlpha = growth * fade
    paintFlame(ctx, point.x + width * flame.x, point.y + size * flame.span * .39,
      size * flame.span * (.57 + growth * .43), flame.size, age, reduced)
    ctx.restore()
  }
}

function drawBamboo(ctx: CanvasRenderingContext2D, time: number, targets: Targets, width: number, height: number, reduced: boolean) {
  const beat = 1640
  const local = reduced ? 530 : time % beat
  const side = Math.floor(time / beat) % 2 === 0 || reduced ? 1 : -1
  const thrust = ease((local - 90) / 320) * (1 - ease((local - 695) / 400))
  if (thrust <= 0) return
  const reach = Math.max(height * .40, targets.question.y - (side === 1 ? 15 : 0))
  const base = { x: width * (side === 1 ? .84 : .16), y: height + 64 }
  const tip = {
    x: between(base.x, targets.question.x + width * .2 * side, thrust),
    y: between(height + 35, reach, thrust),
  }
  paintBamboo(ctx, base, tip, Math.max(21, width * .094))
}

function drawWater(ctx: CanvasRenderingContext2D, time: number, targets: Targets, width: number, height: number, reduced: boolean) {
  const distance = height * .80
  const top = Math.max(4, Math.min(targets.positions[0].y - height * .18, height * .13))
  for (const [i, lane] of [.36, .55, .22, .69, .43].entries()) {
    const age = (reduced ? 1000 + i * 320 : time) - i * 410
    if (age < 0) continue
    const phase = (age % 3440) / 2800
    paintDrip(ctx, width * lane, top + (i % 3) * 14, distance * (1 - i * .055), width * (.034 + (i % 3) * .007), phase)
  }
}

function drawHazard(ctx: CanvasRenderingContext2D, kind: TowerHazard, time: number, targets: Targets, width: number, height: number, reduced: boolean) {
  if (kind === 'crack') {
    drawCracks(ctx, time, targets, width, height, reduced)
    return
  }
  if (kind === 'bamboo') {
    drawBamboo(ctx, time, targets, width, height, reduced)
    return
  }
  if (kind === 'fire') {
    drawFire(ctx, time, targets, width, height, reduced)
    return
  }
  if (kind === 'water') {
    drawWater(ctx, time, targets, width, height, reduced)
    return
  }
  const cycleLength = kind === 'smoke' ? 3240 : 1870
  const cycle = reduced ? 0 : Math.floor(time / cycleLength)
  const local = reduced ? 850 : time % cycleLength
  const point = aim(targets, cycle, width)
  const size = Math.min(width, height * .78)
  if (kind === 'smoke') {
    ctx.save()
    ctx.globalAlpha = .94
    paintSmoke(ctx, point.x, point.y + size * .06, size * .75, local / 2850)
    const next = aim(targets, cycle + 1, width)
    paintSmoke(ctx, next.x, next.y + size * .07, size * .56, (local - 610) / 2500)
    ctx.restore()
  } else if (kind === 'tomato') {
    const hit = reduced ? 1 : clamp((local - 220) / 200)
    const bounce = .62 + .38 * hit + Math.sin(hit * Math.PI) * .31
    ctx.save()
    ctx.globalAlpha = reduced ? 1 : ease((local - 220) / 170) * (1 - ease((local - 1210) / 495))
    artwork(ctx, 'splat', point.x, point.y + ease((local - 420) / 970) * 13,
      size * .72 * bounce, (cycle % 3 - 1) * .22, 1 + ease((local - 420) / 970) * .11)
    ctx.restore()
  }
}

const fistFrames = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const auraFrames = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
const scaredFrames = [1, 2, 3, 2]
const reactionFrames = { fist: fistFrames, aura: auraFrames, scared: scaredFrames }

type Reaction = { type: TowerReactionKind; label?: string; start: number }

function drawReaction(ctx: CanvasRenderingContext2D, reaction: Reaction, elapsed: number, target: Point, width: number, height: number, reduced: boolean) {
  const { type, label } = reaction
  const frames = reactionFrames[type]
  const progress = clamp(elapsed / CELEBRATION_MS)
  const frame = reduced ? (type === 'fist' ? 5 : type === 'scared' ? 2 : 0)
    : frames[Math.min(frames.length - 1, Math.floor(progress * frames.length))]
  const tileWidth = type === 'fist' ? .85 : type === 'aura' ? .82 : .42
  const size = Math.min(width * tileWidth, height * .65) * (reduced ? 1 : between(.90, 1, ease(progress * 7)))
  const y = Math.max(size * .47, Math.min(height - size * .53, target.y - 11))
  ctx.save()
  ctx.shadowColor = '#281a1866'
  ctx.shadowBlur = 9
  sprite(ctx, type, frame, target.x, y + size * .42, size)
  ctx.restore()

  if (label) {
    ctx.save()
    ctx.font = 'bold 24px Grandstander, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const labelWidth = ctx.measureText(label).width + 32
    const top = Math.max(8, y - size * .46 - 36)
    const left = Math.max(4, Math.min(width - labelWidth - 4, target.x - labelWidth / 2))
    ctx.beginPath()
    ctx.roundRect(left, top, labelWidth, 38, 16)
    ctx.fillStyle = type === 'fist' ? '#ffe8aa' : '#d8f3ff'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = type === 'fist' ? '#8a531c' : '#176080'
    ctx.stroke()
    ctx.fillStyle = '#114257'
    ctx.fillText(label, left + labelWidth / 2, top + 20)
    ctx.restore()
  }
}

export function TowerQuizEffects({ floor, reaction, label }: { floor: number; reaction: TowerReactionKind | null; label?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef<Reaction | null>(null)

  useEffect(() => {
    current.current = reaction ? { type: reaction, label, start: performance.now() } : null
  }, [reaction, label])

  useEffect(() => {
    const node = canvas.current
    const ctx = node?.getContext('2d')
    if (!node || !ctx) return
    const hazards = TOWER_FLOORS[floor - 1].hazards.filter((hazard) => hazard !== 'none' && hazard !== 'shake')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const start = performance.now()
    let layoutAt = -Infinity
    let targets: Targets | null = null
    let animation = 0
    let drawn = false
    const draw = (now: number) => {
      animation = requestAnimationFrame(draw)
      const celebration = current.current
      if (!hazards.length && !celebration && !drawn) return
      const width = node.clientWidth
      const height = node.clientHeight
      if (!width || !height) return
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      const bitmapWidth = Math.round(width * ratio)
      const bitmapHeight = Math.round(height * ratio)
      if (node.width !== bitmapWidth || node.height !== bitmapHeight) {
        node.width = bitmapWidth
        node.height = bitmapHeight
        layoutAt = -Infinity
      }
      if (!targets || now - layoutAt > 120) {
        targets = readTargets(node)
        layoutAt = now
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, width, height)
      const elapsed = Math.max(0, now - start)
      for (const hazard of hazards) drawHazard(ctx, hazard, elapsed, targets, width, height, reduced)
      if (celebration) drawReaction(ctx, celebration, now - celebration.start, targets.question, width, height, reduced)
      drawn = Boolean(hazards.length || celebration)
    }
    animation = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(animation)
  }, [floor])

  return (
    <>
      <canvas ref={canvas} className={styles.effects} aria-hidden="true" />
      {label ? <span className="sr-only" role="status">{label}</span> : null}
    </>
  )
}
