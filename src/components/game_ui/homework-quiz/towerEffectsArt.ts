import { between, clamp, ease, oval } from './towerArt'

export type EffectPoint = { x: number; y: number }
type FlameSize = 'small' | 'medium' | 'large'

const flameShapes = {
  small: [{ x: 0, width: 29, height: 82, lean: 9 }],
  medium: [{ x: -19, width: 23, height: 53, lean: -17 }, { x: 4, width: 30, height: 90, lean: 4 }, { x: 27, width: 15, height: 40, lean: 13 }],
  large: [{ x: -37, width: 19, height: 45, lean: -12 }, { x: -17, width: 25, height: 77, lean: -22 }, { x: 5, width: 26, height: 92, lean: 11 }, { x: 27, width: 24, height: 62, lean: 19 }, { x: 43, width: 12, height: 38, lean: 7 }],
}
const flameFrames = [
  { tip: -8, reach: .89, fold: 7 },
  { tip: 4, reach: .99, fold: -3 },
  { tip: 15, reach: .92, fold: -8 },
  { tip: 3, reach: 1.06, fold: 2 },
  { tip: -14, reach: .97, fold: 11 },
]

function flameTongue(ctx: CanvasRenderingContext2D, x: number, w: number, h: number, tip: number, fold: number) {
  ctx.moveTo(x - w, 0)
  ctx.bezierCurveTo(x - w * 1.05, -h * .19, x - w * .8 + fold, -h * .42, x - w * .55, -h * .57)
  ctx.bezierCurveTo(x - w * .44, -h * .45, x + tip * .48, -h * .63, x + tip, -h)
  ctx.bezierCurveTo(x + tip + w * .48, -h * .72, x + w * .23 - fold, -h * .56, x + w * .66, -h * .38)
  ctx.quadraticCurveTo(x + w * 1.15, -h * .23, x + w, 0)
  ctx.quadraticCurveTo(x, h * .09, x - w, 0)
}

export function paintFlame(ctx: CanvasRenderingContext2D, x: number, base: number, span: number, size: FlameSize, elapsed: number, reduced = false) {
  const shape = flameShapes[size]
  const step = reduced ? 1 : Math.max(0, elapsed / 85)
  const frame = Math.floor(step)
  const t = ease(step - frame)
  ctx.save()
  ctx.translate(x, base)
  ctx.scale(span / 105, span / 105)
  ctx.lineJoin = 'round'
  const tongues = shape.map((tongue, index) => {
    const a = flameFrames[(frame + index * 2) % flameFrames.length]
    const b = flameFrames[(frame + index * 2 + 1) % flameFrames.length]
    return {
      ...tongue,
      height: tongue.height * between(a.reach, b.reach, t),
      tip: tongue.lean + between(a.tip, b.tip, t),
      fold: between(a.fold, b.fold, t),
    }
  })
  ctx.beginPath()
  for (const { x, width, height, tip, fold } of tongues) flameTongue(ctx, x, width, height, tip, fold)
  ctx.strokeStyle = '#a83328'
  ctx.lineWidth = 2.8
  ctx.stroke()
  for (const [i, { x, width, height, tip, fold }] of tongues.entries()) {
    ctx.beginPath()
    flameTongue(ctx, x, width, height, tip, fold)
    ctx.fillStyle = i % 2 ? '#f45427' : '#ed602b'
    ctx.fill()
  }
  for (const { x, width, height, tip, fold } of tongues) {
    ctx.beginPath()
    flameTongue(ctx, x + width * .08, width * .64, height * .69, tip * .73, fold * .44)
    ctx.fillStyle = '#ffb329'
    ctx.fill()
    ctx.beginPath()
    flameTongue(ctx, x + width * .14, width * .30, height * .43, tip * .46, fold * .19)
    ctx.fillStyle = '#ffe885'
    ctx.fill()
  }
  if (!reduced) {
    for (const [i, offset] of [-.27, .14, .38].entries()) {
      const age = (step * .115 + i * .32) % 1
      const emberY = -37 - age * 71
      const emberX = offset * 76 + Math.sin(age * 3 + i) * 10
      oval(ctx, emberX, emberY, 2.3 * (1 - age) + .7, 4 * (1 - age) + 1, i % 2 ? '#fabb4e' : '#ed7040')
    }
  }
  ctx.restore()
}

const smokeCurls = [
  { x: -.27, y: .03, size: .35 }, { x: -.11, y: -.23, size: .32 }, { x: .28, y: -.16, size: .35 },
  { x: .39, y: .10, size: .29 }, { x: .06, y: .15, size: .36 },
]

