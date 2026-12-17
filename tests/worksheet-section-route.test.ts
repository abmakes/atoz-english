import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import type { LessonAssessmentItem } from '@/lib/lesson/assess'
import type { WorksheetSheetRow } from '@/lib/lesson/worksheet-store'
import { grammarTags } from '@/lib/lesson/worksheet-editor'
import { QuestionType } from '@/types/question_types'

vi.mock('@/lib/auth', () => ({
  requireAuth: vi.fn(),
  isUnauthorized: (result: unknown) => result instanceof NextResponse,
}))

vi.mock('@/lib/billing/meter', () => ({
  withCredits: vi.fn(),
}))

vi.mock('@/lib/ai/gemini-text', () => ({
  generateText: vi.fn(),
}))

vi.mock('@/lib/lesson/worksheet-store', () => ({
  readWorksheetSheet: vi.fn(),
  saveWorksheetSheet: vi.fn(),
  updateWorksheetSheet: vi.fn(),
  saveWorksheetRun: vi.fn(),
}))

vi.mock('@/lib/lesson/assess', async () => {
  const actual = await vi.importActual<typeof import('@/lib/lesson/assess')>('@/lib/lesson/assess')
  return { ...actual, assessLessonQuestions: vi.fn() }
})

import { requireAuth } from '@/lib/auth'
import { withCredits } from '@/lib/billing/meter'
import { generateText } from '@/lib/ai/gemini-text'
import { assessLessonQuestions } from '@/lib/lesson/assess'
import { readWorksheetSheet, saveWorksheetRun, saveWorksheetSheet, updateWorksheetSheet } from '@/lib/lesson/worksheet-store'
import { POST } from '@/app/api/tools/worksheets/[id]/sections/route'

function sheet(over: Partial<WorksheetSheetRow> = {}): WorksheetSheetRow {
  return {
    id: 'sheet-1',
    title: 'Animals',
    level: 'A2',
    grammar: 'comparatives, past simple',
    source: 'An elephant is bigger than a mouse.',
    items: [{ line: 'A mouse is small.', choices: [], sectionId: 'already' }],
    createdAt: new Date('2026-12-15T00:00:00.000Z'),
    updatedAt: new Date('2026-12-15T00:00:00.000Z'),
    ...over,
  }
}

