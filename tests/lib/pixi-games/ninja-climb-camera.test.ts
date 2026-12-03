import { describe, expect, it } from 'vitest'
import {
  CLIMB_MAX_ZOOM,
  cliffScreenOffsetY,
  frameClimbers,
  type ClimberPoint,
} from '@/lib/pixi-games/ninja-climb/cameraFrame'
import { NinjaClimbLayoutManager } from '@/lib/pixi-games/ninja-climb/managers/NinjaClimbLayoutManager'
import { buildCliffLayout } from '@/lib/pixi-games/ninja-climb/mountainPath'

const playHeight = 480
const ninjaSize = 128

function climber(partial: Partial<ClimberPoint> & Pick<ClimberPoint, 'y' | 'stepIndex'>): ClimberPoint {
  return {
    x: 400,
    active: false,
    ...partial,
  }
}

describe('frameClimbers', () => {
  it('zooms out to the overview and keeps close climbers together', () => {
    const frame = frameClimbers(
      [
        climber({ y: 1000, stepIndex: 1, active: true }),
        climber({ y: 1040, stepIndex: 2, x: 520 }),
      ],
      playHeight,
      ninjaSize
    )
    expect(frame.zoom).toBe(CLIMB_MAX_ZOOM)
    expect(frame.offscreen).toEqual([])
    expect(frame.x).toBe(460)
    expect(frame.y).toBeCloseTo(962.4)
  })

  it('centers the active climber and points at a rival the window cannot hold', () => {
    const frame = frameClimbers(
      [
        climber({ y: 2000, stepIndex: 2, active: true, x: 300 }),
        climber({ y: 400, stepIndex: 12, x: 700 }),
      ],
      playHeight,
      ninjaSize
    )
    expect(frame.zoom).toBe(CLIMB_MAX_ZOOM)
    expect(frame.x).toBe(300)
    expect(frame.y).toBeCloseTo(2000 - ninjaSize * 0.45)
    expect(frame.offscreen).toEqual([{ stepDelta: 10, direction: -1 }])
  })

  it('does not invent a rival marker for one climber', () => {
    const frame = frameClimbers(
      [climber({ y: 800, stepIndex: 0, active: true })],
      playHeight,
      ninjaSize
    )
    expect(frame.offscreen).toEqual([])
    expect(frame.zoom).toBe(CLIMB_MAX_ZOOM)
  })
})

describe('camera at the base', () => {
  it.each([[1920, 1080], [1440, 900], [940, 705], [932, 431], [375, 667]])(
    'keeps the painted base against the question bar or below it at %i×%i',
    (width, height) => {
      const layout = new NinjaClimbLayoutManager(width, height)
      const play = layout.getPlayWindow(height)
      const cliff = buildCliffLayout({ totalSteps: 20, screenWidth: width })
      const base = cliff.tiles[0]
      const paintedBottom = base.bottomY - base.height * 22 / 1024
      const foot = cliff.waypoints[0]
      const frame = frameClimbers([climber({ ...foot, stepIndex: 0, active: true })], play.height, layout.getLayoutParams().ninjaDisplaySize)
      const translation = cliffScreenOffsetY(frame.y, frame.zoom, play, paintedBottom)
      const paintedY = translation + paintedBottom * frame.zoom
      expect(paintedY).toBeGreaterThanOrEqual(play.bottom - 0.01)
      expect(translation + foot.y * frame.zoom).toBeLessThan(play.bottom)
    }
  )

  it('keeps the normal camera centering once the climbers are up the cliff', () => {
    const play = { top: 260, bottom: 850 }
    expect(cliffScreenOffsetY(2000, 0.7, play, 3980)).toBe((260 + 850) / 2 - 2000 * 0.7)
  })
})
