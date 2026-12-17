import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import WorksheetToolbar from '@/components/lesson/WorksheetToolbar'

function toolbar(override: Partial<ComponentProps<typeof WorksheetToolbar>>) {
  const noop = () => {}
  return renderToStaticMarkup(createElement(WorksheetToolbar, {
    items: [{ line: 'Review this.', choices: [], verification: 'review' }],
    preview: false, onPreview: noop, onChange: noop, disabled: false, printDisabled: false,
    onPrint: noop, onDownload: noop, docxEnabled: false, onReview: noop, outline: true, tools: true, toggleOutline: noop,
    toggleTools: noop, children: null, ...override,
  }))
}

describe('bulk approval in the shared worksheet toolbar', () => {
  it('puts one bulk action next to the count, outside the printable worksheet', () => {
    const html = toolbar({})
    expect(html.match(/Accept all/g)).toHaveLength(1)
    expect(html).toContain('0 of 1 accepted')
    expect(html).toContain('ws-toolbar no-print')
    expect(html).not.toMatch(/ws-accept-all[^>]*disabled/)
    expect(toolbar({ preview: true })).not.toContain('Accept all')
  })
  it('allows a pending text edit to commit and be accepted in one click', () => {
    const edited = toolbar({ items: [{ line: 'A', choices: [], accepted: true }], editing: true })
    expect(edited).not.toMatch(/ws-accept-all[^>]*disabled/)
    expect(toolbar({ items: [], editing: true })).toMatch(/ws-accept-all[^>]*disabled/)
  })
  it('disables bulk acceptance while busy, on an empty worksheet or when all printable rows are accepted', () => {
    const complete = toolbar({ items: [
      { line: 'Done.', choices: [], accepted: true, verification: 'review' },
      { line: 'Excluded.', choices: [], held: true, verification: 'unchecked' },
    ] })
    expect(complete).toContain('1 of 1 accepted')
    expect(complete).not.toContain('Review next')
    for (const html of [complete, toolbar({ items: [] }), toolbar({ disabled: true })]) {
      expect(html).toMatch(/ws-accept-all[^>]*disabled/)
    }
  })
})
