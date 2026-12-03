import { describe, expect, it } from 'vitest'
import { swimFrames } from '@/lib/pixi-games/word-chompers/swimContent'
import { GRAMMAR_FOCUSES, promptsForFocus } from '@/lib/pixi-games/sentence-builder/content'
import { biteQuestions } from '@/lib/pixi-games/word-chompers/content'
import {
  keysForPlayers,
  shuffle,
  swimBubblePool,
  swimMatch,
  swimChoices,
  swimRoundWinners,
  takeRoundQueue,
} from '@/lib/pixi-games/word-chompers/round'

describe('word chomper grammar', () => {
  it('turns each sentence into a verb-form blank and a pronoun blank', () => {
    for (const focus of GRAMMAR_FOCUSES) {
      const pronouns = biteQuestions(focus, 'pronoun')
      const verbs = biteQuestions(focus, 'verb')
      expect(pronouns).toHaveLength(promptsForFocus(focus).length)
      expect(verbs.length).toBeGreaterThanOrEqual(promptsForFocus(focus).length)
      for (const question of [...pronouns, ...verbs]) {
        expect(question.clue).toContain('___')
        expect(question.decoys).toHaveLength(3)
        expect(question.decoys).not.toContain(question.answer)
        expect(question.example).toContain(question.answer)
        expect(question.clue.endsWith(question.example.endsWith('?') ? '?' : '.')).toBe(true)
      }
    }
  })

  it('asks for the verb form, and for the subject pronoun', () => {
    const verb = biteQuestions('present-simple', 'verb').find((item) => item.id.startsWith('maya-apple'))
    const pronoun = biteQuestions('present-simple', 'pronoun').find((item) => item.id.startsWith('maya-apple'))
    expect(verb).toMatchObject({
      clue: 'She ___ an apple.',
      answer: 'eats',
      decoys: ['eat', 'eating', 'ate'],
      example: 'She eats an apple.',
    })
    expect(pronoun).toMatchObject({
      clue: '___ eats an apple.',
      answer: 'She',
      decoys: ['Her', 'Hers', 'Shes'],
    })

    const aux = biteQuestions('present-continuous', 'verb').find((item) => item.clue === 'She ___ eating an apple.')
    const ing = biteQuestions('present-continuous', 'verb').find((item) => item.clue === 'She is ___ an apple.')
    expect(aux?.answer).toBe('is')
    expect(ing?.answer).toBe('eating')

    const question = biteQuestions('wh-question', 'pronoun').find((item) => item.id.startsWith('maya-apple'))
    expect(question).toMatchObject({ clue: 'What is ___ eating?', answer: 'she' })
  })

  it('accepts sensible combinations and rejects mismatched objects and verb forms', () => {
    const present = swimFrames('present-simple')[0].sentences
    expect(swimMatch(present, ['She', 'eats', 'some soup'])).toBe('complete')
    expect(swimMatch(present, ['They', 'eat', 'an apple'])).toBe('complete')
    expect(swimMatch(present, ['They', 'eats', 'an apple'])).toBe('reject')
    expect(swimMatch(present, ['He', 'rides', 'a bike'])).toBe('complete')
    expect(swimMatch(present, ['He', 'rides', 'a book'])).toBe('reject')

    const past = swimFrames('past-simple-irregular')[0].sentences
    expect(swimMatch(past, ['He', 'rode', 'a bike'])).toBe('complete')
    expect(swimMatch(past, ['He', 'rode', 'some soup'])).toBe('reject')

    const continuous = swimFrames('present-continuous')[0].sentences
    expect(swimMatch(continuous, ['I', 'am', 'riding', 'a bike'])).toBe('complete')
    expect(swimMatch(continuous, ['I', 'is', 'riding', 'a bike'])).toBe('reject')
    expect(swimMatch(continuous, ['I', 'am', 'riding', 'a book'])).toBe('reject')
  })

  it('keeps five ordered levels with progressively larger action and object pools', () => {
    for (const focus of GRAMMAR_FOCUSES) {
      const frames = swimFrames(focus)
      expect(frames).toHaveLength(5)
      let previous: string[][] = []
      for (const frame of frames) {
        expect(frame.sentences).toEqual(expect.arrayContaining(previous))
        expect(frame.sentences.every((sentence) => sentence.length === frame.slots.length)).toBe(true)
        expect(new Set(frame.sentences.map((row) => row.join(' '))).size).toBe(frame.sentences.length)
        previous = frame.sentences
      }
    }
    for (const focus of ['present-simple', 'present-continuous', 'past-simple-irregular', 'past-simple-regular'] as const) {
      const frames = swimFrames(focus)
      const byFirstSubject = frames.map((frame) => frame.sentences.filter(([subject]) => subject === 'She'))
      const verbIndex = focus === 'present-continuous' ? 2 : 1
      expect(byFirstSubject.map((rows) => new Set(rows.map((row) => row[verbIndex])).size)).toEqual([3, 5, 5, 7, 7])
      expect(byFirstSubject.map((rows) => new Set(rows.map((row) => row.at(-1))).size)).toEqual([5, 7, 8, 9, 10])
    }
  })

  it('offers continuations that lead to a new sentence for each player', () => {
    const { sentences } = swimFrames('past-simple-irregular')[0]
    const done = new Set(['She ate an apple', 'She ate some soup'])
    expect(swimChoices(sentences, ['She'], done, Infinity)).not.toContain('ate')
    expect(swimChoices(sentences, ['He', 'rode'], done, 2)).toEqual(['a bike'])
    expect(swimChoices(sentences, ['She', 'ate'], done, 2)).toEqual([])
    expect(swimChoices(sentences, ['He', 'ate'], done, 2)).toEqual(expect.arrayContaining(['an apple', 'some soup']))
    expect(swimChoices(sentences, ['She'], new Set(), 2)).toHaveLength(2)
  })
})

