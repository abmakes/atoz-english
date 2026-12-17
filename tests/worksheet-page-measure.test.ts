import React from 'react'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

import WorksheetPaper from '@/components/lesson/WorksheetPaper'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { worksheetFont } from '@/lib/lesson/worksheet-fonts'
import {
  pageHeightForWidth,
  pagesSignature,
  paginateBlocks,
  readSectionStyle,
  sectionPaperVars,
  worksheetPageSlices,
} from '@/lib/lesson/worksheet-page-measure'

const item: WorksheetItem = {
  line: 'The cat ______ on the mat.',
  choices: [],
  activity: 'gap',
  exercise: 'Pets',
  answer: 'sat',
  sectionId: 'pets',
}

function row(overrides: Record<string, unknown> = {}): WorksheetItem {
  return { ...item, ...overrides } as WorksheetItem
}

function tagStyle(html: string, marker: string): string {
  const at = html.indexOf(marker)
  const start = html.lastIndexOf('<', at)
  const end = html.indexOf('>', at)
  return html.slice(start, end + 1).match(/style="([^"]*)"/)?.[1] ?? ''
}

describe('worksheet page measure', () => {
  it('numbers original indexes from page 1 and scales the A4 column to the preview width', () => {
    expect(pageHeightForWidth(190)).toBe(269)
    expect(pageHeightForWidth(95)).toBe(134.5)
    const estimate = paginateBlocks([
      { index: 4, height: 30, top: 0 },
      { index: 9, height: 30, top: 30 },
    ], 269)
    expect(estimate.reliable).toBe(true)
    expect(estimate.pages).toEqual({ 4: 1, 9: 1 })
    expect(estimate.marks).toEqual([])
    expect(pagesSignature(estimate.pages)).toBe('4:1|9:1')
  })

  it('keeps a heading with its question when the pair starts the next page', () => {
    const estimate = paginateBlocks([
      { index: 1, height: 180, top: 0 },
      { height: 40, top: 180, keepWithNext: true },
      { index: 2, height: 50, top: 220 },
    ], 250)
    expect(estimate.pages).toEqual({ 1: 1, 2: 2 })
    expect(estimate.marks).toEqual([{ page: 2, top: 180 }])
  })

  it('starts the answer key on a new page without gluing the previous heading to it', () => {
    const estimate = paginateBlocks([
      { index: 0, height: 100, top: 0 },
      { height: 50, top: 100, keepWithNext: true },
      { height: 80, top: 150, breakBefore: true },
    ], 220)
    expect(estimate.pages).toEqual({ 0: 1 })
    expect(estimate.marks.map((mark) => mark.page)).toEqual([2])
    const tall = paginateBlocks([
      { index: 0, height: 400, top: 0 },
      { index: 7, height: 20, top: 400 },
    ], 269)
    expect(tall.pages).toEqual({ 0: 1, 7: 2 })
  })

  it('rejects a column that cannot be measured', () => {
    expect(pageHeightForWidth(0)).toBe(0)
    expect(pageHeightForWidth(Number.NaN)).toBe(0)
    for (const estimate of [
      paginateBlocks([{ index: 0, height: 10, top: 0 }], 0),
      paginateBlocks([{ index: 0, height: Number.NaN, top: 0 }], 100),
      paginateBlocks([{ index: 0, height: -1, top: 0 }], 100),
      paginateBlocks([{ index: 1.5, height: 10, top: 0 }], 100),
      paginateBlocks([{ index: 0, height: 10, top: Number.POSITIVE_INFINITY }], 100),
    ]) {
      expect(estimate).toEqual({ pages: {}, marks: [], reliable: false })
    }
  })

  it('turns on only the section fields that are set, using the worksheet font stack', () => {
    expect(readSectionStyle(null)).toBeUndefined()
    expect(readSectionStyle({ sectionStyle: { headingFont: '  ', alignment: 'justify', lineSpacing: 9, bodySize: 0 } })).toBeUndefined()
    expect(readSectionStyle({ sectionStyle: { bodySize: 12, alignment: 'center', questionSpacing: 'spacious' } })).toEqual({
      bodySize: 12, alignment: 'center', questionSpacing: 'spacious',
    })
    const vars = sectionPaperVars({ headingFont: 'Poppins', alignment: 'right', questionSpacing: 'compact', lineSpacing: 1.5 })
    expect(vars).toEqual({
      '--ws-heading': worksheetFont('Poppins'),
      '--ws-align': 'right',
      '--ws-bank': 'flex-end',
      '--ws-line': '1.5',
      '--ws-qspace': '0.4mm',
    })
    expect(sectionPaperVars({})).toBeUndefined()
    expect(sectionPaperVars({ sectionSpacing: 'compact', pictureRadius: 12 })).toEqual({
      '--ws-section-above': '4px',
      '--ws-section-below': '2px',
      '--ws-picture-radius': '12px',
    })
    expect(sectionPaperVars({ sectionSpacing: 'spacious' })).toEqual({
      '--ws-section-above': '16px',
      '--ws-section-below': '8px',
    })
  })

  it('starts a new PDF page at each mark and keeps a slice within one page', () => {
    expect(worksheetPageSlices(800, [500], 700)).toEqual([
      { top: 0, height: 500 },
      { top: 500, height: 300 },
    ])
    expect(worksheetPageSlices(900, [], 400)).toEqual([
      { top: 0, height: 400 },
      { top: 400, height: 400 },
      { top: 800, height: 100 },
    ])
  })
})

