'use client'

import { useEffect, useRef } from 'react'
import { TOWER_FLOORS, type TowerHazard } from '@/lib/homework/tower'
import { artwork, between, CELEBRATION_MS, clamp, ease, oval, sprite } from './towerArt'
import styles from './tower.module.css'

export type TowerReactionKind = 'fist' | 'aura' | 'scared'

type Point = { x: number; y: number }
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

function glass(ctx: CanvasRenderingContext2D, point: Point, radius: number, amount: number, seed: number) {
  const { x, y } = point
  const r = radius * ease(amount)
  if (r <= 0) return
  const impact = ovalRing(x, y, Math.min(17, r * .22), seed)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  poly(ctx, impact)
  ctx.closePath()
  ctx.fillStyle = 'rgba(215,227,234,.90)'
  ctx.fill()
  ctx.strokeStyle = '#364c61'
  ctx.lineWidth = 2.1
  ctx.stroke()

  impact.forEach((root, i) => {
    const angle = Math.atan2(root.y - y, root.x - x)
    const length = r * (i % 3 === 0 ? 1.28 : i % 2 === 0 ? .83 : .63)
    const bend = (i % 2 ? .18 : -.19)
    const mid = { x: x + Math.cos(angle + bend) * length * .44, y: y + Math.sin(angle + bend) * length * .44 }
    const tip = { x: x + Math.cos(angle - bend * .42) * length, y: y + Math.sin(angle - bend * .42) * length }
    const fork = { x: mid.x + Math.cos(angle + bend * 2) * length * .44, y: mid.y + Math.sin(angle + bend * 2) * length * .44 }
    poly(ctx, [root, mid, tip])
    ctx.lineWidth = 3.4
    ctx.strokeStyle = '#f1f9ff'
    ctx.stroke()
    ctx.lineWidth = 1.9
    ctx.strokeStyle = '#435365'
    ctx.stroke()
    if (i % 2 === 0) {
      poly(ctx, [mid, tip, fork])
      ctx.fillStyle = 'rgba(105,150,174,.33)'
      ctx.fill()
      poly(ctx, [mid, fork])
      ctx.lineWidth = 1.2
      ctx.stroke()
    }
  })
  ctx.restore()
}

function ovalRing(x: number, y: number, radius: number, seed: number): Point[] {
  return Array.from({ length: 10 }, (_, i) => {
    const angle = i * Math.PI / 5 + seed * .75
    const length = radius * (i % 2 === 0 ? 1 : .68)
    return { x: x + Math.cos(angle) * length, y: y + Math.sin(angle) * length }
  })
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
      glass(ctx, point, radius, reduced ? 1 : clamp((age - hit) / 230), i)
    }
  }
}

function drawHazard(ctx: CanvasRenderingContext2D, kind: TowerHazard, time: number, targets: Targets, width: number, height: number, reduced: boolean) {
  if (kind === 'crack') {
    drawCracks(ctx, time, targets, width, height, reduced)
    return
  }
  const cycleLength = kind === 'bamboo' ? 2200 : 1870
  const cycle = Math.floor(time / cycleLength)
  const local = time % cycleLength
  const point = aim(targets, cycle, width)
  const size = Math.min(width, height * .78)
  const appear = reduced ? 1 : ease((local - 220) / 170)
  const leave = reduced ? 1 : 1 - ease((local - 1210) / 495)
  ctx.save()
  ctx.globalAlpha = appear * leave
  if (kind === 'tomato') {
    const hit = reduced ? 1 : clamp((local - 220) / 200)
    const bounce = .62 + .38 * hit + Math.sin(hit * Math.PI) * .31
    artwork(ctx, 'splat', point.x, point.y + ease((local - 420) / 970) * 13, size * .72 * bounce, (cycle % 3 - 1) * .22, 1 + ease((local - 420) / 970) * .11)
  } else if (kind === 'bamboo') {
    const sweep = reduced ? 1 : ease((local - 160) / 390) * (1 - ease((local - 1430) / 500))
    artwork(ctx, 'bamboo', between(width * 1.18, point.x, sweep), point.y + (1 - sweep) * 36,
      width * 1.12, .18 + sweep * .18)
  } else if (kind === 'fire') {
    const second = aim(targets, cycle + 2, width)
    const flicker = reduced ? 0 : Math.sin(local / 69) * .07
    artwork(ctx, 'flame', point.x, point.y, size * .58, flicker, 1 + flicker)
    ctx.globalAlpha *= .84
    artwork(ctx, 'flame', second.x, second.y + 14, size * .42, -.11 - flicker, 1 - flicker)
  } else if (kind === 'smoke') {
    ctx.globalAlpha *= .94
    for (let puff = 0; puff < 5; puff += 1) {
      const x = point.x + (puff - 2) * width * .082
      const y = point.y + Math.sin(puff * 1.8) * 20 - appear * 17
      const fog = ctx.createRadialGradient(x, y, 4, x, y, size * .23)
      fog.addColorStop(0, '#ae9bbc')
      fog.addColorStop(.63, '#cabbd8d0')
      fog.addColorStop(1, '#d2c2e300')
      oval(ctx, x, y, size * .23, size * .23, fog)
    }
  } else if (kind === 'water') {
    for (let drop = 0; drop < 8; drop += 1) {
      const x = point.x + Math.cos(drop * 2.4) * size * (.07 + drop * .026)
      const y = point.y + Math.sin(drop * 2.4) * 33 + appear * 19
      oval(ctx, x, y, 15, 23, '#3b9fc6d6')
      oval(ctx, x - 4, y - 7, 4, 7, '#dcfcffeb')
    }
  }
  ctx.restore()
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
