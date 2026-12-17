import React from 'react'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { DropResult } from '@hello-pangea/dnd'

import type { WorksheetItem } from '@/lib/lesson/assess'
import WorksheetOutline, {
  OUTLINE_ROW_PREFIX,
  OUTLINE_SECTION_LIST,
  buildOutline,
  commitOutlineMove,
  outlineMoveFromDrop,
} from '@/components/lesson/WorksheetOutline'
import WorksheetPaper from '@/components/lesson/WorksheetPaper'

function row(patch: Partial<WorksheetItem> & { sectionId?: string } = {}): WorksheetItem {
  return { line: 'The cat sat.', choices: [], ...patch }
}

function drop(patch: {
  type: string
  source: { index: number, droppableId: string }
  destination: { index: number, droppableId: string } | null
}): DropResult {
  return patch as DropResult
}

function buttonWith(html: string, label: string): string {
  const found = (html.match(/<button\b[^>]*>/g) ?? []).find((button) => button.includes(`aria-label="${label}"`))
  if (!found) throw new Error(`missing button ${label}`)
  return found
}

function markedDisabled(tag: string): boolean {
  return /\sdisabled(?:=|>|\s)/.test(tag)
}

const sheet: WorksheetItem[] = [
  row({ line: 'First question', activity: 'choice', exercise: 'C. First', sectionId: 'c', accepted: true, verification: 'checked', choices: ['Cat'] }),
  row({ line: 'Second question', activity: 'choice', exercise: 'C. First', sectionId: 'c', verification: 'review', choices: ['Dog'] }),
  row({ line: 'Hidden question', activity: 'gap', exercise: 'B. Hidden', sectionId: 'hidden', held: true, verification: 'unchecked' }),
  row({ line: 'Last question', activity: 'question', exercise: 'A. Last', sectionId: 'a', verification: 'unchecked' }),
]

describe('buildOutline', () => {
  it('uses the same section headings as the paper, skipping held groups', () => {
    const outline = renderToStaticMarkup(React.createElement(WorksheetOutline, {
      items: sheet, selectedIndex: null, onSelect: () => undefined, onChange: () => undefined, disabled: false,
    }))
    const paper = renderToStaticMarkup(React.createElement(WorksheetPaper, {
      title: 'Animals', items: sheet, withKey: false, onChange: () => undefined,
    }))
    const outlineHeadings = [...outline.matchAll(/data-outline-heading="([^"]*)"/g)].map((match) => match[1])
    const paperHeadings = [...paper.matchAll(/<h2>([^<]*)<\/h2>/g)].map((match) => match[1])
    expect(outlineHeadings).toEqual(['A. First', 'Hidden', 'B. Last'])
    expect(outlineHeadings).toEqual(paperHeadings)
  })

  it('counts accepted and review rows, skips held rows, and numbers like the paper', () => {
    const [first, hidden, last] = buildOutline(sheet)
    expect(first).toMatchObject({ letter: 'A', name: 'First', accepted: 1, review: 1, held: false })
    expect(first.questions.map((question) => [question.number, question.accepted, question.review])).toEqual([
      [1, true, false],
      [2, false, true],
    ])
    expect(hidden).toMatchObject({ letter: null, name: 'Hidden', accepted: 0, review: 0, held: true })
    expect(hidden.questions[0]).toMatchObject({ number: null, held: true, review: false })
    expect(last).toMatchObject({ letter: 'B', accepted: 0, review: 1 })
  })

  it('labels a shared page once and a span when questions cross pages', () => {
    const [mixed] = buildOutline([
      row({ line: 'One', sectionId: 's', exercise: 'Mix' }),
      row({ line: 'Held', sectionId: 's', exercise: 'Mix', held: true }),
      row({ line: 'Two', sectionId: 's', exercise: 'Mix' }),
    ], { 0: 1, 2: 3 })
    expect(mixed.pageLabel).toBe('p. 1\u20133')
    expect(mixed.questions.map((question) => [question.number, question.pageLabel])).toEqual([
      [1, 'p. 1'],
      [null, null],
      [2, 'p. 3'],
    ])
    expect(buildOutline(sheet)[0].pageLabel).toBeNull()
    expect(buildOutline(sheet, { 0: Number.NaN })[0].pageLabel).toBeNull()
  })

  it('letters the 27th visible section AA and returns nothing for an empty sheet', () => {
    const items = Array.from({ length: 27 }, (_, index) => row({
      line: `Q${index}`, sectionId: `s${index}`, exercise: `Section ${index}`,
    }))
    const letters = buildOutline(items).map((section) => section.letter)
    expect(letters[0]).toBe('A')
    expect(letters[25]).toBe('Z')
    expect(letters[26]).toBe('AA')
    expect(buildOutline([])).toEqual([])
  })
})

