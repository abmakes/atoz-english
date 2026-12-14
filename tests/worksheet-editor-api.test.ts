import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'

vi.mock('@/lib/auth', () => ({
  requireAuth: vi.fn(),
  isUnauthorized: (result: unknown) => result instanceof NextResponse,
}))

vi.mock('@/lib/billing/meter', () => ({
  withCredits: (_userId: string, _label: string, run: (keys: { gemini: string; router: string }) => Promise<Response>) =>
    run({ gemini: 'test-key', router: '' }),
}))

vi.mock('@/lib/ai/gemini-text', () => ({
  generateText: vi.fn(),
}))

vi.mock('@/lib/lesson/worksheet-store', () => ({
  saveWorksheetRun: vi.fn(),
  saveWorksheetSheet: vi.fn(),
  listWorksheetSheets: vi.fn(),
  readWorksheetSheet: vi.fn(),
  updateWorksheetSheet: vi.fn(),
}))

vi.mock('@/lib/lesson/assess', async () => {
  const actual = await vi.importActual<typeof import('@/lib/lesson/assess')>('@/lib/lesson/assess')
  return { ...actual, assessLessonQuestions: vi.fn() }
})

import { requireAuth } from '@/lib/auth'
import { generateText } from '@/lib/ai/gemini-text'
import { assessLessonQuestions } from '@/lib/lesson/assess'
import { saveWorksheetRun, saveWorksheetSheet, updateWorksheetSheet } from '@/lib/lesson/worksheet-store'
import { POST as assessPost } from '@/app/api/ai/assess-lesson/route'
import { POST as createSheet } from '@/app/api/tools/worksheets/route'
import { PATCH } from '@/app/api/tools/worksheets/[id]/route'
import { QuestionType } from '@/types/question_types'

const question = {
  id: 'q1',
  question: 'The cat ______ on the mat.',
  answers: ['sat', 'sit'],
  correctAnswer: 'sat',
  type: QuestionType.MULTIPLE_CHOICE,
  imageUrl: 'https://images.example/cat.jpg',
}

