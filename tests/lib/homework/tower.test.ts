import { describe, expect, it } from 'vitest'
import { challengeSeconds, CHALLENGE_GOAL, gradeChallengeTap, shouldShake, STARTING_LIVES } from '@/lib/homework/rules'
import { floorForCorrect, QUESTIONS_PER_FLOOR, QUICK_CHALLENGE_VERSION, QUICK_QUESTIONS_PER_FLOOR, sceneAfterCorrect, towerAnswerCelebrations, towerFrameForCorrect, towerRunRules, TOWER_FLOORS } from '@/lib/homework/tower'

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

  it('uses all ten floors in a fifty-answer quick challenge', () => {
    const perFloor = QUICK_QUESTIONS_PER_FLOOR
    expect(perFloor * TOWER_FLOORS.length).toBe(50)
    for (let floor = 1; floor <= 10; floor += 1) {
      const correct = (floor - 1) * perFloor
      expect(floorForCorrect(correct, perFloor)).toBe(floor)
      expect(sceneAfterCorrect(correct + 4, perFloor)).toBeUndefined()
      if (floor > 1) expect(sceneAfterCorrect(correct, perFloor)).toEqual({ kind: 'climb', floor })
    }
    expect(sceneAfterCorrect(50, perFloor)).toEqual({ kind: 'finale', floor: 10 })
    expect(sceneAfterCorrect(30)).toEqual({ kind: 'climb', floor: 4 })
  })

  it('lines up tower shake with the existing quiz clock', () => {
    TOWER_FLOORS.forEach((floor, index) => {
      expect(floor.hazards.includes('shake')).toBe(shouldShake(challengeSeconds(index * QUESTIONS_PER_FLOOR)))
    })
  })
})

describe('homework tower celebrations', () => {
  it('reserves the fist pump for every fifth correct answer', () => {
    expect(towerAnswerCelebrations(true, 4, [], 2000).celebrations).toEqual([])
    expect(towerAnswerCelebrations(true, 5, [], 2000).celebrations).toEqual([{ kind: 'fist', label: '5 done' }])
    expect(towerAnswerCelebrations(true, 10, [1400, 1200], 1400)).toEqual({
      recentTimes: [],
      celebrations: [{ kind: 'fist', label: '10 done' }, { kind: 'aura', label: 'Super fast!' }],
    })
  })

  it('requires three consecutive correct answers in less than five seconds total', () => {
    const exactlyFiveSeconds = towerAnswerCelebrations(true, 3, [1700, 1700], 1600)
    expect(exactlyFiveSeconds).toEqual({ recentTimes: [1700, 1600], celebrations: [] })
    const speed = towerAnswerCelebrations(true, 4, exactlyFiveSeconds.recentTimes, 1600)
    expect(speed).toEqual({ recentTimes: [], celebrations: [{ kind: 'aura', label: 'Super fast!' }] })
    expect(towerAnswerCelebrations(true, 6, speed.recentTimes, 200)).toEqual({ recentTimes: [200], celebrations: [] })
    expect(towerAnswerCelebrations(false, 9, [900, 1100], 300)).toEqual({ recentTimes: [], celebrations: [] })
  })
})

describe('quick challenge score replay', () => {
  it('reuses the floor clock and caps a successful score at fifty', () => {
    const { questionsPerFloor, goalCorrect, extraLifeAt } = towerRunRules(true, QUICK_CHALLENGE_VERSION)
    expect(towerFrameForCorrect(0, questionsPerFloor).seconds).toBe(20)
    expect(towerFrameForCorrect(49, questionsPerFloor).seconds).toBe(10)
    expect(towerRunRules(true).goalCorrect).toBe(30)
    expect(towerRunRules(false).goalCorrect).toBe(100)
    let livesLeft = STARTING_LIVES
    let extraLifeGranted = false
    for (let correctCount = 0; correctCount < goalCorrect; correctCount += 1) {
      const frame = towerFrameForCorrect(correctCount, questionsPerFloor)
      expect(frame.seconds).toBe(challengeSeconds(Math.floor(correctCount / questionsPerFloor) * QUESTIONS_PER_FLOOR) + 5)
      const grade = gradeChallengeTap({
        correctCount, livesLeft, extraLifeGranted, goalCorrect, extraLifeAt,
        runStartedAtMs: 0, questionStartedAtMs: 0, timeLimitMs: frame.timeLimitMs, nowMs: 1200,
        timedOut: false, selectedAnswer: 'a', correctAnswer: 'a',
      })
      livesLeft = grade.livesLeft
      extraLifeGranted = grade.extraLifeGranted
      expect(livesLeft).toBe(grade.correctCount >= 10 ? 2 : 1)
      expect(grade.endReason).toBe(grade.correctCount === 50 ? 'COMPLETE' : null)
      expect(grade.reachedHundred).toBe(false)
    }
  })
})
