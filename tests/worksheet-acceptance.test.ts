import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest, NextResponse } from 'next/server'
import type { WorksheetItem } from '@/lib/lesson/assess'
import {
  applyItemPatch,
  applyReplacement,
  canPrint,
  changeDraft,
  loadSheet,
  normalizeStoredItems,
  recordEdit,
  takeSave,
  toggleAcceptance,
  undoEdit,
  unresolvedCount,
  type UndoStack,
} from '@/lib/lesson/worksheet-editor'

vi.mock('@/lib/auth', () => ({
  requireAuth: vi.fn(),
  isUnauthorized: (result: unknown) => result instanceof NextResponse,
}))

vi.mock('@/lib/lesson/worksheet-store', () => ({
  readWorksheetSheet: vi.fn(),
  updateWorksheetSheet: vi.fn(),
}))

import { requireAuth } from '@/lib/auth'
import { updateWorksheetSheet } from '@/lib/lesson/worksheet-store'
import { PATCH } from '@/app/api/tools/worksheets/[id]/route'

const picture = 'https://images.example/cat.jpg'
const warning = 'A student-style check answered "sit".'

function row(patch: Partial<WorksheetItem> = {}): WorksheetItem {
  return {
    line: 'The cat ______ on the mat.',
    choices: [],
    activity: 'gap',
    answer: 'sat',
    example: true,
    imageUrl: picture,
    verification: 'review',
    warning,
    sectionId: 'gap-animals',
    ...patch,
  }
}

describe('teacher acceptance', () => {
  it('settles a line for printing and puts the solver mark back when acceptance is removed', () => {
    const original = row()
    const accepted = toggleAcceptance(original)
    expect(accepted.accepted).toBe(true)
    expect(accepted.verification).toBe('review')
    expect(accepted.warning).toBe(warning)
    expect(accepted.sectionId).toBe('gap-animals')
    expect(original.accepted).toBeUndefined()
    expect(original.choices).toEqual([])
    expect(unresolvedCount([accepted])).toBe(0)
    expect(canPrint([accepted], false)).toBe(true)

    const removed = toggleAcceptance(accepted)
    expect(removed.accepted).toBeUndefined()
    expect(removed.verification).toBe('review')
    expect(removed.warning).toBe(warning)
    expect(unresolvedCount([removed])).toBe(1)
    expect(canPrint([removed], false)).toBe(false)
  })

  it('keeps a warning that was stored without a mark, and ignores held lines', () => {
    const legacy = row({ verification: undefined })
    const accepted = toggleAcceptance(legacy)
    expect(accepted.verification).toBeUndefined()
    expect(accepted.warning).toBe(warning)
    expect(unresolvedCount([accepted])).toBe(0)

    const held = row({ held: true })
    const open = row({ verification: 'unchecked', warning: undefined, sectionId: 'other' })
    expect(unresolvedCount([held, accepted, open, row({ verification: 'checked', warning: undefined })])).toBe(1)
    expect(canPrint([held, accepted], false)).toBe(true)
    expect(canPrint([held, open], false)).toBe(false)
    expect(canPrint([open], true)).toBe(true)
    expect(toggleAcceptance(accepted).warning).toBe(warning)
  })
})

