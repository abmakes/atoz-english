import { describe, expect, it } from 'vitest'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { EXERCISE_TITLE, exerciseInstruction } from '@/lib/lesson/worksheet-practice'
import { recordEdit, undoEdit } from '@/lib/lesson/worksheet-editor'
import {
  SECTION_ID_MAX,
  applyWorksheetOrder,
  assignSectionIds,
  createSectionId,
  groupExercises,
  moveWithin,
} from '@/lib/lesson/worksheet-order'

function row(patch: Partial<WorksheetItem> & { sectionId?: string } = {}): WorksheetItem {
  return { line: 'The cat sat.', choices: [], ...patch } as WorksheetItem
}

function sectionId(item: WorksheetItem): string | undefined {
  return (item as { sectionId?: string }).sectionId
}

describe('groupExercises', () => {
  it('sorts legacy rows the way the printed worksheet does', () => {
    const items = [
      row({ line: 'Where is the cat?' }),
      row({ line: 'The cat ______ down.', exercise: '', instruction: '' }),
      row({ line: 'Which one?', choices: ['Cat', 'Dog'] }),
      row({ line: 'The cat sat on the mat.' }),
      row({ line: 'A ______?', choices: ['sat'], activity: 'circle', exercise: 'Circle it', instruction: 'Circle one.' }),
      row({ line: 'The ______ is here.', choices: ['cat'] }),
    ]
    const before = items.map((item) => item.line)
    const groups = groupExercises(items)

    expect(items.map((item) => item.line)).toEqual(before)
    expect(groups.map((group) => [group.id, group.activity, group.title, group.items.map((entry) => entry.index)])).toEqual([
      ['legacy:2', 'choice', EXERCISE_TITLE.choice, [2]],
      ['legacy:1', 'gap', EXERCISE_TITLE.gap, [1, 5]],
      ['legacy:4', 'circle', 'Circle it', [4]],
      ['legacy:0', 'question', EXERCISE_TITLE.question, [0]],
      ['legacy:3', 'practice', 'practice', [3]],
    ])
    expect(groups[0].instruction).toBe(exerciseInstruction('choice'))
    expect(groups[1].instruction).toBe(exerciseInstruction('gap'))
    expect(groups[2].instruction).toBe('Circle one.')
    expect(groups[3].instruction).toBe(exerciseInstruction('question'))
    expect(groups[4].instruction).toBe('')
    expect(groups[1].items[0].item).toBe(items[1])
    expect(groups[1].items[1].item).toBe(items[5])
  })

  it('keeps duplicate titles apart when each section has its own id', () => {
    const items = [
      row({ line: 'First gap', activity: 'gap', exercise: 'Extra practice', sectionId: 'sec-b', instruction: 'Do B' }),
      row({ line: 'Other title', activity: 'rewrite', exercise: 'Extra practice', sectionId: 'sec-a', instruction: 'Do A' }),
      row({ line: 'Second gap', activity: 'choice', exercise: 'Ignored title', sectionId: 'sec-b', choices: ['x'] }),
    ]
    const groups = groupExercises(items)

    expect(groups.map((group) => group.id)).toEqual(['sec-b', 'sec-a'])
    expect(groups.map((group) => group.title)).toEqual(['Extra practice', 'Extra practice'])
    expect(groups[0]).toMatchObject({ activity: 'gap', instruction: 'Do B' })
    expect(groups[0].items.map((entry) => entry.index)).toEqual([0, 2])
    expect(groups[1].items.map((entry) => entry.item.line)).toEqual(['Other title'])
  })

  it('shows sorted legacy rows before appended sections, in stored order', () => {
    const items = [
      row({ line: 'Where is it?', activity: 'question', exercise: 'C. Answer the questions.' }),
      row({ line: 'B', activity: 'gap', exercise: 'Extra', sectionId: 'sec-b', instruction: 'Do B' }),
      row({ line: 'Pick one', activity: 'choice', exercise: 'A. Look and circle the answer.', choices: ['x'] }),
      row({ line: 'A', activity: 'rewrite', exercise: 'Extra', sectionId: 'sec-a' }),
      row({ line: 'B2', activity: 'choice', exercise: 'Extra', sectionId: 'sec-b', choices: ['y'] }),
    ]
    const groups = groupExercises(items)

    expect(groups.map((group) => group.id)).toEqual(['legacy:2', 'legacy:0', 'sec-b', 'sec-a'])
    expect(groups.map((group) => group.items.map((entry) => entry.index))).toEqual([[2], [0], [1, 4], [3]])
    expect(groups[2].title).toBe('Extra')
    expect(groups[3].title).toBe('Extra')
  })

  it('treats a missing, blank, or over-long section id as a legacy row', () => {
    const exact = 'e'.repeat(SECTION_ID_MAX)
    const items = [
      row({ line: 'Too long.', sectionId: 'z'.repeat(SECTION_ID_MAX + 1), activity: 'practice' }),
      row({ line: 'Blank.', sectionId: '   ', activity: 'question' }),
      row({ line: 'Number.', sectionId: 4 as unknown as string, activity: 'gap' }),
      row({ line: 'Kept.', sectionId: exact, activity: 'choice', choices: ['a'], exercise: 'Kept section' }),
    ]
    const groups = groupExercises(items)

    expect(groups.map((group) => [group.id, group.activity])).toEqual([
      ['legacy:2', 'gap'],
      ['legacy:1', 'question'],
      ['legacy:0', 'practice'],
      [exact, 'choice'],
    ])
    expect(groups[3]).toMatchObject({ title: 'Kept section', items: [expect.objectContaining({ index: 3 })] })
    expect(groupExercises([])).toEqual([])
  })
})