describe('word chomper round rules', () => {
  it('awards the highest sentence count and shares tied wins', () => {
    expect(swimRoundWinners([{ built: 4 }, { built: 6 }, { built: 3 }])).toEqual([1])
    expect(swimRoundWinners([{ built: 3 }, { built: 3 }, { built: 2 }])).toEqual([0, 1])
    expect(swimRoundWinners([{ built: 0 }, { built: 0 }])).toEqual([])
  })

  it('fills the pool with distinct bubbles, useful words and real distractors for each player count', () => {
    const gameSizes = [[2, 8], [3, 10], [4, 12]]
    for (const focus of GRAMMAR_FOCUSES) {
      for (const frame of swimFrames(focus)) {
        for (const [playerCount, bubbleCount] of gameSizes) {
          const players = Array.from({ length: playerCount }, (_, index) => {
            const seq = frame.sentences[index].slice(0, index % frame.slots.length)
            return { seq, choices: swimChoices(frame.sentences, seq, new Set(), Infinity, () => 0.3) }
          })
          const pool = swimBubblePool(frame.vocabularyBySlot, players, [], () => 0.5)
          expect(new Set(pool).size).toBe(bubbleCount)
          expect(pool.filter((word) => players.every((player) => !player.choices.includes(word))).length).toBeGreaterThanOrEqual(4)
          for (const player of players) expect(pool.some((word) => player.choices.includes(word))).toBe(true)
        }
      }
    }
  })

  it('offers mismatched objects alongside the correct ones', () => {
    const frame = swimFrames('past-simple-irregular')[0]
    const seq = ['He', 'rode']
    const player = { seq, choices: swimChoices(frame.sentences, seq, new Set(), Infinity) }
    const pool = swimBubblePool(frame.vocabularyBySlot, [player, player], [], () => 0.99)
    expect(pool).toContain('a bike')
    expect(pool).toContain('some soup')
    expect(player.choices).not.toContain('some soup')
  })

  it('assigns one key to each occupied edge', () => {
    expect(keysForPlayers(2)).toEqual({ bottom: 'Space', top: 'CapsLock' })
    expect(keysForPlayers(3)).toMatchObject({ bottom: 'Space', right: 'Digit6', top: 'CapsLock' })
    expect(keysForPlayers(4)).toMatchObject({ left: 'ShiftLeft' })
  })

  const apple = [
    ['She', 'eats', 'an apple'],
    ['They', 'eat', 'an apple'],
  ]

  it('accepts a sentence as it is built and when it is finished', () => {
    expect(swimMatch(apple, [])).toBe('prefix')
    expect(swimMatch(apple, ['She'])).toBe('prefix')
    expect(swimMatch(apple, ['She', 'eats'])).toBe('prefix')
    expect(swimMatch(apple, ['She', 'eats', 'an apple'])).toBe('complete')
    expect(swimMatch(apple, ['They', 'eat', 'an apple'])).toBe('complete')
  })

  it('rejects a verb that belongs to the other person', () => {
    expect(swimMatch(apple, ['She', 'eat'])).toBe('reject')
    expect(swimMatch(apple, ['They', 'eats'])).toBe('reject')
    expect(swimMatch(apple, ['She', 'eats', 'soccer'])).toBe('reject')
  })

  it('deals a short shuffled queue and keeps every item from the source', () => {
    const random = () => 0
    expect(shuffle([1, 2, 3, 4], random)).toEqual([2, 3, 4, 1])
    expect(takeRoundQueue(['a', 'b', 'c', 'd', 'e'], 3, random)).toEqual(['b', 'c', 'd'])
    expect(takeRoundQueue(['only'], 5, random)).toEqual(['only'])
    expect(shuffle([], random)).toEqual([])
  })
})
