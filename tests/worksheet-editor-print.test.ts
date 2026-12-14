import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.mock('@/components/lesson/WorksheetImagePicker', () => ({
  default: (props: { query: string; imageUrl?: string | null; disabled?: boolean }) =>
    React.createElement('button', {
      type: 'button',
      'data-picker-query': props.query,
      'data-picker-image': props.imageUrl ?? '',
      'data-picker-disabled': props.disabled ? 'yes' : 'no',
    }, 'Image'),
}))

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

describe('worksheet paper print markup', () => {
  it('prints the picture and the example, and keeps the picker, check, and warning off the page', () => {
    const html = renderToStaticMarkup(
      React.createElement(WorksheetPaper, {
        title: 'Animals',
        items: [item],
        withKey: true,
        onChange: () => undefined,
      })
    )
    const image = html.match(/<img[^>]*>/)?.[0] ?? ''
    expect(image).toContain('https://images.example/cat.jpg')
    expect(image).not.toContain('no-print')
    expect(html).toContain('worksheet-example-answer')
    expect(html).toContain('data-picker-query="sat"')
    expect(html).toContain('Needs a teacher check')
    expect(html).toContain('A student-style check answered')
    const pickerAt = html.indexOf('data-picker-query')
    const warningAt = html.indexOf('A student-style check answered')
    const statusAt = html.indexOf('Needs a teacher check')
    expect(html.lastIndexOf('no-print', pickerAt)).toBeGreaterThan(html.indexOf('worksheet-photo'))
    expect(html.lastIndexOf('no-print', warningAt)).toBeGreaterThan(-1)
    expect(html.lastIndexOf('no-print', statusAt)).toBeGreaterThan(-1)
    expect(html).toContain('Answer key')
    expect(html).toContain('>sat<')
  })
})
