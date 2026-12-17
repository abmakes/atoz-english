import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { assessLessonQuestions } from '@/lib/lesson/assess'
import { writeWorksheetSection } from '@/lib/lesson/worksheet-section'
import { reviewWorksheetRows, worksheetCheckStatus } from '@/lib/lesson/worksheet-check'
import {
  WORKSHEET_SOURCE_CHARS,
  generateWorksheet,
  worksheetPrompt,
  type WorksheetRunReport,
  type WorksheetSectionId,
} from '@/lib/lesson/worksheet-generation'
import { planWorksheetLayout, type PracticeDraft } from '@/lib/lesson/worksheet-practice'

const counts = {
  choice: 0,
  gap: 0,
  circle: 0,
  rewrite: 0,
  jumble: 0,
  long: 0,
  sentenceMode: 'cues' as const,
}

function row(overrides: Partial<PracticeDraft> & Pick<PracticeDraft, 'activity' | 'line' | 'correctAnswer'>): PracticeDraft {
  return {
    choices: [],
    reason: 'Test row.',
    sourceQuestion: overrides.line,
    ...overrides,
  }
}

function gapItem(index: number) {
  return {
    sentence: `The cat number ${index} is ______ today.`,
    answer: `word${index}`,
    base: `word${index}`,
  }
}

describe('worksheet source text', () => {
  it('keeps a true or false question in the same format on regeneration', async () => {
    const [row] = await generateWorksheet({
      level: 'A1', scope: 'item', sections: ['choice'],
      questions: [{ question: 'Cats have wings.', answers: ['True', 'False'], correctAnswer: 'False' }],
      generate: async prompt => {
        expect(prompt).toContain('true-or-false statement')
        return JSON.stringify({ pictures: [{ question: 'Cats have tails.', answers: ['True', 'False'], correctAnswer: 'True' }] })
      },
    })
    expect(row).toMatchObject({ line: 'Cats have tails.', choices: ['True', 'False'], correctAnswer: 'True' })
  })
  it('writes a full additional section and checks every row in one solver pass', async () => {
    const generate = vi.fn(async (prompt: string) => {
      if (prompt.includes('You are a student')) {
        expect(prompt).toContain('3. ')
        return JSON.stringify({ answers: { '1': 'bigger', '2': 'slower', '3': 'taller' } })
      }
      expect(prompt).toContain('Compare animals')
      return JSON.stringify({ gaps: [
        { sentence: 'An elephant is ______ than a mouse.', answer: 'bigger', base: 'big' },
        { sentence: 'A snail is ______ than a rabbit.', answer: 'slower', base: 'slow' },
        { sentence: 'A giraffe is ______ than a dog.', answer: 'taller', base: 'tall' },
      ] })
    })
    const rows = await generateWorksheet({
      level: 'A1', description: 'Compare animals', questions: [], solve: true,
      sections: ['gap'], sectionCount: 3, generate,
    })
    expect(generate).toHaveBeenCalledTimes(2)
    expect(rows.map(row => row.verification)).toEqual(['checked', 'checked', 'checked'])
    expect(rows.some(row => row.example)).toBe(false)
  })

  it('keeps a fact near character 3900 and drops text past the accepted 4000', () => {
    const token = 'LATEFACT3900'
    const source = `${'a'.repeat(3900)}${token}`
    expect(source.indexOf(token)).toBe(3900)
    expect(source.length).toBeLessThanOrEqual(WORKSHEET_SOURCE_CHARS)
    const shown = worksheetPrompt({ level: 'A1', questions: [], sourceText: source }, counts, '')
    expect(shown).toContain(token)
    expect(shown).toContain('Examples you invent are not source facts.')

    const hidden = 'ENDFACT4050'
    const overflow = `${'b'.repeat(4050)}${hidden}`
    const clipped = worksheetPrompt({ level: 'A1', questions: [], sourceText: overflow }, counts, '')
    expect(clipped).not.toContain(hidden)
    expect(clipped).toContain('b'.repeat(80))
  })
})

