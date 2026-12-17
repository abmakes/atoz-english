import { describe, expect, it } from 'vitest'
import type { LessonAssessmentItem } from '@/lib/lesson/assess'
import { QuestionType } from '@/types/question_types'
import {
  expectedSectionShape,
  sectionBodyError,
  sectionBodySchema,
  sectionPromptDescription,
  sheetHasRoom,
  WORKSHEET_ITEM_LIMIT,
  writeWorksheetSection,
  type SectionDraft,
} from '@/lib/lesson/worksheet-section'

function assessed(over: Partial<LessonAssessmentItem> = {}): LessonAssessmentItem {
  return {
    questionId: 'row-1',
    sourceQuestion: 'An elephant is bigger than a mouse.',
    sourceAnswers: [],
    correctAnswer: 'bigger',
    type: QuestionType.MULTIPLE_CHOICE,
    imageUrl: null,
    compatible: true,
    converted: true,
    reason: 'Written.',
    line: 'An elephant is ______ than a mouse.',
    choices: [],
    activity: 'gap',
    exercise: 'B. Complete the sentences.',
    instruction: 'Choose a word from the box and write it on the line.',
    bank: 'big',
    verification: 'checked',
    languageWarnings: [],
    ...over,
  }
}

const base = {
  section: 'gap' as const,
  description: 'Size words for beginners',
  count: 2,
  level: 'A2' as const,
  title: 'Animals',
  grammar: ['comparatives'],
  source: 'An elephant is bigger than a mouse.',
  existingLines: ['A mouse is small.'],
  usedSectionIds: ['taken-section'],
  solve: true,
}

describe('worksheet section request', () => {
  it('accepts one to six items and a 300-character note', () => {
    expect(sectionBodySchema.parse({ section: 'gap', description: '  pets  ', count: 1 })).toEqual({
      section: 'gap',
      description: 'pets',
      count: 1,
    })
    expect(sectionBodySchema.safeParse({ section: 'long', description: 'a'.repeat(300), count: 6 }).success).toBe(true)
  })

  it('rejects a count outside 1 to 6 and a note past 300 characters', () => {
    const low = sectionBodySchema.safeParse({ section: 'gap', description: 'pets', count: 0 })
    const high = sectionBodySchema.safeParse({ section: 'gap', description: 'pets', count: 7 })
    const fraction = sectionBodySchema.safeParse({ section: 'gap', description: 'pets', count: 1.5 })
    const note = sectionBodySchema.safeParse({ section: 'essay', description: 'a'.repeat(301), count: 2 })
    expect(low.success).toBe(false)
    expect(high.success).toBe(false)
    expect(fraction.success).toBe(false)
    expect(note.success).toBe(false)
    if (!low.success) expect(sectionBodyError(low.error)).toBe('Add between 1 and 6 items.')
    if (!note.success) expect(sectionBodyError(note.error)).toBe('Choose a section type.')
    const longNote = sectionBodySchema.safeParse({ section: 'gap', description: 'a'.repeat(301), count: 1 })
    if (!longNote.success) expect(sectionBodyError(longNote.error)).toBe('Keep the section note to 300 characters.')
  })

  it('stops at 40 lines and keeps the teacher note ahead of lines already written', () => {
    expect(sheetHasRoom(34, 6)).toBe(true)
    expect(sheetHasRoom(35, 6)).toBe(false)
    expect(sheetHasRoom(WORKSHEET_ITEM_LIMIT, 1)).toBe(false)
    const description = sectionPromptDescription('Size words', ['A mouse is small.', '  '])
    expect(description.startsWith('Size words')).toBe(true)
    expect(description).toContain('A mouse is small.')
    expect(sectionPromptDescription('', [])).toBe('')
  })

  it('names the same exercise the one-row generator writes', () => {
    expect(expectedSectionShape('choice', 'A1')).toEqual({ activity: 'choice' })
    expect(expectedSectionShape('gap', 'A1')).toEqual({ activity: 'gap' })
    expect(expectedSectionShape('circle', 'A1')).toEqual({ activity: 'circle' })
    expect(expectedSectionShape('unjumble', 'A1')).toEqual({ activity: 'rewrite', task: 'jumbled' })
    expect(expectedSectionShape('write', 'B1')).toEqual({ activity: 'rewrite', task: 'cues' })
    expect(expectedSectionShape('rewrite', 'A1')).toEqual({ activity: 'rewrite', task: 'jumbled' })
    expect(expectedSectionShape('rewrite', 'A2')).toEqual({ activity: 'rewrite', task: 'cues' })
    expect(expectedSectionShape('rewrite', 'B1')).toEqual({ activity: 'rewrite', task: 'cues' })
    expect(expectedSectionShape('long', 'A1')).toEqual({ activity: 'question' })
  })
})

