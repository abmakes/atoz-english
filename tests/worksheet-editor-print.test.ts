import React from 'react'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

import WorksheetPaper from '@/components/lesson/WorksheetPaper'
import type { WorksheetItem } from '@/lib/lesson/assess'

const item: WorksheetItem = {
  line: 'The cat ______ on the mat.',
  choices: [],
  activity: 'gap',
  answer: 'sat',
  example: true,
  imageUrl: 'https://images.example/cat.jpg',
  verification: 'review',
  warning: 'A student-style check answered "sit".',
}

function renderPaper(overrides: Partial<React.ComponentProps<typeof WorksheetPaper>> = {}) {
  return renderToStaticMarkup(React.createElement(WorksheetPaper, {
    title: 'Animals', items: [item], withKey: false, onChange: () => undefined, ...overrides,
  }))
}

describe('worksheet paper print markup', () => {
  it('keeps the photo and worked example on paper, with the picker and key editor behind the row controls', () => {
    const html = renderPaper({ withKey: true })
    const image = html.match(/<img[^>]*>/)?.[0] ?? ''
    expect(image).toContain('https://images.example/cat.jpg')
    expect(image).not.toContain('no-print')
    expect(html).toContain('worksheet-example-answer')
    expect(html).toContain('ws-row-tools')
    expect(html).toMatch(/class="[^"]*(?:ws-row-tools[^"]*no-print|no-print[^"]*ws-row-tools)/)
    expect(html).not.toContain('Add the answer key')
    expect(html).not.toContain('Replace image')
    expect(html).not.toContain('worksheet-key')
    expect(html).toMatch(/class="worksheet-example-answer">\s*sat<\/span>/)
  })

  it('shows only student-facing content in preview, without controls, answers or held questions', () => {
    const html = renderPaper({ preview: true, items: [
      { ...item, example: false, accepted: true }, { ...item, line: 'Hidden row', held: true },
    ] })
    expect(html).toContain('The cat')
    expect(html).toContain('worksheet-blank')
    expect(html).toContain('Made with PlaytoZ')
    for (const text of ['Hidden row', '<button', 'student-style', 'Answer key', 'sat', 'ws-row-tools']) {
      expect(html).not.toContain(text)
    }
  })

  it('applies teacher typography to questions and the key, and limits signature rendering to paid accounts', () => {
    const style = { bodyFont: 'Source Serif 4', headingFont: 'Poppins', bodySize: 12, headingSize: 18, signature: 'Teacher <Minh>' } as const
    const free = renderPaper({ style })
    expect(free).toContain('Made with PlaytoZ')
    expect(free).not.toContain('Teacher')
    const paid = renderPaper({ style, canBrand: true, withKey: true })
    expect(paid).toContain('Teacher &lt;Minh&gt;')
    expect(paid).not.toContain('Made with PlaytoZ')
    expect(paid).toContain('Source Serif 4')
    expect(paid).toContain('Poppins')
    expect(paid).toContain('--ws-body-size:12pt')
    expect(paid).toContain('--ws-heading-size:18pt')
  })

  it('uses the new section order and numbering on both the paper and key', () => {
    const html = renderPaper({ withKey: true, items: [
      { ...item, exercise: 'C. First', example: false, sectionId: 'c', answer: 'One' },
      { ...item, exercise: 'B. Hidden', sectionId: 'hidden', held: true },
      { ...item, exercise: 'A. Last', example: false, sectionId: 'a', answer: 'Two' },
    ], preview: true })
    expect(html.match(/A\. First/g)).toHaveLength(2)
    expect(html.match(/B\. Last/g)).toHaveLength(2)
    expect(html).not.toContain('Hidden')
    expect(html.indexOf('>One<')).toBeLessThan(html.indexOf('>Two<'))
  })
})