describe('commitOutlineMove', () => {
  it('moves a stored section in one list and does not mint ids', () => {
    const picture = 'https://images.example/cat.jpg'
    const items = [
      row({
        line: 'Bee', sectionId: 'sec-b', exercise: 'Bee', choices: ['b'], answer: 'b',
        imageUrl: picture, accepted: true, verification: 'checked', bank: 'bee', warning: 'Look',
      }),
      row({ line: 'Aye', sectionId: 'sec-a', exercise: 'Aye', held: true }),
    ]
    const next = commitOutlineMove(items, { type: 'section', from: 0, to: 1 }, () => { throw new Error('mint') })
    expect(next?.map((item) => item.line)).toEqual(['Aye', 'Bee'])
    expect(next?.map((item) => item.sectionId)).toEqual(['sec-a', 'sec-b'])
    expect(next?.[1]).toMatchObject({
      choices: ['b'], answer: 'b', imageUrl: picture, accepted: true, bank: 'bee', warning: 'Look',
    })
    expect(next?.[1].choices).not.toBe(items[0].choices)
    expect(next?.[0].held).toBe(true)
    expect(items.map((item) => item.line)).toEqual(['Bee', 'Aye'])
  })

  it('moves a question inside its section and gives each legacy group one id', () => {
    let n = 0
    const items = [
      row({ line: 'Gap one', activity: 'gap', exercise: 'Gaps' }),
      row({ line: 'Ask', activity: 'question', exercise: 'Questions' }),
      row({ line: 'Gap two', activity: 'gap', exercise: 'Gaps' }),
    ]
    const gaps = buildOutline(items).find((section) => section.name === 'Gaps')
    const next = commitOutlineMove(items, { type: 'question', sectionId: gaps?.id ?? '', from: 0, to: 1 }, () => `sec-${++n}`)
    expect(n).toBe(2)
    expect(next?.map((item) => item.line)).toEqual(['Gap two', 'Gap one', 'Ask'])
    expect(next?.map((item) => item.sectionId)).toEqual(['sec-1', 'sec-1', 'sec-2'])
  })

  it('does not commit a no-op, an unknown section, or a move past the ends', () => {
    const items = [row({ line: 'Only', sectionId: 'only', exercise: 'Only' })]
    expect(commitOutlineMove(items, { type: 'section', from: 0, to: 0 })).toBeNull()
    expect(commitOutlineMove(items, { type: 'section', from: 0, to: 2 })).toBeNull()
    expect(commitOutlineMove(items, { type: 'question', sectionId: 'missing', from: 0, to: 1 })).toBeNull()
    expect(commitOutlineMove(items, { type: 'question', sectionId: 'only', from: 0, to: 1 })).toBeNull()
    expect(commitOutlineMove([], { type: 'section', from: 0, to: 1 })).toBeNull()
  })

  it('rejects a question drop onto another section', () => {
    expect(outlineMoveFromDrop(drop({
      type: 'row',
      source: { index: 0, droppableId: `${OUTLINE_ROW_PREFIX}a` },
      destination: { index: 0, droppableId: `${OUTLINE_ROW_PREFIX}b` },
    }))).toBeNull()
    expect(outlineMoveFromDrop(drop({
      type: 'row',
      source: { index: 0, droppableId: `${OUTLINE_ROW_PREFIX}a` },
      destination: { index: 1, droppableId: `${OUTLINE_ROW_PREFIX}a` },
    }))).toEqual({ type: 'question', sectionId: 'a', from: 0, to: 1 })
    expect(outlineMoveFromDrop(drop({
      type: 'section',
      source: { index: 1, droppableId: OUTLINE_SECTION_LIST },
      destination: { index: 0, droppableId: OUTLINE_SECTION_LIST },
    }))).toEqual({ type: 'section', from: 1, to: 0 })
    expect(outlineMoveFromDrop(drop({
      type: 'section',
      source: { index: 0, droppableId: OUTLINE_SECTION_LIST },
      destination: null,
    }))).toBeNull()
  })
})

describe('WorksheetOutline', () => {
  function renderOutline(overrides: Partial<React.ComponentProps<typeof WorksheetOutline>> = {}) {
    return renderToStaticMarkup(React.createElement(WorksheetOutline, {
      items: sheet,
      selectedIndex: 1,
      onSelect: () => undefined,
      onChange: () => undefined,
      onAdd: () => undefined,
      disabled: false,
      pages: { 0: 1, 1: 1, 3: 2 },
      ...overrides,
    }))
  }

  it('fills the outline sidebar with selection, counts, pages, and add', () => {
    const html = renderOutline()
    expect(html).toMatch(/<nav[^>]+\bw-full\b/)
    expect(html).toContain('aria-label="A. First, 1 accepted, 1 to review"')
    expect(html).toContain('aria-current="true"')
    expect(html).toContain('Question 2 in A. First, needs review, Second question')
    expect(html).toContain('Page 1')
    expect(html).toContain('Page 2')
    expect(html.indexOf('Page 2')).toBeGreaterThan(html.indexOf('A. First'))
    expect(html.indexOf('Page 2')).toBeLessThan(html.indexOf('B. Last'))
    const crossed = renderOutline({
      items: [
        row({ line: 'Stays on one', sectionId: 's', exercise: 'Write' }),
        row({ line: 'Starts page two', sectionId: 's', exercise: 'Write' }),
      ],
      pages: { 0: 1, 1: 2 },
      selectedIndex: null,
    })
    expect(crossed.indexOf('Page 2')).toBeGreaterThan(crossed.indexOf('Stays on one'))
    expect(crossed.indexOf('Page 2')).toBeLessThan(crossed.indexOf('Starts page two'))
    expect(html).not.toContain('p. ')
    expect(html).toContain('Off page')
    expect(html).toContain('Add section')
    expect(html).toContain('Collapse A. First')
    expect(html).not.toContain('role="dialog"')
    expect(html).not.toContain('>Apply<')
    expect(markedDisabled(buttonWith(html, 'Move section A. First up'))).toBe(true)
    expect(markedDisabled(buttonWith(html, 'Move section B. Last up'))).toBe(false)
    expect(html).toContain('data-current="true"')
  })

  it('omits add and page labels when those props are absent', () => {
    const html = renderOutline({ onAdd: undefined, pages: undefined, selectedIndex: null })
    expect(html).not.toContain('Add section')
    expect(html).not.toContain('p. ')
    expect(html).not.toContain('aria-current')
  })

  it('disables adding when disabled, and shows an empty sheet', () => {
    const html = renderOutline({ disabled: true, items: [] })
    const add = html.match(/<button\b[^>]*>/)?.[0] ?? ''
    expect(markedDisabled(add)).toBe(true)
    expect(html).toContain('No sections yet')
  })
})
