import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import type { WorksheetItem } from '@/lib/lesson/assess'
import {
  applyItemPatch,
  applyReplacement,
  normalizeStoredItems,
  recordEdit,
  undoEdit,
} from '@/lib/lesson/worksheet-editor'
import {
  WORKSHEET_ALIGNMENTS,
  WORKSHEET_BODY_SIZES,
  WORKSHEET_FONTS,
  WORKSHEET_HEADING_SIZES,
  WORKSHEET_LINE_SPACINGS,
  WORKSHEET_QUESTION_SPACINGS,
  worksheetSectionStyleSchema,
  type WorksheetSectionStyle,
} from '@/lib/lesson/worksheet-style'

vi.mock('@/lib/auth', () => ({
  requireAuth: vi.fn(),
  isUnauthorized: (result: unknown) => result instanceof NextResponse,
}))

vi.mock('@/lib/lesson/worksheet-store', () => ({
  readWorksheetSheet: vi.fn(),
  updateWorksheetSheet: vi.fn(),
}))

const { findQuiz, findLesson, upsertLesson } = vi.hoisted(() => ({
  findQuiz: vi.fn(),
  findLesson: vi.fn(),
  upsertLesson: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    quiz: { findUnique: findQuiz },
    lessonKit: { findUnique: findLesson, upsert: upsertLesson },
  },
}))

vi.mock('@/lib/lesson/lesson-kit-table', () => ({
  ensureLessonKitTable: vi.fn(),
}))

import { requireAuth } from '@/lib/auth'
import { updateWorksheetSheet } from '@/lib/lesson/worksheet-store'
import { PATCH } from '@/app/api/tools/worksheets/[id]/route'
import { GET, POST } from '@/app/api/quizzes/[id]/lesson/route'

const style: WorksheetSectionStyle = {
  headingFont: 'Grandstander',
  bodyFont: 'Inter',
  headingSize: 18,
  bodySize: 12,
  alignment: 'center',
  lineSpacing: 1.15,
  questionSpacing: 'compact',
}

function row(patch: Partial<WorksheetItem> = {}): WorksheetItem {
  return {
    line: 'The cat sat.',
    choices: [],
    accepted: true,
    sectionId: 'gap-animals',
    verification: 'review',
    warning: 'Look again.',
    ...patch,
  }
}

describe('section style schema', () => {
  it('accepts a partial style and every listed font, size, alignment, and spacing', () => {
    expect(worksheetSectionStyleSchema.parse({ alignment: 'left' })).toEqual({ alignment: 'left' })
    expect(worksheetSectionStyleSchema.parse({})).toEqual({})
    for (const headingFont of WORKSHEET_FONTS) {
      expect(worksheetSectionStyleSchema.parse({ headingFont, bodyFont: headingFont })).toMatchObject({
        headingFont,
        bodyFont: headingFont,
      })
    }
    for (const headingSize of WORKSHEET_HEADING_SIZES) {
      expect(worksheetSectionStyleSchema.parse({ headingSize }).headingSize).toBe(headingSize)
    }
    for (const bodySize of WORKSHEET_BODY_SIZES) {
      expect(worksheetSectionStyleSchema.parse({ bodySize }).bodySize).toBe(bodySize)
    }
    for (const alignment of WORKSHEET_ALIGNMENTS) {
      expect(worksheetSectionStyleSchema.parse({ alignment }).alignment).toBe(alignment)
    }
    for (const lineSpacing of WORKSHEET_LINE_SPACINGS) {
      expect(worksheetSectionStyleSchema.parse({ lineSpacing }).lineSpacing).toBe(lineSpacing)
    }
    for (const questionSpacing of WORKSHEET_QUESTION_SPACINGS) {
      expect(worksheetSectionStyleSchema.parse({ questionSpacing }).questionSpacing).toBe(questionSpacing)
    }
    expect(worksheetSectionStyleSchema.parse(style)).toEqual(style)
    expect(worksheetSectionStyleSchema.parse(style)).not.toHaveProperty('signature')
  })

  it('rejects an unknown font, a disallowed size or spacing, and a signature', () => {
    expect(worksheetSectionStyleSchema.safeParse({ headingFont: 'comic sans' }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ bodyFont: 'Comic Sans MS' }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ headingSize: 11 }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ headingSize: 16.5 }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ bodySize: 16 }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ bodySize: '12' }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ lineSpacing: 1.2 }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ lineSpacing: '1.15' }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ alignment: 'justify' }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ questionSpacing: 'tight' }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ ...style, signature: 'Ms Lee' }).success).toBe(false)
    expect(worksheetSectionStyleSchema.safeParse({ signature: '' }).success).toBe(false)
  })
})

