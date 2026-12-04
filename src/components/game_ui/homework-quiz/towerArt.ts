const ROOT = '/images/homework-tower'
export const TOWER_IMAGE = `${ROOT}/tower.webp`
export const TOWER_FOREST = `${ROOT}/forest-ground.webp`
export const TILE = 320
export const CELEBRATION_MS = 820

const sources = {
  tower: TOWER_IMAGE,
  forest: TOWER_FOREST,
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
  splat: `${ROOT}/tomato-splat.webp`,
  flame: `${ROOT}/flame.webp`,
  bamboo: `${ROOT}/bamboo.webp`,
  redNinja: '/images/ninja-climb/ninja_red_cheer.png',
  blueNinja: '/images/ninja-climb/ninja_blue_cheer.png',
}

type Art = keyof typeof sources
const loaded: Partial<Record<Art, HTMLImageElement>> = {}

function image(name: Art): HTMLImageElement {
  const existing = loaded[name]
  if (existing) return existing
  const bitmap = new Image()
  bitmap.src = sources[name]
  loaded[name] = bitmap
  return bitmap
}

export function preloadTowerEntrance() {
  for (const name of ['tower', 'forest', 'standing', 'running'] as const) image(name)
}

export function preloadTowerArt() {
  for (const name of Object.keys(sources) as Art[]) image(name)
}

export function ready(name: Art) {
  const bitmap = image(name)
  return bitmap.complete && bitmap.naturalWidth > 0 ? bitmap : null
}

export function sprite(ctx: CanvasRenderingContext2D, name: Art, frame: number, x: number, feet: number, size: number) {
  const bitmap = ready(name)
  if (!bitmap) return
  const columns = bitmap.naturalWidth / TILE
  const baseline = name === 'pig' || name === 'crocodile' ? 283 / TILE : 296 / TILE
  ctx.drawImage(bitmap, frame % columns * TILE, Math.floor(frame / columns) * TILE, TILE, TILE,
    x - size / 2, feet - size * baseline, size, size)
}

export function artwork(ctx: CanvasRenderingContext2D, name: Art, x: number, y: number, width: number, angle = 0, stretch = 1) {
  const bitmap = ready(name)
  if (!bitmap) return
  const height = width * bitmap.naturalHeight / bitmap.naturalWidth * stretch
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.drawImage(bitmap, -width / 2, -height / 2, width, height)
  ctx.restore()
}

export function clamp(value: number) { return Math.max(0, Math.min(1, value)) }
export function ease(value: number) {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}
export function between(a: number, b: number, t: number) { return a + (b - a) * t }

export function oval(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string | CanvasGradient) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fill()
}