describe('worksheet paper selection and section style', () => {
  it('marks the heading or the question that is selected and leaves the other plain', () => {
    const items = [row(), row({ line: 'The dog ______ too.', answer: 'sat' })]
    const section = renderToStaticMarkup(React.createElement(WorksheetPaper, {
      title: 'Animals', items, withKey: false, onChange: () => undefined,
      selectedIndex: 0, selectionKind: 'section', onSelect: () => undefined,
    }))
    expect(section.match(/class="worksheet-section-head[^"]*"/)?.[0]).toContain('is-selected')
    expect(section.match(/class="worksheet-item [^"]*"/)?.[0]).not.toContain('is-selected')
    expect(section).toContain('aria-pressed="true"')
    expect(section).toContain('ws-row-tools')

    const question = renderToStaticMarkup(React.createElement(WorksheetPaper, {
      title: 'Animals', items, withKey: false, onChange: () => undefined,
      selectedIndex: 0, selectionKind: 'question', onSelect: () => undefined,
    }))
    expect(question.match(/class="worksheet-item [^"]*"/)?.[0]).toContain('is-selected')
    expect(question.match(/class="worksheet-section-head[^"]*"/)?.[0]).not.toContain('is-selected')
    expect(question).toContain('aria-current="true"')
  })

  it('applies the first row style to the section and its key, and does not print page controls', () => {
    const html = renderToStaticMarkup(React.createElement(WorksheetPaper, {
      title: 'Animals',
      withKey: true,
      onChange: () => undefined,
      items: [
        row({ sectionStyle: { headingFont: 'Poppins', bodySize: 12, alignment: 'center' } }),
        row({ line: 'A bird ______.', answer: 'flew', sectionStyle: { headingFont: 'Montserrat', bodySize: 10 } }),
      ],
    }))
    const exercise = tagStyle(html, 'worksheet-exercise')
    const key = tagStyle(html, 'worksheet-key-group')
    expect(exercise).toContain('Poppins')
    expect(exercise).toContain('--ws-body-size:12pt')
    expect(exercise).toContain('--ws-align:center')
    expect(exercise).not.toContain('--ws-heading-size')
    expect(exercise).not.toContain('--ws-body:')
    expect(key).toContain('Poppins')
    expect(key).toContain('--ws-body-size:12pt')
    expect(html).not.toContain('Montserrat')
    expect(html).not.toContain('Est. p.')
    expect(html).not.toContain('worksheet-page-break')
    expect(html).not.toContain('>Print<')
    expect(html).toContain('>flew<')
    expect(html).toContain('Answer key')
  })
})