describe('writeWorksheetSection', () => {
  it('returns the requested rows with one section id, answer keys, and the solver mark', async () => {
    const drafts: SectionDraft[] = []
    const items = await writeWorksheetSection(base, async (draft) => {
      drafts.push(draft)
      return [assessed(), assessed({
        line: 'A whale is ______ than a fish.',
        verification: 'review',
        warning: 'A student-style check answered "big".',
      })]
    })
    expect(items).toHaveLength(2)
    expect(items[0].sectionId).toBe(items[1].sectionId)
    expect(items[0].sectionId).not.toBe('taken-section')
    expect(items[0]).toMatchObject({
      answer: 'bigger',
      verification: 'checked',
      activity: 'gap',
      bank: 'big',
      questionId: 'row-1',
    })
    expect(items[1]).toMatchObject({
      verification: 'review',
      warning: 'A student-style check answered "big".',
      answer: 'bigger',
    })
    expect(items[0].accepted).toBeUndefined()
    expect(items[0].example).toBeUndefined()
    expect(drafts[0].description.startsWith('Size words for beginners')).toBe(true)
    expect(drafts[0].description).toContain('A mouse is small.')
    expect(drafts[0].sourceText).toBe(base.source)
    expect(drafts[0].solve).toBe(true)
    expect(drafts).toHaveLength(1)
    expect(drafts[0].count).toBe(2)
  })

  it('keeps a picture choice unchecked because the text check cannot see it', async () => {
    const [item] = await writeWorksheetSection(
      { ...base, section: 'choice', count: 1, existingLines: [], usedSectionIds: [] },
      async () => [assessed({
        activity: 'choice',
        line: 'Which is bigger, an elephant or a mouse?',
        choices: ['An elephant', 'A mouse', 'A fish'],
        correctAnswer: 'An elephant',
        imageUrl: 'https://images.example/elephant.webp',
        verification: 'checked',
        bank: undefined,
      })]
    )
    expect(item.verification).toBe('unchecked')
    expect(item.imageUrl).toBe('https://images.example/elephant.webp')
    expect(item.answer).toBe('An elephant')
    expect(item.accepted).toBeUndefined()
  })

  it('rejects a short, repeated, or example row instead of returning part of the section', async () => {
    await expect(writeWorksheetSection(base, async () => [])).rejects.toThrow('The AI worksheet was not usable.')
    await expect(writeWorksheetSection(
      { ...base, count: 1, existingLines: ['An elephant is ______ than a mouse.'] },
      async () => [assessed()]
    )).rejects.toThrow('The AI worksheet was not usable.')
    await expect(writeWorksheetSection({ ...base, count: 1 }, async () => [assessed({ example: true })])).rejects.toThrow('The AI worksheet was not usable.')
    await expect(writeWorksheetSection({ ...base, count: 1 }, async () => [assessed({ activity: 'circle' })])).rejects.toThrow('The AI worksheet was not usable.')
    await expect(writeWorksheetSection({ ...base, count: 1 }, async () => [assessed({ verification: undefined })])).rejects.toThrow('The AI worksheet was not usable.')
    await expect(writeWorksheetSection(
      { ...base, count: 2 },
      async () => [assessed({ line: 'An elephant is ______ than a mouse.' })]
    )).rejects.toThrow('The AI worksheet was not usable.')
    await expect(writeWorksheetSection(base, async () => [assessed(), assessed()])).rejects.toThrow('The AI worksheet was not usable.')
    let calls = 0
    await expect(writeWorksheetSection(base, async () => {
      calls += 1
      throw new Error('The AI returned an invalid question format.')
    })).rejects.toThrow('The AI returned an invalid question format.')
    expect(calls).toBe(1)
  })
})