describe('acceptance survives only holding, moving, undo, and saving', () => {
  it('clears acceptance after a real edit or a replacement and keeps the section', () => {
    const accepted = row({ accepted: true })
    const reworded = applyItemPatch(accepted, { line: 'The dog ______ on the mat.', sectionId: 'choice-animals' })
    expect(reworded.accepted).toBeUndefined()
    expect(reworded.sectionId).toBe('choice-animals')
    expect(reworded.verification).toBe('unchecked')
    expect(reworded.warning).toBeUndefined()

    const keyed = applyItemPatch(accepted, { answer: 'sits' })
    expect(keyed.accepted).toBeUndefined()
    expect(keyed.sectionId).toBe('gap-animals')
    expect(keyed.answer).toBe('sits')

    const pictured = applyItemPatch(accepted, { imageUrl: 'https://images.example/dog.jpg' })
    expect(pictured.accepted).toBeUndefined()
    expect(pictured.imageUrl).toBe('https://images.example/dog.jpg')
    expect(applyItemPatch(accepted, { imageUrl: null }).accepted).toBeUndefined()
    expect(applyItemPatch(accepted, { imageUrl: picture }).accepted).toBe(true)
    expect(applyItemPatch(accepted, { choices: ['sat', 'sit'] }).accepted).toBeUndefined()
    expect(applyItemPatch(accepted, { bank: 'sat' }).sectionId).toBe('gap-animals')
    expect(applyItemPatch(accepted, { bank: 'sat' }).accepted).toBeUndefined()

    const checkedAgain = applyItemPatch(accepted, {
      line: 'The dog ______ on the mat.',
      verification: 'checked',
      warning: '',
    })
    expect(checkedAgain.accepted).toBeUndefined()
    expect(checkedAgain.verification).toBe('checked')
    expect(checkedAgain.sectionId).toBe('gap-animals')

    const replaced = applyReplacement(accepted, {
      line: 'The dog ______ on the mat.',
      choices: [],
      correctAnswer: 'sat',
      verification: 'review',
      warning: 'Fresh warning.',
    })
    expect(replaced.accepted).toBeUndefined()
    expect(replaced.sectionId).toBe('gap-animals')
    expect(replaced.held).toBeUndefined()
    expect(replaced.verification).toBe('review')
    expect(replaced.warning).toBe('Fresh warning.')
    expect(replaced.example).toBe(true)
    expect(replaced.imageUrl).toBe(picture)
  })

  it('keeps acceptance when the line is held, put back, or moved, including through undo', () => {
    const accepted = row({ accepted: true })
    const held = applyItemPatch(accepted, { held: true })
    expect(held).toMatchObject({
      accepted: true,
      held: true,
      sectionId: 'gap-animals',
      verification: 'review',
      warning,
    })
    const restored = applyItemPatch(held, { held: false, sectionId: '   ' })
    expect(restored.accepted).toBe(true)
    expect(restored.held).toBe(false)
    expect(restored.sectionId).toBeUndefined()
    expect(restored.verification).toBe('review')
    expect(restored.warning).toBe(warning)

    const moved = applyItemPatch(accepted, { sectionId: `${'s'.repeat(90)}` })
    expect(moved.accepted).toBe(true)
    expect(moved.sectionId).toHaveLength(80)
    expect(moved.verification).toBe('review')
    const hiddenKey = applyItemPatch(accepted, { example: false })
    expect(hiddenKey.accepted).toBeUndefined()
    expect(hiddenKey.verification).toBe(accepted.verification)

    const other = row({
      line: 'Where is the cat?',
      activity: 'question',
      sectionId: 'long-animals',
      verification: 'unchecked',
      warning: undefined,
    })
    let stack: UndoStack = { past: [], present: [accepted, other] }
    stack = recordEdit(stack, [other, accepted])
    expect(stack.present.map((item) => item.sectionId)).toEqual(['long-animals', 'gap-animals'])
    expect(stack.present[1]?.accepted).toBe(true)
    stack = recordEdit(stack, [applyItemPatch(other, { answer: 'on the mat' }), accepted])
    expect(stack.present[0]?.accepted).toBeUndefined()
    expect(stack.present[0]?.sectionId).toBe('long-animals')
    expect(stack.present[1]?.accepted).toBe(true)
    stack = undoEdit(stack)
    expect(stack.present[0]).toMatchObject({ sectionId: 'long-animals', verification: 'unchecked' })
    expect(stack.present[1]).toMatchObject({ accepted: true, sectionId: 'gap-animals', warning, verification: 'review' })

    const saved = normalizeStoredItems(JSON.stringify([held, replacedWarning(accepted)]))
    expect(saved[0]).toMatchObject({ accepted: true, held: true, sectionId: 'gap-animals', verification: 'review', warning })
    const reopened = toggleAcceptance(saved[0]!)
    expect(reopened.accepted).toBeUndefined()
    expect(reopened.warning).toBe(warning)
    expect(reopened.verification).toBe('review')
    expect(reopened.sectionId).toBe('gap-animals')
    expect(saved[1]?.accepted).toBeUndefined()
    expect(saved[1]?.sectionId).toBe('gap-animals')
  })

  it('drops a bad acceptance mark and keeps a readable line', () => {
    expect(normalizeStoredItems([
      { line: 'Ok.', choices: ['yes'], accepted: 'yes', sectionId: 4, verification: 'review', warning: 'Look.' },
      { accepted: true, sectionId: 'orphan' },
      null,
    ])).toEqual([
      { line: 'Ok.', choices: ['yes'], verification: 'review', warning: 'Look.' },
    ])

    const longId = 's'.repeat(90)
    expect(normalizeStoredItems([{ line: 'Ok.', choices: [], sectionId: longId, accepted: true }])[0]).toMatchObject({
      accepted: true,
      sectionId: 's'.repeat(80),
    })

    const accepted = row({ accepted: true })
    let clock = loadSheet([accepted], '2026-12-14T08:00:00.000Z')
    clock = changeDraft(clock, [applyItemPatch(accepted, { held: true })])
    expect(takeSave(clock).body?.items[0]).toMatchObject({
      accepted: true,
      held: true,
      sectionId: 'gap-animals',
      verification: 'review',
      warning,
    })
  })
})

