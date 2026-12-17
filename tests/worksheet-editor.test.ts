import { describe, expect, it } from 'vitest'
import { assessPracticeDraft, commitLessonSelection, type WorksheetItem } from '@/lib/lesson/assess'
import type { PracticeDraft } from '@/lib/lesson/worksheet-practice'
import {
  WORKSHEET_EDITOR_CHROME,
  acceptSave,
  applyItemPatch,
  applyReplacement,
  canPrint,
  changeDraft,
  itemRetryBody,
  loadSheet,
  normalizeStoredItems,
  recordEdit,
  rejectFailed,
  rejectStale,
  replacementSections,
  rowEditorState,
  takeSave,
  undoEdit,
  type UndoStack,
} from '@/lib/lesson/worksheet-editor'

const picture = 'https://images.example/cat.jpg'

function row(patch: Partial<WorksheetItem> = {}): WorksheetItem {
  return {
    line: 'The cat ______ on the mat.',
    choices: [],
    activity: 'gap',
    answer: 'sat',
    example: true,
    imageUrl: picture,
    verification: 'checked',
    warning: 'A student-style check answered "sit".',
    ...patch,
  }
}

describe('worksheet check marks', () => {
  it('keeps an explicit check, and turns a warning into review when the draft has no mark', () => {
    const warned = {
      activity: 'gap',
      line: 'The cat ______ on the mat.',
      choices: [],
      correctAnswer: 'sat',
      reason: 'gap',
      sourceQuestion: 'The cat sat on the mat.',
      example: true,
      imageUrl: picture,
      warning: 'A student-style check answered "sit" instead of "sat".',
      verification: 'open',
    } as PracticeDraft
    const open = assessPracticeDraft(warned, 'A1')
    expect(open.verification).toBe('open')
    expect(open.warning).toContain('sit')
    expect(open.example).toBe(true)
    expect(open.imageUrl).toBe(picture)

    const implied = assessPracticeDraft({ ...warned, verification: undefined } as PracticeDraft, 'A2')
    expect(implied.verification).toBe('review')
  })

  it('copies the check onto a saved sheet, including a standalone grammar row', () => {
    const saved = commitLessonSelection('worksheet', [
      {
        status: 'approved',
        line: 'she sat down',
        choices: [],
        correctAnswer: 'sat',
        warning: 'Needs a look.',
        verification: 'review',
        task: 'cues',
        example: true,
        imageUrl: picture,
      },
    ])
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.worksheetItems[0]).toMatchObject({
      line: 'She sat down.',
      answer: 'sat',
      warning: 'Needs a look.',
      verification: 'review',
      task: 'cues',
      example: true,
      imageUrl: picture,
    })
  })

  it('drops an unknown mark and still reads an older sheet', () => {
    expect(
      normalizeStoredItems([
        { line: 'The cat sat.', choices: ['sat'], answer: 'sat', imageUrl: picture, example: true },
        { line: 'Broken', verification: 'maybe', warning: 'Look again.' },
      ])
    ).toEqual([
      { line: 'The cat sat.', choices: ['sat'], answer: 'sat', imageUrl: picture, example: true },
      { line: 'Broken', choices: [], warning: 'Look again.' },
    ])
  })
})

describe('worksheet edits', () => {
  it('marks a changed line unchecked and keeps the example and picture', () => {
    const next = applyItemPatch(row(), { line: 'The dog ______ on the mat.' })
    expect(next.verification).toBe('unchecked')
    expect(next.warning).toBeUndefined()
    expect(next.example).toBe(true)
    expect(next.imageUrl).toBe(picture)
    expect(next.answer).toBe('sat')
  })

  it('lets the teacher change the key, and leaves a held row checked', () => {
    expect(applyItemPatch(row(), { answer: 'sits' }).verification).toBe('unchecked')
    expect(applyItemPatch(row(), { answer: 'sits' }).answer).toBe('sits')
    expect(applyItemPatch(row(), { held: true }).verification).toBe('checked')
    expect(applyItemPatch(row(), { held: true }).example).toBe(true)
  })

  it('adds, replaces, and removes a picture, and marks the row unchecked', () => {
    const added = applyItemPatch(row({ imageUrl: undefined, verification: 'checked' }), { imageUrl: picture })
    expect(added.imageUrl).toBe(picture)
    expect(added.verification).toBe('unchecked')
    const replaced = applyItemPatch(added, { imageUrl: 'https://images.example/dog.jpg' })
    expect(replaced.imageUrl).toBe('https://images.example/dog.jpg')
    const removed = applyItemPatch(replaced, { imageUrl: null })
    expect(removed.imageUrl).toBeUndefined()
    expect(removed.verification).toBe('unchecked')
    expect(applyItemPatch(row(), { imageUrl: picture }).verification).toBe('checked')
  })

  it('keeps a fresh check when a replacement says the row was checked again', () => {
    const next = applyItemPatch(row(), { line: 'The dog ______ on the mat.', verification: 'checked', warning: '' })
    expect(next.verification).toBe('checked')
    expect(next.warning).toBeUndefined()
  })
})