describe('section style on stored rows', () => {
  it('keeps a valid style with acceptance and drops an invalid one', () => {
    const saved = normalizeStoredItems(JSON.stringify([
      { ...row(), sectionStyle: style },
      { line: 'Old row.', choices: ['yes'], accepted: true },
      {
        line: 'Bad style.',
        choices: [],
        accepted: true,
        sectionId: 'gap-animals',
        verification: 'review',
        warning: 'Look again.',
        sectionStyle: { headingFont: 'Papyrus', signature: 'Ms Lee', lineSpacing: 1.2 },
      },
      { line: 'Null style.', choices: [], accepted: true, sectionStyle: null },
    ]))

    expect(saved[0]).toMatchObject({
      line: 'The cat sat.',
      accepted: true,
      sectionId: 'gap-animals',
      verification: 'review',
      warning: 'Look again.',
      sectionStyle: style,
    })
    expect(saved[1]).toEqual({ line: 'Old row.', choices: ['yes'], accepted: true })
    expect(saved[2]).toMatchObject({
      line: 'Bad style.',
      accepted: true,
      sectionId: 'gap-animals',
      verification: 'review',
      warning: 'Look again.',
    })
    expect(saved[2]?.sectionStyle).toBeUndefined()
    expect(saved[3]).toEqual({ line: 'Null style.', choices: [], accepted: true })
  })

  it('applies a style without clearing acceptance, and a replacement keeps the style', () => {
    const accepted = row()
    const styled = applyItemPatch(accepted, { sectionStyle: style })
    expect(styled).toMatchObject({
      accepted: true,
      verification: 'review',
      warning: 'Look again.',
      sectionId: 'gap-animals',
      sectionStyle: style,
    })

    const reworded = applyItemPatch(styled, { line: 'The dog sat.' })
    expect(reworded.accepted).toBeUndefined()
    expect(reworded.verification).toBe('unchecked')
    expect(reworded.sectionStyle).toEqual(style)

    const ignored = applyItemPatch(styled, {
      sectionStyle: { headingFont: 'Papyrus', signature: 'Ms Lee' } as WorksheetSectionStyle,
    })
    expect(ignored.sectionStyle).toEqual(style)
    expect(ignored.accepted).toBe(true)

    const replaced = applyReplacement(styled, { line: 'The dog sat.', verification: 'unchecked' })
    expect(replaced.sectionStyle).toEqual(style)
    expect(replaced.sectionId).toBe('gap-animals')
    expect(replaced.accepted).toBeUndefined()

    let stack = recordEdit({ past: [], present: [accepted] }, [styled])
    stack = recordEdit(stack, [reworded])
    stack = undoEdit(stack)
    expect(stack.present[0]).toMatchObject({ line: 'The cat sat.', accepted: true, sectionStyle: style })
  })
})