function replacedWarning(item: WorksheetItem): WorksheetItem {
  return applyReplacement(item, { line: 'The dog ______ on the mat.', verification: 'unchecked' })
}

describe('worksheet acceptance saves', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(requireAuth).mockResolvedValue({ userId: 'teacher_1' } as never)
  })

  it('stores acceptance with the solver mark and the section', async () => {
    vi.mocked(updateWorksheetSheet).mockResolvedValue({
      ok: true,
      updatedAt: new Date('2026-12-14T08:00:03.000Z'),
    })
    const sectionId = 's'.repeat(80)
    const response = await PATCH(
      new NextRequest('http://localhost/api/tools/worksheets/sheet-1', {
        method: 'PATCH',
        body: JSON.stringify({
          updatedAt: '2026-12-14T08:00:00.000Z',
          items: [{
            line: 'The cat sat.',
            choices: [],
            answer: 'sat',
            verification: 'review',
            warning,
            accepted: true,
            sectionId,
            held: false,
          }],
        }),
      }),
      { params: Promise.resolve({ id: 'sheet-1' }) }
    )
    expect(response.status).toBe(200)
    const stored = vi.mocked(updateWorksheetSheet).mock.calls[0]?.[2]
    expect(stored?.[0]).toEqual({
      line: 'The cat sat.',
      choices: [],
      answer: 'sat',
      verification: 'review',
      warning,
      accepted: true,
      sectionId,
    })
    const reopened = toggleAcceptance(stored?.[0] as WorksheetItem)
    expect(reopened.accepted).toBeUndefined()
    expect(reopened).toMatchObject({
      verification: 'review',
      warning,
      sectionId,
    })
  })

  it('rejects a section id past 80 characters and a mark that is not true or false', async () => {
    const tooLong = await PATCH(
      new NextRequest('http://localhost/api/tools/worksheets/sheet-1', {
        method: 'PATCH',
        body: JSON.stringify({
          updatedAt: '2026-12-14T08:00:00.000Z',
          items: [{ line: 'The cat sat.', choices: [], sectionId: 's'.repeat(81), accepted: true }],
        }),
      }),
      { params: Promise.resolve({ id: 'sheet-1' }) }
    )
    expect(tooLong.status).toBe(400)
    expect(await tooLong.json()).toEqual({ error: 'Could not save these lines.' })

    const badMark = await PATCH(
      new NextRequest('http://localhost/api/tools/worksheets/sheet-1', {
        method: 'PATCH',
        body: JSON.stringify({
          updatedAt: '2026-12-14T08:00:00.000Z',
          items: [{ line: 'The cat sat.', choices: [], sectionId: 'gap', accepted: 'yes' }],
        }),
      }),
      { params: Promise.resolve({ id: 'sheet-1' }) }
    )
    expect(badMark.status).toBe(400)
    expect(updateWorksheetSheet).not.toHaveBeenCalled()
  })
})