describe('worksheet answer check', () => {
  const example = row({ activity: 'gap', line: 'An elephant is ______ than a mouse.', correctAnswer: 'bigger', example: true, bank: 'bigger' })
  const gap = row({ activity: 'gap', line: 'A horse is ______ than a cat.', correctAnswer: 'faster', bank: 'faster' })

  it('marks a matching closed row checked and leaves the example unchecked', () => {
    const result = reviewWorksheetRows([example, gap], {
      ran: true,
      raw: JSON.stringify({ answers: { '2': 'faster' }, ambiguous: [], skipped: [] }),
    })
    expect(result.drafts[0]).toMatchObject({ verification: 'unchecked' })
    expect(result.drafts[0].warning).toBeUndefined()
    expect(result.drafts[1]).toMatchObject({ verification: 'checked' })
    expect(result.drafts[1].warning).toBeUndefined()
    expect(result.note.coverage).toMatchObject({ checked: 1, review: 0, unchecked: 1, open: 0 })
    expect(worksheetCheckStatus(result.note)).toBe('ok')
    expect(result.note.skipped).toBe(false)
  })

  it('keeps a picture unchecked when the text check repeats the key', () => {
    const picture = row({
      activity: 'choice',
      line: 'What is the boy kicking?',
      correctAnswer: 'A ball',
      choices: ['A ball', 'A cat', 'A book'],
      imageUrl: '/images/ball.webp',
    })
    const result = reviewWorksheetRows([picture], {
      ran: true,
      raw: JSON.stringify({ answers: { '1': 'A ball' } }),
    })
    expect(result.drafts[0]).toMatchObject({ verification: 'unchecked' })
    expect(result.drafts[0].warning).toBeUndefined()
    expect(result.note.coverage.checked).toBe(0)
    expect(worksheetCheckStatus(result.note)).toBe('ok')
  })

  it('marks an open response open even when the reply copies the sample', () => {
    const open = row({
      activity: 'question',
      line: 'What do you drink in the morning?',
      correctAnswer: 'A full sentence about you. For example: I drink milk.',
    })
    const result = reviewWorksheetRows([open], {
      ran: true,
      raw: JSON.stringify({ answers: { '1': open.correctAnswer } }),
    })
    expect(result.drafts[0].verification).toBe('open')
    expect(result.drafts[0].warning).toMatch(/not marked right or wrong/i)
    expect(result.note.coverage).toMatchObject({ open: 1, checked: 0, review: 0 })
  })

  it('reports missing, invalid, duplicated, ambiguous and skipped replies as review', () => {
    const choice = row({
      activity: 'choice',
      line: 'Which is bigger, an elephant or a mouse?',
      correctAnswer: 'An elephant',
      choices: ['An elephant', 'A mouse', 'A lion'],
    })
    const sheets = [
      {
        name: 'missing',
        raw: '{"answers":{},"ambiguous":[]}',
        warning: /did not return an answer/,
        field: 'missing' as const,
      },
      {
        name: 'invalid',
        raw: '{"answers":{"2":"  "}}',
        warning: /could not be used/,
        field: 'invalid' as const,
      },
      {
        name: 'duplicated',
        raw: '{"answers":{"2":"wrong","2":"faster"},"ambiguous":[]}',
        warning: /more than one answer/,
        field: 'duplicated' as const,
      },
      {
        name: 'ambiguous',
        raw: '{"answers":{"2":"faster"},"ambiguous":[2]}',
        warning: /more than one possible answer/,
        field: 'ambiguous' as const,
      },
      {
        name: 'skipped',
        raw: '{"answers":{},"skipped":[2]}',
        warning: /skipped this item/,
        field: 'skipped' as const,
      },
    ]
    for (const sheet of sheets) {
      const result = reviewWorksheetRows([example, gap], { ran: true, raw: sheet.raw })
      expect(result.drafts[1].verification, sheet.name).toBe('review')
      expect(result.drafts[1].warning, sheet.name).toMatch(sheet.warning)
      expect(result.drafts[1].verification, sheet.name).not.toBe('checked')
      expect(result.note.coverage[sheet.field], sheet.name).toBeGreaterThan(0)
      expect(worksheetCheckStatus(result.note), sheet.name).toBe('review')
    }

    const wrongOption = reviewWorksheetRows([choice], {
      ran: true,
      raw: JSON.stringify({ answers: { '1': 'A mouse' } }),
    })
    expect(wrongOption.drafts[0].verification).toBe('review')
    expect(wrongOption.drafts[0].warning).toContain('A mouse')
    expect(wrongOption.note.disagreements).toEqual([
      expect.objectContaining({ number: 1, got: 'A mouse', expected: 'An elephant' }),
    ])

    const notAnOption = reviewWorksheetRows([choice], {
      ran: true,
      raw: JSON.stringify({ answers: { '1': 'A banana' } }),
    })
    expect(notAnOption.drafts[0].verification).toBe('review')
    expect(notAnOption.note.coverage.invalid).toBe(1)
    expect(notAnOption.note.disagreements).toHaveLength(0)
  })

  it('does not treat the last duplicated key as the checked answer', () => {
    const result = reviewWorksheetRows([example, { ...gap, correctAnswer: 'faster' }], {
      ran: true,
      raw: '{"answers":{"2":"slower","2":"faster"}}',
    })
    expect(result.drafts[1].verification).toBe('review')
    expect(result.note.coverage.checked).toBe(0)
    expect(result.note.coverage.duplicated).toBe(1)
  })

  it('reads an answers array and a brace inside an answer', () => {
    const second = row({ activity: 'gap', line: 'A bus is ______ than a bike.', correctAnswer: 'slower', bank: 'slower' })
    const zipped = reviewWorksheetRows([example, gap, second], {
      ran: true,
      raw: JSON.stringify({ answers: ['faster', 'slower'] }),
    })
    expect(zipped.drafts.map((item) => item.verification)).toEqual(['unchecked', 'checked', 'checked'])

    const braced = reviewWorksheetRows([example, { ...gap, correctAnswer: 'a { b' }], {
      ran: true,
      raw: '{"answers":{"2":"a { b","3":"other"}}',
    })
    expect(braced.drafts[1].verification).toBe('checked')
    expect(braced.note.coverage.duplicated).toBe(0)
  })

  it('marks an unnumbered or unreadable check as review, not ok', () => {
    const second = row({ activity: 'gap', line: 'A bus is ______ than a bike.', correctAnswer: 'slower', bank: 'slower' })
    const unnumbered = reviewWorksheetRows([example, gap, second], { ran: true, raw: '{"answers":["only-one"]}' })
    expect(unnumbered.note.error).toMatch(/did not number/)
    expect(unnumbered.drafts[1].verification).toBe('review')
    expect(worksheetCheckStatus(unnumbered.note)).toBe('review')
    expect(unnumbered.drafts[0].verification).toBe('unchecked')
    expect(unnumbered.drafts[0].warning).toBeUndefined()

    const broken = reviewWorksheetRows([example, gap], { ran: true, raw: 'not json' })
    expect(broken.note.error).toMatch(/invalid question format/)
    expect(broken.drafts[1].verification).toBe('review')
    expect(broken.drafts[1].warning).toMatch(/did not finish/)
    expect(worksheetCheckStatus(broken.note)).toBe('review')
    expect(broken.note.skipped).toBe(false)

    const idle = reviewWorksheetRows([example, gap], { ran: false })
    expect(idle.note.skipped).toBe(true)
    expect(idle.drafts[1].verification).toBe('unchecked')
    expect(idle.drafts[1].warning).toBeUndefined()
    expect(worksheetCheckStatus(idle.note)).toBe('ok')
    const coverage = idle.note.coverage
    expect(coverage.checked + coverage.review + coverage.unchecked + coverage.open).toBe(2)
  })
})

