import { describe, expect, it } from 'vitest'
import { challengeSeconds, CHALLENGE_GOAL, shouldShake } from '@/lib/homework/rules'
import { floorForCorrect, QUESTIONS_PER_FLOOR, sceneAfterCorrect, TOWER_FLOORS } from '@/lib/homework/tower'

describe('homework tower progression', () => {
  it('keeps each set of ten correct answers on its floor before climbing', () => {
    expect(TOWER_FLOORS.length * QUESTIONS_PER_FLOOR).toBe(CHALLENGE_GOAL)
    for (let index = 0; index < TOWER_FLOORS.length; index += 1) {
      const first = index * QUESTIONS_PER_FLOOR
      expect(floorForCorrect(first)).toBe(index + 1)
      expect(floorForCorrect(first + 9)).toBe(index + 1)
      expect(sceneAfterCorrect(first + 9)).toBeUndefined()
      expect(sceneAfterCorrect(first)).toEqual(index === 0 ? undefined : { kind: 'climb', floor: index + 1 })
      if (index > 0) expect(TOWER_FLOORS[index].landing).toBeLessThan(TOWER_FLOORS[index - 1].landing)
    }
    expect(floorForCorrect(CHALLENGE_GOAL)).toBe(10)
    expect(sceneAfterCorrect(CHALLENGE_GOAL)).toEqual({ kind: 'finale', floor: 10 })
  })

  it('lines up tower shake with the existing quiz clock', () => {
    TOWER_FLOORS.forEach((floor, index) => {
      expect(floor.hazards.includes('shake')).toBe(shouldShake(challengeSeconds(index * QUESTIONS_PER_FLOOR)))
    })
  })
})
