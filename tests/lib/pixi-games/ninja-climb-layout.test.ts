import { describe, it, expect } from 'vitest'
import { NinjaClimbLayoutManager, TURN_POWER_GAP, TURN_POWER_LABEL_WIDTH, TURN_POWER_WIDTH } from '@/lib/pixi-games/ninja-climb/managers/NinjaClimbLayoutManager'

describe('NinjaClimbLayoutManager HUD sizes', () => {
  it('uses enlarged clouds, timer, and question image at the 1200×700 base', () => {
    const layout = new NinjaClimbLayoutManager(1200, 700)
    const p = layout.getLayoutParams()
    expect(p.cloudWidth).toBeGreaterThanOrEqual(260)
    expect(p.cloudHeight).toBeGreaterThanOrEqual(140)
    expect(p.timerRadius).toBeGreaterThanOrEqual(50)
    expect(p.timerNavClearance).toBeGreaterThanOrEqual(80)
    expect(p.questionImageMaxWidth).toBeGreaterThanOrEqual(200)
    expect(p.questionImageMaxHeight).toBeGreaterThanOrEqual(200)
    expect(p.questionImageGap).toBeGreaterThanOrEqual(28)
  })

  it('keeps the timer below the nav cluster', () => {
    const layout = new NinjaClimbLayoutManager(1200, 700)
    const p = layout.getLayoutParams()
    const timerTop = p.timerNavClearance
    expect(timerTop).toBeGreaterThan(40)
    expect(timerTop + p.timerRadius * 2).toBeLessThan(p.skyBandHeight + p.timerRadius)
  })

  it('fits three full-size powers on the right of a classroom question bar', () => {
    const layout = new NinjaClimbLayoutManager(1200, 700)
    const bar = layout.getQuestionBarLayout(3)
    expect(bar.powerScale).toBe(1)
    expect(bar.questionX + bar.questionWidth).toBeLessThan(bar.powerX)
    expect(bar.powerX + 3 * TURN_POWER_WIDTH + 2 * TURN_POWER_GAP).toBeLessThan(1200)
    expect(layout.getQuestionBarLayout(0).questionWidth).toBeGreaterThan(bar.questionWidth)
  })

  it('preserves room for the question and three powers after resizing to a phone', () => {
    const layout = new NinjaClimbLayoutManager(1200, 700)
    layout.updateLayout(375, 667)
    const bar = layout.getQuestionBarLayout(3)
    expect(bar.powerScale).toBeLessThan(1)
    expect(bar.questionWidth).toBeGreaterThan(145)
    expect(bar.questionX + bar.questionWidth).toBeLessThan(bar.powerX)
    expect(bar.powerX + (3 * TURN_POWER_WIDTH + 2 * TURN_POWER_GAP) * bar.powerScale).toBeLessThan(375)
  })

  it.each([375, 940, 1440, 1920])('centers the power label above one tile without crowding the question at %i px', (width) => {
    const bar = new NinjaClimbLayoutManager(width, 700).getQuestionBarLayout(1)
    expect(bar.powerLabelX).toBeCloseTo(bar.powerX + TURN_POWER_WIDTH * bar.powerScale / 2)
    expect(bar.powerLabelX - TURN_POWER_LABEL_WIDTH * bar.powerScale / 2)
      .toBeGreaterThan(bar.questionX + bar.questionWidth)
  })

  it('increases question text, image, and bar height on roomy displays', () => {
    const tablet = new NinjaClimbLayoutManager(940, 705).getLayoutParams()
    const laptop = new NinjaClimbLayoutManager(1440, 900).getLayoutParams()
    const desktop = new NinjaClimbLayoutManager(1920, 1080).getLayoutParams()
    expect(desktop.bottomBarHeight).toBeGreaterThan(laptop.bottomBarHeight)
    expect(laptop.bottomBarHeight).toBeGreaterThan(tablet.bottomBarHeight)
    expect(laptop.questionFontSize).toBeGreaterThan(tablet.questionFontSize)
    expect(desktop.questionFontSize).toBeGreaterThan(laptop.questionFontSize)
    expect(laptop.questionImageMaxWidth).toBe(288)
    expect(laptop.questionImageMaxUpscale).toBe(1.2)
    expect(tablet.questionImageMaxUpscale).toBe(1)
  })
})