describe('worksheet generation', () => {
  let spy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    spy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    spy.mockRestore()
  })

  const token = 'LATEFACT3900'
  it('actually checks an individual replacement without showing its own answer in a one-word bank', async () => {
    const generate = vi.fn(async (prompt: string) => {
      if (prompt.includes('You are a student')) {
        expect(prompt).toContain('Word box: none')
        return JSON.stringify({ answers: { '1': 'bigger' } })
      }
      return JSON.stringify({ gaps: [{ sentence: 'An elephant is bigger than a mouse.', answer: 'bigger', base: 'big' }] })
    })
    const result = await generateWorksheet({ level: 'A1', questions: [], solve: true, sections: ['gap'], scope: 'item', generate })
    expect(generate).toHaveBeenCalledTimes(2)
    expect(result[0].verification).toBe('checked')
    expect(result[0].example).toBeFalsy()
  })

  it('does not pass a negated answer just because it contains the key', () => {
    const result = reviewWorksheetRows([row({ activity: 'gap', line: 'There ______ a cat.', correctAnswer: 'is' })], {
      ran: true, raw: JSON.stringify({ answers: { '1': 'is not' } }),
    })
    expect(result.drafts[0].verification).toBe('review')
  })
  const sourceText = `${'n'.repeat(3900)}${token}`
  const sourceQuestion = {
    id: 'pic-9',
    question: 'Which is bigger, an elephant or a mouse?',
    answers: ['An elephant', 'A mouse', 'A lion'],
    correctAnswer: 'An elephant',
    imageUrl: '/images/school.webp',
  }

  function payload(section: WorksheetSectionId | 'gap-inferred', prompt: string): string {
    if (section === 'choice') {
      return JSON.stringify({
        pictures: [{
          pictureId: 'pic-9',
          question: 'Which animal is bigger, a whale or a fish?',
          answers: ['A whale', 'A fish', 'A bird'],
          correctAnswer: 'A whale',
        }],
      })
    }
    if (section === 'gap' || section === 'gap-inferred') {
      return JSON.stringify({ gaps: [{ sentence: 'An elephant is bigger than a mouse.', answer: 'bigger', base: 'big' }] })
    }
    if (section === 'circle') {
      return JSON.stringify({ circles: [{ sentence: 'There is a dog.', options: ['is', 'are', 'am'], answer: 'is' }] })
    }
    if (section === 'long') {
      return JSON.stringify({
        questions: [{ question: 'How many days are there in a week?', answer: 'There are seven days in a week.' }],
      })
    }
    if (section === 'write' || (section === 'rewrite' && prompt.includes('Also give "words"'))) {
      return JSON.stringify({
        sentences: [{
          words: ['The bus', 'is', 'faster', 'than', 'the bike'],
          answer: 'The bus is faster than the bike.',
        }],
      })
    }
    return JSON.stringify({ sentences: [{ answer: 'The bus is faster than the bike.' }] })
  }

  it.each(['choice', 'gap', 'circle', 'unjumble', 'write', 'rewrite', 'long'] as const)(
    'appends a %s exercise using the teacher brief, without pre-accepting it',
    async section => {
      const items = await writeWorksheetSection({
        section, level: 'A1', title: 'Our class', grammar: ['comparatives'], source: sourceText,
        count: 1, description: 'Keep it short.', existingLines: ['Old question.'], usedSectionIds: [], solve: false,
      }, draft => assessLessonQuestions({
        ...draft, target: 'worksheet', questions: [], sections: [draft.section], sectionCount: draft.count,
        generate: async prompt => {
          expect(prompt).toContain('Keep it short.')
          expect(prompt).toContain('Old question.')
          expect(prompt).toContain(token)
          return payload(section, prompt).replace('"pic-9"', 'null')
        },
      }))
      expect(items).toHaveLength(1)
      expect(items[0].accepted).toBeUndefined()
      expect(items[0].answer).toBeTruthy()
      expect(items[0].example).toBeUndefined()
    }
  )

  it('uses the named section for one replacement, including the full pasted source', async () => {
    const cases: Array<{ section: WorksheetSectionId; level: 'A1' | 'B1'; activity: string; task?: string }> = [
      { section: 'choice', level: 'A1', activity: 'choice' },
      { section: 'gap', level: 'A1', activity: 'gap' },
      { section: 'circle', level: 'A1', activity: 'circle' },
      { section: 'unjumble', level: 'A1', activity: 'rewrite', task: 'jumbled' },
      { section: 'write', level: 'A1', activity: 'rewrite', task: 'cues' },
      { section: 'rewrite', level: 'A1', activity: 'rewrite', task: 'jumbled' },
      { section: 'rewrite', level: 'B1', activity: 'rewrite', task: 'cues' },
      { section: 'long', level: 'A1', activity: 'question' },
    ]
    for (const item of cases) {
      let prompt = ''
      const drafts = await generateWorksheet({
        level: item.level,
        scope: 'item',
        sections: [item.section],
        grammar: ['comparatives'],
        sourceText,
        questions: [sourceQuestion],
        generate: async (next) => {
          prompt = next
          return payload(item.section, next)
        },
      })
      expect(prompt, item.section).toContain(token)
      expect(prompt, item.section).toContain('comparatives')
      expect(prompt, item.section).toContain('Keep the same picture')
      expect(drafts, item.section).toHaveLength(1)
      expect(drafts[0], item.section).toMatchObject({ activity: item.activity, ...(item.task ? { task: item.task } : {}) })
      if (item.section === 'choice') {
        expect(prompt).toContain('"pictures"')
        expect(prompt).toContain('pic-9')
        expect(prompt).not.toContain('"gaps"')
      }
      if (item.section === 'gap') expect(prompt).toContain('"gaps"')
      if (item.section === 'circle') expect(prompt).toContain('"circles"')
      if (item.section === 'long') expect(prompt).toContain('"questions"')
      if (item.section === 'write' || (item.section === 'rewrite' && item.level === 'B1')) {
        expect(prompt).toContain('Also give "words"')
      }
      if (item.section === 'unjumble' || (item.section === 'rewrite' && item.level === 'A1')) {
        expect(prompt).toContain('put back in order')
      }
    }
  })

  it('still infers a gap when a single replacement does not name a section', async () => {
    let prompt = ''
    const drafts = await generateWorksheet({
      level: 'A1',
      scope: 'item',
      questions: [{ question: 'She ______ to school every day.', answers: ['goes', 'go'], correctAnswer: 'goes' }],
      generate: async (next) => {
        prompt = next
        return payload('gap-inferred', next)
      },
    })
    expect(prompt).toContain('"gaps"')
    expect(drafts[0]?.activity).toBe('gap')
  })

  it('keeps valid rows and asks only for the missing ones', async () => {
    const plan = planWorksheetLayout('A1', { choices: 0, gap: true, circle: false, rewrite: false, unjumble: false, long: false })
    const calls: string[] = []
    const generate = vi.fn(async (prompt: string) => {
      calls.push(prompt)
      if (calls.length === 1) {
        return JSON.stringify({
          gaps: [
            ...Array.from({ length: plan.gaps - 1 }, (_, index) => gapItem(index)),
            { sentence: 'Your bag is ______ than the red bag.', answer: 'heavier', base: 'heavy' },
          ],
        })
      }
      return JSON.stringify({ gaps: [gapItem(0), gapItem(plan.gaps)] })
    })
    let report: WorksheetRunReport | undefined
    const drafts = await generateWorksheet({
      level: 'A1',
      sections: ['gap'],
      solve: false,
      questions: [{ question: 'Which is bigger?', answers: ['An elephant', 'A mouse'], correctAnswer: 'An elephant' }],
      generate,
      onReport: (next) => {
        report = next
      },
    })
    expect(generate).toHaveBeenCalledTimes(2)
    expect(calls[0]).toContain(`"gaps": ${plan.gaps + 2}`)
    expect(calls[1]).toContain('"gaps": 3')
    expect(calls[1]).toContain('Your bag')
    expect(calls[1]).toContain('Do not write them again')
    expect(drafts).toHaveLength(plan.gaps)
    expect(drafts[0]?.line).toContain('number 0')
    expect(drafts.some((item) => item.line.includes(`number ${plan.gaps}`))).toBe(true)
    expect(new Set(drafts.map((item) => item.line)).size).toBe(drafts.length)
    expect(report?.status).toBe('ok')
    expect(report?.solver.skipped).toBe(true)
    expect(drafts[1]?.verification).toBe('unchecked')
  })

  it('drops a repeated line without asking for a new page when enough unique rows remain', async () => {
    const plan = planWorksheetLayout('A1', { choices: 0, gap: true, circle: false, rewrite: false, unjumble: false, long: false })
    const generate = vi.fn(async () => JSON.stringify({ gaps: [...Array.from({ length: plan.gaps }, (_, index) => gapItem(index)), gapItem(0)] }))
    const drafts = await generateWorksheet({
      level: 'A1',
      sections: ['gap'],
      questions: [{ question: 'Which is bigger?', answers: ['An elephant', 'A mouse'], correctAnswer: 'An elephant' }],
      generate,
    })
    expect(generate).toHaveBeenCalledTimes(1)
    expect(drafts).toHaveLength(plan.gaps)
    expect(new Set(drafts.map((item) => item.line)).size).toBe(drafts.length)
  })

  it('retries a page that could not be read, then keeps that page', async () => {
    const plan = planWorksheetLayout('A1', { choices: 0, gap: true, circle: false, rewrite: false, unjumble: false, long: false })
    const generate = vi.fn(async () => {
      if (generate.mock.calls.length === 1) return 'not json'
      return JSON.stringify({ gaps: Array.from({ length: plan.gaps }, (_, index) => gapItem(index)) })
    })
    const drafts = await generateWorksheet({
      level: 'A1',
      sections: ['gap'],
      questions: [{ question: 'Which is bigger?', answers: ['An elephant', 'A mouse'], correctAnswer: 'An elephant' }],
      generate,
    })
    expect(generate).toHaveBeenCalledTimes(2)
    expect(drafts).toHaveLength(plan.gaps)
  })

  it('still fails when both tries leave a section empty', async () => {
    const generate = vi.fn(async () => JSON.stringify({
      gaps: [{ sentence: 'Your bag is ______ than the red bag.', answer: 'heavier', base: 'heavy' }],
    }))
    await expect(generateWorksheet({
      level: 'A1',
      sections: ['gap'],
      questions: [{ question: 'Which is bigger?', answers: ['An elephant', 'A mouse'], correctAnswer: 'An elephant' }],
      generate,
    })).rejects.toThrow('gap sentences were usable')
    expect(generate).toHaveBeenCalledTimes(2)
  })

  it('does not call the text check a verified picture, and marks an open row open', async () => {
    const picture = vi.fn(async () => '{"answers":{"1":"A ball"}}')
    let pictureReport: WorksheetRunReport | undefined
    const pictured = await generateWorksheet({
      level: 'A1',
      sections: ['choice'],
      solve: true,
      questions: [{
        id: 'p1',
        question: 'What is the boy kicking?',
        answers: ['A ball', 'A cat', 'A book'],
        correctAnswer: 'A ball',
        imageUrl: '/images/ball.webp',
      }],
      generate: picture,
      onReport: (next) => {
        pictureReport = next
      },
    })
    expect(picture).not.toHaveBeenCalled()
    expect(pictured[0]).toMatchObject({ verification: 'unchecked' })
    expect(pictured[0]?.warning).toBeUndefined()
    expect(pictureReport?.status).toBe('ok')
    expect(pictureReport?.solver.coverage?.checked).toBe(0)

    const plan = planWorksheetLayout('A1', { choices: 0, gap: false, rewrite: false, long: true })
    let solverText = ''
    const generate = vi.fn(async (prompt: string) => {
      if (prompt.includes('You are a student')) {
        solverText = prompt
        return '{"answers":{}}'
      }
      const questions = [
        { question: 'How many days are there in a week?', answer: 'There are seven days in a week.' },
        { question: 'What do you drink in the morning?', answer: 'I drink milk.' },
        ...Array.from({ length: plan.longs }, (_, index) => ({
          question: `How many animals are in group ${index + 1}?`,
          answer: `There are ${index + 1} animals.`,
        })),
      ]
      return JSON.stringify({ questions })
    })
    let report: WorksheetRunReport | undefined
    const drafts = await generateWorksheet({
      level: 'A1',
      sections: ['long'],
      solve: true,
      questions: [{ question: 'Which is bigger?', answers: ['An elephant', 'A mouse'], correctAnswer: 'An elephant' }],
      generate,
      onReport: (next) => {
        report = next
      },
    })
    const open = drafts.find((item) => item.line.includes('What do you drink'))
    expect(open?.verification).toBe('open')
    expect(solverText).not.toContain('What do you drink')
    expect(drafts.find((item) => item.line.includes('How many days'))?.verification).not.toBe('checked')
    expect(report?.status).toBe('review')
    expect(report?.solver.coverage?.open).toBeGreaterThan(0)
  })

  it('marks a finished check ok and an unreadable check review', async () => {
    const plan = planWorksheetLayout('A1', { choices: 0, gap: true, circle: false, rewrite: false, unjumble: false, long: false })
    const agreed = vi.fn(async (prompt: string) => {
      if (prompt.includes('You are a student')) {
        const answers: Record<string, string> = {}
        for (let number = 2; number <= plan.gaps; number += 1) answers[String(number)] = `word${number - 1}`
        return JSON.stringify({ answers, ambiguous: [], skipped: [] })
      }
      return JSON.stringify({ gaps: Array.from({ length: plan.gaps }, (_, index) => gapItem(index)) })
    })
    let agreedReport: WorksheetRunReport | undefined
    const agreedDrafts = await generateWorksheet({
      level: 'A1',
      sections: ['gap'],
      solve: true,
      questions: [{ question: 'Which is bigger?', answers: ['An elephant', 'A mouse'], correctAnswer: 'An elephant' }],
      generate: agreed,
      onReport: (next) => {
        agreedReport = next
      },
    })
    expect(agreedDrafts[0]?.verification).toBe('unchecked')
    expect(agreedDrafts[0]?.warning).toBeUndefined()
    expect(agreedDrafts[1]?.verification).toBe('checked')
    expect(agreedReport?.status).toBe('ok')
    expect(agreedReport?.solver.coverage?.checked).toBe(plan.gaps - 1)

    const broken = vi.fn(async (prompt: string) => {
      if (prompt.includes('You are a student')) return 'not json'
      return JSON.stringify({ gaps: Array.from({ length: plan.gaps }, (_, index) => gapItem(index)) })
    })
    let brokenReport: WorksheetRunReport | undefined
    const brokenDrafts = await generateWorksheet({
      level: 'A1',
      sections: ['gap'],
      solve: true,
      questions: [{ question: 'Which is bigger?', answers: ['An elephant', 'A mouse'], correctAnswer: 'An elephant' }],
      generate: broken,
      onReport: (next) => {
        brokenReport = next
      },
    })
    expect(brokenReport?.status).toBe('review')
    expect(brokenReport?.status).not.toBe('ok')
    expect(brokenReport?.solver.error).toMatch(/invalid question format/)
    expect(brokenDrafts[1]?.verification).toBe('review')
    expect(brokenDrafts[0]?.verification).toBe('unchecked')
  })
})