describe('worksheet item retries', () => {
  const sections = [
    { item: row({ activity: 'choice', line: 'What is this?', choices: ['A cat', 'A dog'] }), section: 'choice' },
    { item: row({ activity: 'gap' }), section: 'gap' },
    { item: row({ activity: 'circle', line: 'The cat (sit / sat) down.' }), section: 'circle' },
    { item: row({ activity: 'rewrite', task: 'jumbled', line: 'mat / the / on / sat / The / .' }), section: 'unjumble' },
    { item: row({ activity: 'rewrite', task: 'cues', line: 'cat / sat / mat' }), section: 'write' },
    { item: row({ activity: 'question', line: 'Where is the cat?' }), section: 'long' },
    { item: row({ activity: 'practice', exercise: 'Write the sentences.', line: 'The cat sat.' }), section: 'rewrite' },
  ] as const

  it('sends the sheet source and grammar with every explicit section', () => {
    const seen = sections.map((entry) => {
      expect(replacementSections(entry.item)).toEqual([entry.section])
      const body = itemRetryBody({
        item: entry.item,
        level: 'A2',
        title: 'Animals',
        grammar: 'past simple, comparatives',
        source: 'The cat sat on the mat near the window.',
      })
      expect(body.scope).toBe('item')
      expect(body.target).toBe('worksheet')
      expect(body.grammar).toEqual(['past simple', 'comparatives'])
      expect(body.sourceText).toContain('near the window')
      expect(body.description).toContain('past simple')
      expect(body.questions[0]?.imageUrl).toBe(picture)
      expect(body.sections).toEqual([entry.section])
      return entry.section
    })
    expect(seen).toEqual(['choice', 'gap', 'circle', 'unjumble', 'write', 'long', 'rewrite'])
  })

  it('keeps the example and old picture but requires visual review after replacement', () => {
    const next = applyReplacement(row(), {
      line: 'The dog ______ on the mat.',
      choices: [],
      correctAnswer: 'sat',
      verification: 'checked',
    })
    expect(next.example).toBe(true)
    expect(next.imageUrl).toBe(picture)
    expect(next.verification).toBe('unchecked')
    expect(next.warning).toBeUndefined()
    expect(next.line).toBe('The dog ______ on the mat.')
  })

  it('preserves the section title and never invents a passing verification', () => {
    const original = row({ exercise: 'C. Fill the gaps.', imageUrl: undefined, bank: 'sat' })
    expect(applyReplacement(original, { line: 'The cat ______.', correctAnswer: 'sits', exercise: 'A. Fill the gaps.' }))
      .toMatchObject({ exercise: original.exercise, verification: 'unchecked', bank: 'sits' })
    expect(applyItemPatch(original, { answer: 'sits' }).bank).toBe('sits')
  })
})

describe('worksheet undo and saving', () => {
  it('undoes a key edit back to the checked row', () => {
    let stack: UndoStack = { past: [], present: [row()] }
    stack = recordEdit(stack, [applyItemPatch(row(), { answer: 'sits' })])
    expect(stack.present[0]?.verification).toBe('unchecked')
    stack = undoEdit(stack)
    expect(stack.present[0]).toMatchObject({ answer: 'sat', verification: 'checked', example: true, imageUrl: picture })
    expect(undoEdit(stack)).toBe(stack)
  })

  it('does not let a late save overwrite a newer draft', () => {
    let clock = loadSheet([row()], '2026-12-14T08:00:00.000Z')
    clock = changeDraft(clock, [applyItemPatch(row(), { answer: 'sits' })])
    const first = takeSave(clock)
    expect(first.body?.updatedAt).toBe('2026-12-14T08:00:00.000Z')
    clock = changeDraft(first.clock, [applyItemPatch(row(), { answer: 'sits down' })])
    clock = acceptSave(clock, first.body?.items ?? [], '2026-12-14T08:00:01.000Z')
    expect(clock.draft[0]?.answer).toBe('sits down')
    expect(clock.version).toBe('2026-12-14T08:00:01.000Z')
    const second = takeSave(clock)
    expect(second.body?.updatedAt).toBe('2026-12-14T08:00:01.000Z')
    expect(second.body?.items[0]?.answer).toBe('sits down')
  })

  it('keeps the draft when the sheet changed somewhere else, and retries after a failed save', () => {
    const edited = applyItemPatch(row(), { line: 'The dog ______ on the mat.' })
    let clock = changeDraft(loadSheet([row()], '2026-12-14T08:00:00.000Z'), [edited])
    const sent = takeSave(clock)
    clock = rejectStale(sent.clock)
    expect(clock.draft[0]?.line).toBe('The dog ______ on the mat.')
    expect(clock.conflict).toBe(true)
    expect(takeSave(clock).body).toBeNull()

    let failed = changeDraft(loadSheet([row()], '2026-12-14T08:00:00.000Z'), [edited])
    failed = rejectFailed(takeSave(failed).clock)
    expect(failed.draft).toEqual(clock.draft)
    expect(takeSave(failed).body?.items[0]?.line).toBe('The dog ______ on the mat.')
  })
})

describe('worksheet print', () => {
  it('hides editor chrome and still prints a real picture', () => {
    expect(WORKSHEET_EDITOR_CHROME).toBe('no-print')
    const state = rowEditorState(row({ verification: 'review' }), true)
    expect(state.printImage).toBe(picture)
    expect(state.picker).toEqual({ query: 'sat', imageUrl: picture, disabled: true })
    expect(state.statusLabel).toBe('Needs a teacher check')
    expect(rowEditorState(row({ imageUrl: '/images/placeholder.webp' })).printImage).toBeUndefined()
  })

  it('asks for a review before printing unresolved lines, and still prints an older sheet', () => {
    expect(canPrint([row({ verification: 'review' })], false)).toBe(false)
    expect(canPrint([row({ verification: 'unchecked' })], false)).toBe(false)
    expect(canPrint([row({ verification: 'review' })], true)).toBe(true)
    expect(canPrint([row({ verification: 'checked' })], false)).toBe(true)
    expect(canPrint([row({ verification: 'open', warning: undefined })], false)).toBe(true)
    expect(canPrint([row({ verification: undefined, warning: undefined })], false)).toBe(true)
  })
})
