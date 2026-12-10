import type { Graphics } from 'pixi.js'
import type { PlayerCount } from './content'

export interface SwimDock {
  x: number
  y: number
  radius: number
  facing: number
}

export const SWIM_SLOT_EDGE = 24
export const SWIM_DOCK_MARGIN = 8

const CORNERS = {
  2: [[0, 1], [1, 0]],
  3: [[0, 1], [1, 1], [0, 0]],
  4: [[0, 1], [1, 1], [0, 0], [1, 0]],
} as const

export function swimDocksFor(width: number, height: number, players: PlayerCount): SwimDock[] {
  const radius = Math.min(66, Math.min(width, height) * 0.14)
  const inset = radius + SWIM_DOCK_MARGIN
  return CORNERS[players].map(([right, bottom]) => {
    const x = right ? width - inset : inset
    const y = bottom ? height - inset : inset
    return { x, y, radius, facing: Math.atan2(height / 2 - y, width / 2 - x) }
  })
}

export function keepOutOfSwimDocks(
  point: { x: number; y: number },
  docks: readonly SwimDock[],
  clearance: number,
  bounds: { minX: number; maxX: number; minY: number; maxY: number },
  previous?: { x: number; y: number }
) {
  point.x = Math.max(bounds.minX, Math.min(bounds.maxX, point.x))
  point.y = Math.max(bounds.minY, Math.min(bounds.maxY, point.y))
  for (const dock of docks) {
    const dx = point.x - dock.x
    const dy = point.y - dock.y
    const distance = Math.hypot(dx, dy)
    const radius = dock.radius + clearance
    if (distance >= radius) continue
    const angle = distance > 0 ? Math.atan2(dy, dx) : dock.facing
    const x = dock.x + Math.cos(angle) * radius
    const y = dock.y + Math.sin(angle) * radius
    const inBounds = x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY
    // Stop a swimmer against the shoreline, or move a newly resized item toward open water.
    if (!inBounds && previous && Math.hypot(previous.x - dock.x, previous.y - dock.y) >= radius
      && previous.x >= bounds.minX && previous.x <= bounds.maxX && previous.y >= bounds.minY && previous.y <= bounds.maxY) {
      point.x = previous.x
      point.y = previous.y
      continue
    }
    point.x = inBounds ? x : Math.max(bounds.minX, Math.min(bounds.maxX, dock.x + Math.cos(dock.facing) * radius))
    point.y = inBounds ? y : Math.max(bounds.minY, Math.min(bounds.maxY, dock.y + Math.sin(dock.facing) * radius))
  }
}

export function drawSwimDocks(art: Graphics, docks: readonly SwimDock[]) {
  art.clear()
  for (const { x, y, radius, facing } of docks) {
    art.circle(x, y + 4, radius).fill({ color: 0x104c57, alpha: 0.28 })
      .circle(x, y, radius).fill(0x639d54).stroke({ width: 3, color: 0x245c50 })
      .circle(x, y - 1, radius * 0.92).fill(0x89bc62)
      .circle(x, y - 1, radius * 0.89).stroke({ width: 1, color: 0xc0da83, alpha: 0.65 })
    for (const offset of [-2.45, -1.5, -0.55, 0.55, 1.5, 2.45]) {
      const angle = facing + offset
      art.moveTo(x, y).quadraticCurveTo(
        x + Math.cos(angle + 0.22) * radius * 0.65, y + Math.sin(angle + 0.22) * radius * 0.65,
        x + Math.cos(angle) * radius * 0.9, y + Math.sin(angle) * radius * 0.9
      ).stroke({ width: 2, color: 0x527c45, alpha: 0.7, cap: 'round' })
    }
    const fold = facing + Math.PI
    art.poly([
      x, y,
      x + Math.cos(fold - 0.2) * radius * 0.97, y + Math.sin(fold - 0.2) * radius * 0.97,
      x + Math.cos(fold + 0.2) * radius * 0.97, y + Math.sin(fold + 0.2) * radius * 0.97,
    ]).fill(0x528d55)
  }
}