function gap(line: string, over: Partial<LessonAssessmentItem> = {}): LessonAssessmentItem {
  return {
    questionId: 'row-1',
    sourceQuestion: line,
    sourceAnswers: [],
    correctAnswer: 'bigger',
    type: QuestionType.MULTIPLE_CHOICE,
    imageUrl: null,
    compatible: true,
    converted: true,
    reason: 'Written.',
    line,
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

function post(body: unknown, id = 'sheet-1') {
  return POST(
    new NextRequest(`http://localhost/api/tools/worksheets/${id}/sections`, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    }),
    { params: Promise.resolve({ id }) }
  )
}

describe('POST /api/tools/worksheets/[id]/sections', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.WORKSHEET_SOLVER
    vi.mocked(requireAuth).mockResolvedValue({ userId: 'teacher_1' } as never)
    vi.mocked(withCredits).mockImplementation(async (_userId, _operation, run) => run({ gemini: 'test-key', router: '' }))
    vi.mocked(readWorksheetSheet).mockResolvedValue(null)
  })

  it('writes the requested section for the owner without saving or accepting it', async () => {
    vi.mocked(readWorksheetSheet).mockResolvedValue(sheet())
    vi.mocked(assessLessonQuestions).mockImplementation(async () => {
      return [gap('An elephant is ______ than a mouse.'), gap('A whale is ______ than a fish.', {
        verification: 'review',
        warning: 'A student-style check answered "big".',
      })]
    })
    const response = await post({ section: 'gap', description: '  Size words for beginners  ', count: 2 })
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(response.ok).toBe(true)
    expect(body.items).toHaveLength(2)
    expect(body.items[0].sectionId).toBe(body.items[1].sectionId)
    expect(body.items[0].sectionId).not.toBe('already')
    expect(body.items[0]).toMatchObject({ answer: 'bigger', verification: 'checked', activity: 'gap', bank: 'big' })
    expect(body.items[1]).toMatchObject({
      verification: 'review',
      warning: 'A student-style check answered "big".',
      answer: 'bigger',
    })
    expect(body.items[0].accepted).toBeUndefined()
    expect(body.items[0].example).toBeUndefined()
    expect(readWorksheetSheet).toHaveBeenCalledWith('teacher_1', 'sheet-1')
    expect(withCredits).toHaveBeenCalledWith('teacher_1', 'Worksheet', expect.any(Function))
    expect(assessLessonQuestions).toHaveBeenCalledTimes(1)
    expect(assessLessonQuestions).toHaveBeenNthCalledWith(1, expect.objectContaining({
      target: 'worksheet',
      sectionCount: 2,
      sections: ['gap'],
      level: 'A2',
      title: 'Animals',
      grammar: grammarTags('comparatives, past simple'),
      sourceText: 'An elephant is bigger than a mouse.',
      solve: true,
      questions: [],
    }))
    const first = vi.mocked(assessLessonQuestions).mock.calls[0][0]
    expect(first.description?.startsWith('Size words for beginners')).toBe(true)
    expect(first.description).toContain('A mouse is small.')
    await first.generate?.('prompt text')
    expect(generateText).toHaveBeenCalledWith('test-key', 'prompt text')
    expect(saveWorksheetSheet).not.toHaveBeenCalled()
    expect(updateWorksheetSheet).not.toHaveBeenCalled()
    expect(saveWorksheetRun).not.toHaveBeenCalled()
  })

  it('writes and checks a complete section through the generator in one credit', async () => {
    const real = await vi.importActual<typeof import('@/lib/lesson/assess')>('@/lib/lesson/assess')
    vi.mocked(assessLessonQuestions).mockImplementationOnce(real.assessLessonQuestions)
    vi.mocked(readWorksheetSheet).mockResolvedValue(sheet())
    vi.mocked(generateText)
      .mockResolvedValueOnce(JSON.stringify({ gaps: [
        { sentence: 'An elephant is ______ than a mouse.', answer: 'bigger', base: 'big' },
        { sentence: 'A snail is ______ than a rabbit.', answer: 'slower', base: 'slow' },
        { sentence: 'A giraffe is ______ than a dog.', answer: 'taller', base: 'tall' },
      ] }))
      .mockResolvedValueOnce(JSON.stringify({ answers: { '1': 'bigger', '2': 'slower', '3': 'taller' } }))
    const response = await post({ section: 'gap', count: 3, description: 'Compare animals' })
    const { items } = await response.json()
    expect(response.status).toBe(200)
    expect(items).toHaveLength(3)
    expect(items).toEqual(['bigger', 'slower', 'taller'].map(answer => expect.objectContaining({
      answer, verification: 'checked', sectionId: items[0].sectionId,
    })))
    expect(generateText).toHaveBeenCalledTimes(2)
    expect(withCredits).toHaveBeenCalledTimes(1)
  })

  it('leaves the solver off when it is disabled and still uses the sheet level', async () => {
    process.env.WORKSHEET_SOLVER = '0'
    vi.mocked(readWorksheetSheet).mockResolvedValue(sheet({ level: 'not-a-level' }))
    vi.mocked(assessLessonQuestions).mockResolvedValue([gap('An elephant is ______ than a mouse.')])
    const response = await post({ section: 'gap', description: 'Size words', count: 1 })
    expect(response.status).toBe(200)
    expect(assessLessonQuestions).toHaveBeenCalledWith(expect.objectContaining({ solve: false, level: 'A1' }))
  })

  it('refuses another teacher, a full sheet, and a bad request before billing', async () => {
    const missing = await post({ section: 'gap', description: 'Size words', count: 1 })
    expect(missing.status).toBe(404)
    expect(withCredits).not.toHaveBeenCalled()
    expect(readWorksheetSheet).toHaveBeenCalledTimes(1)

    vi.mocked(requireAuth).mockResolvedValueOnce(NextResponse.json({ error: 'Sign in required.' }, { status: 401 }))
    const signedOut = await post({ section: 'gap', description: 'Size words', count: 1 })
    expect(signedOut.status).toBe(401)
    expect(readWorksheetSheet).toHaveBeenCalledTimes(1)

    vi.mocked(readWorksheetSheet).mockResolvedValue(sheet({
      items: Array.from({ length: 39 }, (_, index) => ({ line: `Line ${index}.`, choices: [] })),
    }))
    const full = await post({ section: 'gap', description: 'Size words', count: 2 })
    expect(full.status).toBe(400)
    expect(await full.json()).toEqual({ error: 'A worksheet can hold 40 lines.' })
    expect(withCredits).not.toHaveBeenCalled()

    const reads = vi.mocked(readWorksheetSheet).mock.calls.length
    const invalid = await post({ section: 'gap', description: 'a'.repeat(301), count: 1 })
    expect(invalid.status).toBe(400)
    expect(readWorksheetSheet).toHaveBeenCalledTimes(reads)

    const broken = await post('{')
    expect(broken.status).toBe(400)
    expect(assessLessonQuestions).not.toHaveBeenCalled()
  })

  it('hides provider details and does not bill a short or unusable section', async () => {
    vi.mocked(readWorksheetSheet).mockResolvedValue(sheet())
    let escaped = false
    vi.mocked(withCredits).mockImplementation(async (_userId, operation, run) => {
      expect(operation).toBe('Worksheet')
      try {
        return await run({ gemini: 'test-key', router: '' })
      } catch (error) {
        escaped = true
        throw error
      }
    })
    vi.mocked(assessLessonQuestions)
      .mockRejectedValueOnce(new Error('The AI worksheet was not usable: Only 0 of 1 gap sentences were usable.'))
    const short = await post({ section: 'gap', description: 'Size words', count: 2 })
    expect(short.status).toBe(502)
    expect(short.ok).toBe(false)
    expect(escaped).toBe(true)
    expect(await short.json()).toEqual({
      error: 'The AI could not write a complete section. Try a different description.',
    })
    expect(saveWorksheetSheet).not.toHaveBeenCalled()

    escaped = false
    vi.mocked(assessLessonQuestions).mockResolvedValue([gap('Which is bigger?', { activity: 'choice' })])
    const wrongType = await post({ section: 'gap', description: 'Size words', count: 1 })
    expect(wrongType.status).toBe(502)
    expect(escaped).toBe(true)

    escaped = false
    vi.mocked(assessLessonQuestions).mockRejectedValue(new Error('Gemini request failed. Check your provider settings and try again.'))
    const provider = await post({ section: 'gap', description: 'Size words', count: 1 })
    expect(provider.status).toBe(500)
    expect(provider.ok).toBe(false)
    expect(escaped).toBe(true)
    expect(await provider.json()).toEqual({ error: 'Could not write this section. Please try again.' })
  })

  it('passes a billing refusal through without writing', async () => {
    vi.mocked(readWorksheetSheet).mockResolvedValue(sheet())
    vi.mocked(withCredits).mockResolvedValueOnce(NextResponse.json({ error: 'This needs 1 credits.' }, { status: 402 }))
    const response = await post({ section: 'unjumble', description: 'Pets', count: 1 })
    expect(response.status).toBe(402)
    expect(assessLessonQuestions).not.toHaveBeenCalled()
    expect(saveWorksheetSheet).not.toHaveBeenCalled()
  })
})
