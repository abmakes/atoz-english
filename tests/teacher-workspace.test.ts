import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const root = path.resolve(__dirname, '..')
const css = readFileSync(path.join(root, 'src/styles/teacher-workspace.css'), 'utf8')
const page = readFileSync(path.join(root, 'src/app/tools/worksheet/page.tsx'), 'utf8')
const start = readFileSync(path.join(root, 'src/components/lesson/WorksheetStart.tsx'), 'utf8')

const bareControl = /(^|[\s>+~])(button|input|textarea|select|a|body|html|h1|h2|h3|svg|fieldset|summary|legend)(?=$|[\s.#:[>+~,])/

export function workspaceSelectors(source: string): string[] {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@import[^;]+;/g, '')
  const found: string[] = []
  const pattern = /([^{}]+)\{/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(stripped))) {
    const raw = match[1].trim()
    if (!raw || raw.startsWith('@')) continue
    found.push(raw)
  }
  return found
}

export function unscopedReasons(source: string): string[] {
  const reasons: string[] = []
  if (/@media\s+print/i.test(source)) reasons.push('print override')
  if (/\.worksheet\b/.test(source)) reasons.push('worksheet paper selector')
  for (const group of workspaceSelectors(source)) {
    for (const part of group.split(',')) {
      const selector = part.trim()
      if (!selector.startsWith('.teacher-workspace')) reasons.push(`unscoped: ${selector}`)
      if (bareControl.test(selector)) reasons.push(`bare control: ${selector}`)
    }
  }
  return reasons
}

describe('teacher workspace styles', () => {
  it('keeps the shared classes, palette, and type under .teacher-workspace', () => {
    expect(css.startsWith('@import "@fontsource-variable/inter";')).toBe(true)
    expect(css).toContain('transparent')
    expect(css).toContain('#e2e8f0')
    expect(css).toContain('#114257')
    expect(css).toContain('#6d28d9')
    expect(css).toContain('"Inter Variable"')
    expect(css).toContain('"Grandstander"')
    for (const name of ['.tw-page', '.tw-title', '.tw-card', '.tw-action']) {
      expect(css).toContain(`.teacher-workspace ${name}`)
    }
    expect(unscopedReasons(css)).toEqual([])
  })

  it('allows a scoped media query and rejects a selector that misses the workspace root', () => {
    const scoped = '@media (min-width: 640px) { .teacher-workspace .tw-page { padding: 0; } }'
    expect(unscopedReasons(scoped)).toEqual([])
    expect(unscopedReasons('.teacher-workspace .tw-page, .tw-card { color: #0f172a; }')).toContain('unscoped: .tw-card')
  })

  it('rejects print, paper fonts, and bare button rules', () => {
    expect(unscopedReasons('@media print { .worksheet { font-family: "Comic Sans"; } button { color: red; } }')).toEqual(
      expect.arrayContaining(['print override', 'worksheet paper selector', 'bare control: button']),
    )
  })
})

describe('worksheet creation workspace', () => {
  it('uses the shared shell and keeps paste-first creation', () => {
    expect(page).toContain('WorkspacePage')
    expect(page).toContain('appearance="workspace"')
    expect(page).toContain('Make a worksheet')
    expect(page).toContain('Saved worksheets')
    expect(page).toContain('Generation reports')
    expect(page).toContain('My worksheets')
    expect(page).toContain('generateWithBilling')
    expect(page).not.toContain('Teacher tools')
    expect(start).toContain('id="worksheet-notes"')
    expect(start).toContain('Paste')
    expect(start).toContain('Upload')
    expect(start).toContain('readClipboardImage')
  })
})
