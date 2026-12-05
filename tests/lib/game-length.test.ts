import { describe, expect, it } from 'vitest'
import {
  formatPlayTime,
  ninjaSummitForLength,
  ninjaTurnLimit,
  isNinjaTargetScore,
  tugTurnsForLength,
} from '@/lib/game-length'
import { computeSummitPoints } from '@/lib/pixi-games/ninja-climb/managers/NinjaClimbRaceManager'

describe('game length', () => {
  it('resolves the summit for legacy Ninja Climb length settings', () => {
    expect(ninjaSummitForLength(15, 'regular')).toBe(computeSummitPoints(15))
    expect(ninjaSummitForLength(15, 'short')).toBe(600)
    expect(ninjaSummitForLength(15, 'long')).toBe(2400)
    expect(ninjaSummitForLength(3, 'short')).toBe(240)
  })

  it('sizes the Ninja Climb question budget to the target with a 60-question cap', () => {
    expect([600, 800, 1000, 1200, 2400].map((score) => ninjaTurnLimit(score, 2)))
      .toEqual([30, 40, 50, 60, 60])
    expect(isNinjaTargetScore(1000)).toBe(true)
    expect(isNinjaTargetScore('1000')).toBe(false)
    expect(isNinjaTargetScore(2400)).toBe(false)
  })

  it('retains the length choices for Tug of War', () => {
    expect(tugTurnsForLength(15, 2, 'short')).toBe(15)
    expect(tugTurnsForLength(15, 2, 'regular')).toBe(30)
    expect(tugTurnsForLength(15, 2, 'long')).toBe(60)
  })

  it('turns the question timer into a classroom estimate', () => {
    expect(formatPlayTime(60, 15)).toBe('About 15 minutes')
    expect(formatPlayTime(30, 15)).toBe('About 8 minutes')
    expect(formatPlayTime(4, 15)).toBe('About 1 minute')
    expect(formatPlayTime(2, 10)).toBe('Under a minute')
  })
})