function drawCloud(ctx: CanvasRenderingContext2D, x: number, y: number, span: number, lean: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(lean)
  ctx.scale(span / 110, span / 110)
  ctx.beginPath()
  ctx.moveTo(-44, 15)
  ctx.bezierCurveTo(-62, 16, -66, -8, -48, -15)
  ctx.bezierCurveTo(-52, -31, -34, -43, -22, -34)
  ctx.bezierCurveTo(-17, -53, 11, -55, 20, -37)
  ctx.bezierCurveTo(37, -45, 53, -31, 49, -17)
  ctx.bezierCurveTo(68, -14, 70, 9, 57, 17)
  ctx.bezierCurveTo(60, 33, 37, 44, 25, 34)
  ctx.bezierCurveTo(16, 49, -8, 47, -14, 34)
  ctx.bezierCurveTo(-29, 40, -47, 30, -44, 15)
  ctx.closePath()
  ctx.fillStyle = '#b4b7c8'
  ctx.fill()
  ctx.lineWidth = 1.8
  ctx.strokeStyle = '#777c95'
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(-52, 4)
  ctx.bezierCurveTo(-41, 16, -30, -3, -21, 11)
  ctx.bezierCurveTo(-16, 17, 0, 27, 13, 17)
  ctx.bezierCurveTo(24, 9, 37, 18, 41, 7)
  ctx.quadraticCurveTo(53, 11, 61, 3)
  ctx.quadraticCurveTo(61, 18, 49, 18)
  ctx.bezierCurveTo(54, 31, 32, 37, 25, 29)
  ctx.bezierCurveTo(15, 43, -4, 41, -14, 29)
  ctx.bezierCurveTo(-30, 35, -42, 24, -38, 15)
  ctx.quadraticCurveTo(-51, 18, -52, 4)
  ctx.fillStyle = '#9297ae'
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(-47, -13)
  ctx.bezierCurveTo(-42, -28, -28, -35, -19, -25)
  ctx.bezierCurveTo(-15, -49, 10, -49, 18, -31)
  ctx.bezierCurveTo(31, -42, 47, -26, 41, -19)
  ctx.bezierCurveTo(34, -14, 24, -24, 17, -16)
  ctx.bezierCurveTo(6, -6, -4, -8, -12, -16)
  ctx.bezierCurveTo(-21, -21, -33, -6, -47, -13)
  ctx.fillStyle = '#e0e2eb'
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(-39, 1)
  ctx.bezierCurveTo(-29, -10, -17, -2, -11, 2)
  ctx.moveTo(22, 5)
  ctx.bezierCurveTo(27, -5, 40, -7, 46, -1)
  ctx.lineWidth = 2.2
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#858aa2'
  ctx.stroke()
  ctx.restore()
}

export function paintSmoke(ctx: CanvasRenderingContext2D, x: number, y: number, span: number, progress: number) {
  const t = clamp(progress)
  const spread = ease(t / .54)
  const scatter = ease((t - .46) / .54)
  const px = x + span * .15 * t
  const py = y - span * .3 * t
  ctx.save()
  ctx.globalAlpha *= ease(t / .13) * (1 - ease((t - .69) / .31))
  if (scatter < 1) {
    ctx.save()
    ctx.globalAlpha *= 1 - scatter
    drawCloud(ctx, px, py, span * (.32 + spread * .69), Math.sin(t * 5) * .13)
    ctx.restore()
  }
  if (scatter > 0) {
    ctx.globalAlpha *= ease(scatter * 3)
    for (const [i, curl] of smokeCurls.entries()) {
      const fan = .6 + scatter * .84
      drawCloud(ctx, px + curl.x * span * fan, py + curl.y * span * fan,
        curl.size * span * (1 - scatter * .7), (i - 2) * scatter * .30)
    }
  }
  ctx.restore()
}

function waterTrail(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, length: number) {
  ctx.beginPath()
  ctx.moveTo(x - width * .36, y)
  ctx.bezierCurveTo(x - width * .27, y + length * .44, x - width, y + length * .63, x - width * .57, y + length * .86)
  ctx.bezierCurveTo(x - width * .16, y + length * 1.08, x + width * .62, y + length * 1.09, x + width * .68, y + length * .79)
  ctx.bezierCurveTo(x + width * .68, y + length * .57, x + width * .16, y + length * .40, x + width * .36, y)
  ctx.closePath()
  ctx.fillStyle = '#2588ba'
  ctx.fill()
  ctx.lineWidth = 1.35
  ctx.strokeStyle = '#76dcf5'
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(x + width * .36, y + length * .59)
  ctx.quadraticCurveTo(x + width * .55, y + length * .88, x, y + length * .92)
  ctx.lineWidth = 2.1
  ctx.strokeStyle = '#d8f8ff'
  ctx.stroke()
}

export function paintDrip(ctx: CanvasRenderingContext2D, x: number, y: number, length: number, width: number, progress: number) {
  const t = clamp(progress)
  if (t <= 0 || t >= 1) return
  ctx.save()
  ctx.globalAlpha *= .88
  ctx.lineCap = 'round'
  const attached = ease(t / .40) * (1 - ease((t - .41) / .17))
  oval(ctx, x, y + 2, width * (1.65 - t), 3.25 * (1 - t) + 1, '#60c8ee')
  if (attached > .02) waterTrail(ctx, x, y + 2, width * .65, 8 + length * .31 * attached)
  const falling = clamp((t - .36) / .55)
  if (falling > 0 && falling < 1) {
    const dropY = y + length * (.24 + .76 * falling ** 1.72)
    waterTrail(ctx, x + Math.sin(falling * 4) * width * .4, dropY, width, width * (2.4 - falling))
    if (falling > .18) waterTrail(ctx, x - width * .72, dropY - falling * 39, width * .31, width * .72)
  }
  if (t > .86) {
    const fallOff = 1 - ease((t - .86) / .14)
    ctx.globalAlpha *= fallOff
    oval(ctx, x + width * .42, y + length + width, width * (2.6 - fallOff), 3.2 * fallOff + 1, '#4db7e1')
  }
  ctx.restore()
}