describe('worksheet editor routes', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.WORKSHEET_SOLVER
    vi.mocked(requireAuth).mockResolvedValue({ userId: 'teacher_1' } as never)
  })

  it('runs the solver on an item retry and keeps the source, grammar, and section', async () => {
    vi.mocked(assessLessonQuestions).mockResolvedValue([
      {
        questionId: 'q1',
        sourceQuestion: question.question,
        sourceAnswers: question.answers,
        correctAnswer: 'sat',
        type: QuestionType.MULTIPLE_CHOICE,
        imageUrl: question.imageUrl,
        compatible: true,
        converted: true,
        reason: 'Replaced.',
        line: 'The dog ______ on the mat.',
        choices: [],
        warning: 'A student-style check answered "sit".',
        verification: 'review',
        languageWarnings: [],
      },
    ])
    const response = await assessPost(
      new NextRequest('http://localhost/api/ai/assess-lesson', {
        method: 'POST',
        body: JSON.stringify({
          target: 'worksheet',
          scope: 'item',
          level: 'A2',
          title: 'Animals',
          grammar: ['past simple'],
          sourceText: 'The cat sat on the mat near the window.',
          sections: ['gap'],
          questions: [question],
        }),
      })
    )
    const body = await response.json()
    expect(response.status).toBe(200)
    expect(body.items[0]).toMatchObject({ verification: 'review', warning: 'A student-style check answered "sit".' })
    expect(assessLessonQuestions).toHaveBeenCalledWith(expect.objectContaining({
      scope: 'item',
      solve: true,
      grammar: ['past simple'],
      sourceText: 'The cat sat on the mat near the window.',
      sections: ['gap'],
    }))
    expect(generateText).not.toHaveBeenCalled()
  })

  it('leaves the solver off when it is disabled, including a sentence check', async () => {
    process.env.WORKSHEET_SOLVER = '0'
    vi.mocked(assessLessonQuestions).mockResolvedValue([])
    await assessPost(
      new NextRequest('http://localhost/api/ai/assess-lesson', {
        method: 'POST',
        body: JSON.stringify({ target: 'worksheet', scope: 'item', questions: [question] }),
      })
    )
    expect(assessLessonQuestions).toHaveBeenCalledWith(expect.objectContaining({ solve: false, scope: 'item' }))

    vi.mocked(assessLessonQuestions).mockClear()
    delete process.env.WORKSHEET_SOLVER
    await assessPost(
      new NextRequest('http://localhost/api/ai/assess-lesson', {
        method: 'POST',
        body: JSON.stringify({
          target: 'sentence-builder',
          questions: [{ ...question, question: 'What color is the sky?' }],
        }),
      })
    )
    expect(assessLessonQuestions).toHaveBeenCalledWith(expect.objectContaining({ solve: false, target: 'sentence-builder' }))
  })

  it('stores the check and the warning on a new sheet', async () => {
    vi.mocked(assessLessonQuestions).mockResolvedValue([
      {
        questionId: 'q1',
        sourceQuestion: 'She sat.',
        sourceAnswers: [],
        correctAnswer: 'sat',
        type: QuestionType.MULTIPLE_CHOICE,
        imageUrl: 'https://images.example/cat.jpg',
        compatible: true,
        converted: true,
        reason: 'Written.',
        line: 'She sat.',
        choices: [],
        example: true,
        warning: 'Needs a look.',
        verification: 'review',
        task: 'cues',
        languageWarnings: [],
      },
    ])
    vi.mocked(saveWorksheetSheet).mockResolvedValue('sheet-1')
    vi.mocked(saveWorksheetRun).mockResolvedValue(null)
    const response = await createSheet(
      new NextRequest('http://localhost/api/tools/worksheets', {
        method: 'POST',
        body: JSON.stringify({ title: 'Animals', level: 'A1', grammar: 'past simple', source: 'The cat sat.' }),
      })
    )
    expect(response.status).toBe(200)
    expect(saveWorksheetSheet).toHaveBeenCalledWith(expect.objectContaining({
      source: 'The cat sat.',
      grammar: 'past simple',
      items: [expect.objectContaining({
        verification: 'review',
        warning: 'Needs a look.',
        task: 'cues',
        example: true,
        imageUrl: 'https://images.example/cat.jpg',
        answer: 'sat',
      })],
    }))
  })

  it('refuses a stale save and returns the new timestamp after a clean one', async () => {
    vi.mocked(updateWorksheetSheet).mockResolvedValueOnce({
      ok: false,
      reason: 'stale',
      updatedAt: new Date('2026-12-14T08:00:02.000Z'),
    })
    const stale = await PATCH(
      new NextRequest('http://localhost/api/tools/worksheets/sheet-1', {
        method: 'PATCH',
        body: JSON.stringify({
          updatedAt: '2026-12-14T08:00:00.000Z',
          items: [{ line: 'The dog sat.', choices: [], answer: 'sat', verification: 'unchecked', example: true }],
        }),
      }),
      { params: Promise.resolve({ id: 'sheet-1' }) }
    )
    expect(stale.status).toBe(409)
    expect(updateWorksheetSheet).toHaveBeenCalledWith(
      'teacher_1',
      'sheet-1',
      [expect.objectContaining({ line: 'The dog sat.', verification: 'unchecked', example: true })],
      '2026-12-14T08:00:00.000Z'
    )

    vi.mocked(updateWorksheetSheet).mockResolvedValueOnce({
      ok: true,
      updatedAt: new Date('2026-12-14T08:00:03.000Z'),
    })
    const saved = await PATCH(
      new NextRequest('http://localhost/api/tools/worksheets/sheet-1', {
        method: 'PATCH',
        body: JSON.stringify({
          updatedAt: '2026-12-14T08:00:02.000Z',
          items: [{ line: 'The dog sat.', choices: [], verification: 'unchecked' }],
        }),
      }),
      { params: Promise.resolve({ id: 'sheet-1' }) }
    )
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({ ok: true, updatedAt: '2026-12-14T08:00:03.000Z' })
  })
})