describe('applyWorksheetOrder', () => {
  it('moves sections and rows in one list and keeps every row property', () => {
    const picture = 'https://images.example/cat.jpg'
    const items = [
      row({
        questionId: 'q1',
        line: 'The cat ______.',
        imageUrl: picture,
        choices: ['sat'],
        activity: 'gap',
        exercise: 'B. Complete the sentences.',
        instruction: 'Write the word.',
        bank: 'sat',
        example: true,
        warning: 'Look again.',
        verification: 'review',
        task: 'cues',
        held: true,
        answer: 'sat',
        sectionId: 'gaps',
      }),
      row({ line: 'The dog ______.', choices: [], activity: 'gap', exercise: 'B. Complete the sentences.', sectionId: 'gaps', answer: 'ran' }),
      row({ line: 'Is it a cat?', choices: ['Yes', 'No'], activity: 'choice', exercise: 'A. Look and circle the answer.', sectionId: 'looks', answer: 'Yes' }),
    ]
    const draft = assignSectionIds(groupExercises(items), () => { throw new Error('ids already stored') })
    const movedRows = draft.map((group) => group.id === 'gaps'
      ? { ...group, items: [...moveWithin(group.items, 0, 1)] }
      : group)
    const moved = [...moveWithin(movedRows, 0, 1)]
    const next = applyWorksheetOrder(moved, () => { throw new Error('ids already stored') })

    expect(next.map((item) => item.line)).toEqual(['Is it a cat?', 'The dog ______.', 'The cat ______.'])
    expect(next.map(sectionId)).toEqual(['looks', 'gaps', 'gaps'])
    expect(next[2]).toMatchObject({
      questionId: 'q1',
      imageUrl: picture,
      bank: 'sat',
      example: true,
      warning: 'Look again.',
      verification: 'review',
      task: 'cues',
      held: true,
      answer: 'sat',
      instruction: 'Write the word.',
    })
    expect(next[2].choices).toEqual(['sat'])
    expect(next[2].choices).not.toBe(items[0].choices)
    expect(sectionId(items[0])).toBe('gaps')
    expect(items[0].choices).toEqual(['sat'])
  })

  it('assigns distinct section ids once, then keeps them', () => {
    const items = [
      row({ line: 'Where is the cat?' }),
      row({ line: 'The cat ______.' }),
      row({ line: 'Kept.', activity: 'choice', choices: ['a'], exercise: 'Kept', sectionId: 'legacy:0' }),
    ]
    const minted: string[] = []
    const createId = () => {
      const id = `mint-${minted.length}`
      minted.push(id)
      return id
    }
    const draft = assignSectionIds(groupExercises(items), createId)
    expect(draft.map((group) => group.id)).toEqual(['mint-0', 'mint-1', 'legacy:0'])
    expect(new Set(draft.map((group) => group.id)).size).toBe(3)

    const applied = applyWorksheetOrder(moveWithin(draft, 0, 1), () => { throw new Error('should reuse draft ids') })
    expect(applied.map(sectionId)).toEqual(['mint-1', 'mint-0', 'legacy:0'])
    for (const id of applied.map(sectionId)) expect(id!.length).toBeLessThanOrEqual(SECTION_ID_MAX)

    const again = applyWorksheetOrder(groupExercises(applied), () => { throw new Error('should reuse stored ids') })
    expect(again.map(sectionId)).toEqual(['mint-1', 'mint-0', 'legacy:0'])
    expect(again.map((item) => item.line)).toEqual(['Where is the cat?', 'The cat ______.', 'Kept.'])
  })

  it('clips colliding minted ids to 80 characters', () => {
    const items = [row({ line: 'One.', activity: 'choice', choices: ['a'] }), row({ line: 'Two?', activity: 'question' })]
    const groups = assignSectionIds(groupExercises(items), () => 'x'.repeat(100))
    expect(groups[0].id).toHaveLength(SECTION_ID_MAX)
    expect(groups[1].id).not.toBe(groups[0].id)
    expect(groups[1].id.length).toBeLessThanOrEqual(SECTION_ID_MAX)
    expect(createSectionId().length).toBeLessThanOrEqual(SECTION_ID_MAX)
  })

  it('is one undo step back to the previous sheet', () => {
    const items = [
      row({ line: 'Gap ______.', activity: 'gap', answer: 'word', bank: 'word' }),
      row({ line: 'Pick.', activity: 'choice', choices: ['a', 'b'], answer: 'a' }),
    ]
    const draft = assignSectionIds(groupExercises(items), () => 'sec-gaps')
    const next = applyWorksheetOrder(moveWithin(draft, 0, 1), () => 'sec-choice')
    const stack = recordEdit({ past: [], present: items }, next)

    expect(stack.past).toHaveLength(1)
    expect(stack.present.map((item) => item.line)).toEqual(['Gap ______.', 'Pick.'])
    expect(undoEdit(stack).present).toEqual(items)

    const same = recordEdit({ past: [], present: next }, applyWorksheetOrder(groupExercises(next), () => { throw new Error('no new ids') }))
    expect(same.past).toHaveLength(0)
  })
})

describe('moveWithin', () => {
  it('rejects a move that would leave the list', () => {
    const list = ['a', 'b', 'c']
    expect(moveWithin(list, 0, 0)).toBe(list)
    expect(moveWithin(list, -1, 0)).toBe(list)
    expect(moveWithin(list, 0, 3)).toBe(list)
    expect(moveWithin(list, 1.5, 0)).toBe(list)
    expect(moveWithin(list, 2, 0)).toEqual(['c', 'a', 'b'])
    expect(moveWithin(list, 2, 0)).not.toBe(list)
  })
})