export function paintBamboo(ctx: CanvasRenderingContext2D, base: EffectPoint, tip: EffectPoint, thickness: number) {
  const dx = tip.x - base.x
  const dy = tip.y - base.y
  const length = Math.hypot(dx, dy)
  const r = thickness / 2
  if (length < r) return
  ctx.save()
  ctx.translate(base.x, base.y)
  ctx.rotate(Math.atan2(dy, dx))
  const shades = ctx.createLinearGradient(0, -r, 0, r)
  shades.addColorStop(0, '#b7d45d')
  shades.addColorStop(.31, '#90b941')
  shades.addColorStop(.73, '#537a2c')
  shades.addColorStop(1, '#34552b')
  ctx.beginPath()
  ctx.roundRect(0, -r, length, thickness, r * .54)
  ctx.fillStyle = shades
  ctx.fill()
  ctx.lineWidth = 1.7
  ctx.strokeStyle = '#344a25'
  ctx.stroke()
  for (let ring = length - thickness * 2.8; ring > 0; ring -= thickness * 4.6) {
    ctx.beginPath()
    ctx.moveTo(ring, -r + .75)
    ctx.bezierCurveTo(ring + r * .45, -r * .47, ring + r * .38, r * .47, ring, r - .75)
    ctx.strokeStyle = '#e9cc78'
    ctx.lineWidth = 2.2
    ctx.stroke()
  }
  oval(ctx, length - r * .34, 0, r * .28, r * .79, '#c2bc71')
  oval(ctx, length - r * .28, 0, r * .14, r * .54, '#5b6433')
  ctx.restore()
}

const splitAngles = [0, .75, 1.48, 2.14, 2.91, 3.42, 4.18, 5.07, 5.69]
const splitLengths = [.92, .53, .74, .43, 1, .67, .86, .51, .78]

function traceSplit(ctx: CanvasRenderingContext2D, points: EffectPoint[], growth: number) {
  ctx.moveTo(points[0].x, points[0].y)
  const extent = clamp(growth) * (points.length - 1)
  for (let i = 1; i <= Math.ceil(extent); i += 1) {
    const from = points[i - 1]
    const to = points[i]
    const end = Math.min(1, extent - i + 1)
    ctx.lineTo(between(from.x, to.x, end), between(from.y, to.y, end))
  }
}

export function paintFracture(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, age: number, seed: number, surface: 'wood' | 'glass') {
  if (age < 0) return
  const glass = surface === 'glass'
  const growth = ease(age / (glass ? 275 : 210))
  const spokes = glass ? 9 : 6
  const curves = splitAngles.slice(0, spokes).map((offset, i) => {
    const angle = offset + seed * .61
    const length = radius * splitLengths[i]
    return [0, .16, .43, .69, 1].map((fraction, j) => {
      const turn = j % 2 ? -.14 : .14
      return { x: x + Math.cos(angle + turn) * length * fraction, y: y + Math.sin(angle + turn) * length * fraction }
    })
  })
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const spark = 1 - ease(age / 180)
  if (spark > 0) {
    oval(ctx, x, y, radius * .11 * spark, radius * .087 * spark, glass ? '#effbff' : '#ffd194')
  }
  ctx.beginPath()
  for (const [i, points] of curves.entries()) {
    traceSplit(ctx, points, growth)
    if (i % 2 || growth <= .42) continue
    const start = points[2]
    const nearby = curves[(i + 1) % curves.length][3]
    const fork = { x: between(start.x, nearby.x, .7), y: between(start.y, nearby.y, .7) }
    traceSplit(ctx, [start, fork, nearby], (growth - .42) / .58)
  }
  ctx.lineWidth = glass ? 3 : 2.8
  ctx.strokeStyle = glass ? '#f4fbff' : '#ffd294'
  ctx.stroke()
  ctx.lineWidth = glass ? 1.45 : 1.55
  ctx.strokeStyle = glass ? '#3d5971' : '#642f24'
  ctx.stroke()
  if (age < 570) {
    ctx.globalAlpha *= (1 - ease(age / 570)) * .76
    for (const [i, angle] of splitAngles.slice(0, 6).entries()) {
      const distance = radius * ease(age / 560) * (.22 + (i % 3) * .15)
      const dx = x + Math.cos(angle) * distance
      const dy = y + Math.sin(angle) * distance + (age / 125) ** 2
      ctx.beginPath()
      ctx.moveTo(dx - 3, dy)
      ctx.lineTo(dx + 4, dy - 2)
      ctx.lineTo(dx + 1, dy + 4)
      ctx.fillStyle = glass ? '#9bdafa' : '#e6a359'
      ctx.fill()
    }
  }
  ctx.restore()
}
