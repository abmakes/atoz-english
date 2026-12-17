import { describe, expect, it } from 'vitest'
import {
  AI_SECTIONS,
  BRIEF_LIMIT,
  MANUAL_COPY,
  SHEET_LINE_LIMIT,
  aiSectionBody,
  buildManualSection,
  readGeneratedItems,
  roomForLines,
  type ManualRow,
} from '@/lib/lesson/worksheet-manual'

function expectHonest(item: ManualRow) {
  expect(item.verification === 'unchecked' || item.verification === 'open').toBe(true)
  expect(item.example).toBeUndefined()
  expect(item.sectionId.length).toBeGreaterThan(0)
}

describe('manual worksheet sections', () => {
  it('builds a true or false block with one shared heading and a real key', () => {
    const built = buildManualSection({
      kind: 'true-false',
      sectionId: 'tf-1',
      remaining: 40,
      rows: [
        { statement: '  a crocodile can fly ', answer: 'false' },
        { statement: 'A fish can swim?', answer: 'true' },
      ],
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.items).toHaveLength(2)
    expect(new Set(built.items.map((item) => item.sectionId))).toEqual(new Set(['tf-1']))
    expect(new Set(built.items.map((item) => item.exercise))).toEqual(new Set([MANUAL_COPY.trueFalse.exercise]))
    expect(new Set(built.items.map((item) => item.instruction))).toEqual(new Set([MANUAL_COPY.trueFalse.instruction]))
    expect(built.items[0]).toMatchObject({
      activity: 'choice',
      line: 'A crocodile can fly.',
      choices: ['True', 'False'],
      answer: 'False',
      verification: 'unchecked',
    })
    expect(built.items[1].answer).toBe('True')
    expect(built.items[1].line).toBe('A fish can swim?')
    for (const item of built.items) {
      expectHonest(item)
      expect(item.choices).toContain(item.answer)
      expect(new Set(item.choices).size).toBe(item.choices.length)
    }
    built.items[0].choices.push('Maybe')
    expect(built.items[1].choices).toEqual(['True', 'False'])
  })

  it('keeps explicit teacher keys and leaves unkeyed personal questions open', () => {
    const built = buildManualSection({
      kind: 'questions',
      sectionId: 'q-1',
      remaining: 10,
      rows: [
        { question: 'where is the cat', answer: 'It is on the chair.' },
        { question: 'What is your favourite colour?', answer: 'Blue.' },
        { question: 'What is your name?', answer: '' },
      ],
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.items.map((item) => item.sectionId)).toEqual(['q-1', 'q-1', 'q-1'])
    expect(built.items[0]).toMatchObject({
      activity: 'question',
      line: 'Where is the cat?',
      choices: [],
      answer: 'It is on the chair.',
      verification: 'unchecked',
      exercise: MANUAL_COPY.questions.exercise,
      instruction: MANUAL_COPY.questions.instruction,
    })
    expect(built.items[1]).toMatchObject({ verification: 'unchecked', choices: [], answer: 'Blue.' })
    expect(built.items[2].verification).toBe('open')
    expect(built.items[2].answer).toBeUndefined()
    for (const item of built.items) expectHonest(item)
  })

  it('shares a custom title and instruction, and only stores a key when the teacher wrote one', () => {
    const built = buildManualSection({
      kind: 'custom',
      sectionId: 'own-1',
      remaining: 6,
      title: 'Correct the mistake',
      instruction: 'Rewrite the sentence.',
      rows: [
        { line: 'she go to school', answer: 'She goes to school.' },
        { line: 'Write about your morning.', answer: '' },
      ],
    })
    expect(built.ok).toBe(true)
    if (!built.ok) return
    expect(built.items).toMatchObject([
      {
        sectionId: 'own-1',
        activity: 'practice',
        exercise: 'Correct the mistake',
        instruction: 'Rewrite the sentence.',
        line: 'She go to school.',
        answer: 'She goes to school.',
        verification: 'unchecked',
        choices: [],
      },
      {
        sectionId: 'own-1',
        exercise: 'Correct the mistake',
        instruction: 'Rewrite the sentence.',
        verification: 'open',
      },
    ])
    expect(built.items[1].answer).toBeUndefined()
    const again = buildManualSection({
      kind: 'custom',
      remaining: 4,
      title: 'Odd one out',
      instruction: '',
      rows: [{ line: 'cat', answer: '' }],
    })
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(again.items[0].sectionId).not.toBe('own-1')
    expect(again.items[0].instruction).toBe(MANUAL_COPY.customInstruction)
    expect(again.items[0].verification).toBe('open')
  })

  it('stops at 40 lines even when the caller asks for more room', () => {
    const rows = Array.from({ length: SHEET_LINE_LIMIT }, (_, index) => ({
      statement: `Sentence ${index + 1}`,
      answer: index % 2 === 0 ? 'true' as const : 'false' as const,
    }))
    expect(roomForLines(100)).toBe(40)
    expect(roomForLines(2.9)).toBe(2)
    expect(roomForLines(0)).toBe(0)
    expect(roomForLines(Number.NaN)).toBe(0)
    const full = buildManualSection({ kind: 'true-false', remaining: 80, rows })
    expect(full.ok).toBe(true)
    if (!full.ok) return
    expect(full.items).toHaveLength(40)
    const over = buildManualSection({
      kind: 'true-false',
      remaining: 80,
      rows: [...rows, { statement: 'One more', answer: 'true' }],
    })
    expect(over).toEqual({ ok: false, error: 'You can add 40 more lines.' })
    expect(buildManualSection({
      kind: 'true-false',
      remaining: 2,
      rows: rows.slice(0, 3),
    })).toEqual({ ok: false, error: 'You can add 2 more lines.' })
  })

  it('rejects a missing key, a repeated line, and an empty section', () => {
    expect(buildManualSection({
      kind: 'true-false',
      remaining: 5,
      rows: [{ statement: 'Birds can fly.', answer: '' }],
    })).toEqual({ ok: false, error: 'Mark each sentence True or False.' })
    expect(buildManualSection({
      kind: 'questions',
      remaining: 5,
      rows: [{ question: 'Where is the cat?', answer: '  ' }],
    })).toEqual({ ok: false, error: 'Add the answer key.' })
    expect(buildManualSection({
      kind: 'true-false',
      remaining: 5,
      rows: [
        { statement: 'Birds can fly.', answer: 'true' },
        { statement: 'birds can fly', answer: 'false' },
      ],
    })).toEqual({ ok: false, error: 'Each sentence should be different.' })
    expect(buildManualSection({
      kind: 'custom',
      remaining: 5,
      title: '   ',
      instruction: 'Read.',
      rows: [{ line: 'Hello.', answer: '' }],
    })).toEqual({ ok: false, error: 'Name this section.' })
    expect(buildManualSection({
      kind: 'questions',
      remaining: 5,
      rows: [{ question: ' ', answer: '' }],
    })).toEqual({ ok: false, error: 'Add at least one question.' })
    expect(buildManualSection({
      kind: 'true-false',
      remaining: 0,
      rows: [{ statement: 'Birds can fly.', answer: 'true' }],
    })).toEqual({ ok: false, error: 'This sheet is full.' })
  })
})

describe('AI section requests', () => {
  it.each(AI_SECTIONS)('accepts a %s block inside the line and note limits', (section) => {
    expect(aiSectionBody({ section, description: '  past tense \n school ', count: 1, remaining: 6 })).toEqual({
      ok: true,
      body: { section, description: 'past tense school', count: 1 },
    })
  })

  it('caps the count at six and at the room left on the sheet', () => {
    expect(aiSectionBody({ section: 'gap', description: '', count: 6, remaining: 40 }).ok).toBe(true)
    expect(aiSectionBody({ section: 'gap', description: 'a'.repeat(BRIEF_LIMIT), count: 4, remaining: 4 })).toEqual({
      ok: true,
      body: { section: 'gap', description: 'a'.repeat(BRIEF_LIMIT), count: 4 },
    })
    expect(aiSectionBody({ section: 'gap', description: '', count: 7, remaining: 40 })).toEqual({
      ok: false,
      error: 'Choose 1 to 6 lines.',
    })
    expect(aiSectionBody({ section: 'write', description: '', count: 3, remaining: 2 })).toEqual({
      ok: false,
      error: 'Choose 1 to 2 lines.',
    })
    expect(aiSectionBody({ section: 'circle', description: 'a'.repeat(BRIEF_LIMIT + 1), count: 1, remaining: 6 })).toEqual({
      ok: false,
      error: 'Keep the section note to 300 characters.',
    })
    expect(aiSectionBody({ section: 'matching', description: '', count: 1, remaining: 6 })).toEqual({
      ok: false,
      error: 'Choose a section type.',
    })
    expect(aiSectionBody({ section: 'long', description: '', count: 1, remaining: 0 })).toEqual({
      ok: false,
      error: 'This sheet is full.',
    })
    expect(aiSectionBody({ section: 'choice', description: '', count: 1.5, remaining: 6 })).toEqual({
      ok: false,
      error: 'Choose 1 to 6 lines.',
    })
  })

  it('reads a generated section and drops a mark that is not a real check', () => {
    const read = readGeneratedItems({
      items: [
        { line: ' The cat is ___ . ', choices: ['sleeping', ' ', 'eating'], verification: 'checked', activity: 'gap' },
        { line: 'Where is it?', choices: [], verification: 'invented' },
      ],
    })
    expect(read.ok).toBe(true)
    if (!read.ok) return
    expect(read.items[0]).toMatchObject({ line: 'The cat is ___ .', choices: ['sleeping', 'eating'], verification: 'checked' })
    expect(read.items[1].verification).toBeUndefined()
    expect(readGeneratedItems({ error: 'The model stopped.' })).toEqual({
      ok: false,
      error: 'The model stopped.',
    })
    expect(readGeneratedItems({ items: [{ choices: ['Yes'] }] })).toEqual({
      ok: false,
      error: 'The new section did not come back. Try again.',
    })
    expect(readGeneratedItems(null)).toEqual({
      ok: false,
      error: 'The new section did not come back. Try again.',
    })
  })
})