describe('section style saves', () => {
  const storedItems = { current: [] as unknown }

  beforeEach(() => {
    vi.clearAllMocks()
    storedItems.current = []
    vi.mocked(requireAuth).mockResolvedValue({ userId: 'teacher_1' } as never)
    findQuiz.mockResolvedValue({
      id: 'quiz-1',
      title: 'Animals',
      description: null,
      imageUrl: null,
      tags: [],
      authorId: 'teacher_1',
      questions: [],
    })
    upsertLesson.mockImplementation(async (args: {
      update?: { worksheetItems?: unknown }
      create?: { worksheetItems?: unknown }
    }) => {
      if (args.update && 'worksheetItems' in args.update) storedItems.current = args.update.worksheetItems
      return {
        id: 'lesson-1',
        title: 'Animals',
        worksheetItems: storedItems.current,
        sentences: [],
        thoughtChallenge: null,
      }
    })
    findLesson.mockImplementation(async () => ({
      id: 'lesson-1',
      title: 'Animals',
      worksheetItems: storedItems.current,
      sentences: [],
      thoughtChallenge: null,
    }))
  })

  it('stores a section style on a worksheet save and rejects an invalid one', async () => {
    vi.mocked(updateWorksheetSheet).mockResolvedValue({
      ok: true,
      updatedAt: new Date('2026-12-16T08:00:03.000Z'),
    })
    const saved = await PATCH(
      new NextRequest('http://localhost/api/tools/worksheets/sheet-1', {
        method: 'PATCH',
        body: JSON.stringify({
          updatedAt: '2026-12-16T08:00:00.000Z',
          items: [{ line: 'The cat sat.', choices: [], accepted: true, sectionId: 'gap-animals', sectionStyle: style }],
        }),
      }),
      { params: Promise.resolve({ id: 'sheet-1' }) }
    )
    expect(saved.status).toBe(200)
    expect(vi.mocked(updateWorksheetSheet).mock.calls[0]?.[2]?.[0]).toMatchObject({
      line: 'The cat sat.',
      accepted: true,
      sectionId: 'gap-animals',
      sectionStyle: style,
    })

    const rejected = await PATCH(
      new NextRequest('http://localhost/api/tools/worksheets/sheet-1', {
        method: 'PATCH',
        body: JSON.stringify({
          updatedAt: '2026-12-16T08:00:00.000Z',
          items: [{
            line: 'The cat sat.',
            choices: [],
            accepted: true,
            sectionStyle: { ...style, signature: 'Ms Lee', lineSpacing: 1.2 },
          }],
        }),
      }),
      { params: Promise.resolve({ id: 'sheet-1' }) }
    )
    expect(rejected.status).toBe(400)
    expect(await rejected.json()).toEqual({ error: 'Could not save these lines.' })
    expect(updateWorksheetSheet).toHaveBeenCalledTimes(1)
  })

  it('saves and reads a quiz lesson style, and drops a bad stored style', async () => {
    const quiz = { params: Promise.resolve({ id: 'quiz-1' }) }
    const saved = await POST(
      new NextRequest('http://localhost/api/quizzes/quiz-1/lesson', {
        method: 'POST',
        body: JSON.stringify({
          target: 'worksheet',
          items: [{ line: 'The cat sat.', choices: [], accepted: true, sectionId: 'gap-animals', sectionStyle: style }],
        }),
      }),
      quiz
    )
    expect(saved.status).toBe(200)
    const savedBody = await saved.json()
    expect(savedBody.data.lesson.worksheetItems[0]).toMatchObject({
      line: 'The cat sat.',
      accepted: true,
      sectionId: 'gap-animals',
      sectionStyle: style,
    })
    expect(upsertLesson).toHaveBeenCalledWith(expect.objectContaining({
      update: {
        worksheetItems: [expect.objectContaining({ sectionStyle: style, accepted: true })],
      },
    }))

    storedItems.current = [
      {
        line: 'The cat sat.',
        choices: [],
        accepted: true,
        sectionId: 'gap-animals',
        sectionStyle: { headingFont: 'Inter', signature: 'Ms Lee' },
      },
      { line: 'Old row.', choices: [], accepted: true },
    ]
    const read = await GET(new NextRequest('http://localhost/api/quizzes/quiz-1/lesson'), quiz)
    expect(read.status).toBe(200)
    const readBody = await read.json()
    expect(readBody.data.lesson.worksheetItems).toHaveLength(2)
    expect(readBody.data.lesson.worksheetItems[0]).toMatchObject({
      line: 'The cat sat.',
      accepted: true,
      sectionId: 'gap-animals',
    })
    expect(readBody.data.lesson.worksheetItems[0].sectionStyle).toBeUndefined()
    expect(readBody.data.lesson.worksheetItems[1]).toMatchObject({ line: 'Old row.', accepted: true })
    expect(readBody.data.lesson.worksheetItems[1].sectionStyle).toBeUndefined()

    upsertLesson.mockClear()
    const rejected = await POST(
      new NextRequest('http://localhost/api/quizzes/quiz-1/lesson', {
        method: 'POST',
        body: JSON.stringify({
          target: 'worksheet',
          items: [{ line: 'The cat sat.', choices: [], sectionStyle: { alignment: 'justify', signature: 'Ms Lee' } }],
        }),
      }),
      quiz
    )
    expect(rejected.status).toBe(400)
    expect(upsertLesson).not.toHaveBeenCalled()
  })
})
