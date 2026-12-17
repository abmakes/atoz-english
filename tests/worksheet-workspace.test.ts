import { describe, expect, it } from 'vitest'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { acceptAll, duplicateSection, formatSections, updateSectionText } from '@/lib/lesson/worksheet-workspace'
import { applyItemPatch, canPrint, normalizeStoredItems, recordEdit, undoEdit, unresolvedCount } from '@/lib/lesson/worksheet-editor'
import { groupExercises } from '@/lib/lesson/worksheet-order'

const items: WorksheetItem[] = [
  { line: 'A', choices: [], verification: 'checked', accepted: true },
  { line: 'B', choices: [], verification: 'review', warning: 'Check B', answer: 'Yes' },
  { line: 'C', choices: [], verification: 'unchecked', imageUrl: '/cat.webp' },
  { line: 'D', choices: [], verification: 'open', sectionId: 'd' },
  { line: 'E', choices: [], verification: 'review', held: true },
  { line: 'F', choices: [], example: true },
]

describe('worksheet workspace', () => {
  it('accepts every printable line in one undo step and preserves checks, examples and exclusions', () => {
    const next = acceptAll(items)
    expect(next.map(row => !!row.accepted)).toEqual([true, true, true, true, false, true])
    expect(next[4]).toBe(items[4])
    expect(next[1]).toMatchObject({ warning: 'Check B', verification: 'review', answer: 'Yes' })
    expect(next[2].imageUrl).toBe('/cat.webp')
    expect(next[5].example).toBe(true)
    expect(unresolvedCount(next)).toBe(0)
    expect(canPrint(normalizeStoredItems(next), false)).toBe(true)
    expect(acceptAll(next)).toBe(next)
    const history = recordEdit({ past: [], present: items }, next)
    expect(history.past).toHaveLength(1)
    expect(undoEdit(history).present).toEqual(items)
    expect(items[1].accepted).toBeUndefined()
    expect(applyItemPatch(next[1], { line: 'New' }).accepted).toBeUndefined()
    expect(unresolvedCount(items)).toBe(2)
  })
  it('does nothing to empty or excluded sheets', () => {
    for (const rows of [[], [items[4]]]) expect(acceptAll(rows)).toBe(rows)
  })
  it('applies and resets selected styles independently of acceptance and other sections', () => {
    const styled = formatSections(items, 1, { alignment: 'right' })
    expect(styled[0]).toMatchObject({ accepted: true, sectionStyle: { alignment: 'right' } })
    expect(styled[3]).toBe(items[3])
    const all = formatSections(styled, null, { lineSpacing: 1.5 })
    expect(all[0].sectionStyle).toEqual({ alignment: 'right', lineSpacing: 1.5 })
    expect(all[3].sectionStyle).toEqual({ lineSpacing: 1.5 })
    expect(formatSections(all, null, null)).toEqual(items)
  })
  it('keeps a section picture when typography is reset and drops a cleared picture', () => {
    const pictured = formatSections(items, 1, { pictureUrl: '/boat.webp', pictureSize: 'third', pictureSide: 'left', alignment: 'center' })
    expect(pictured[0].sectionStyle).toEqual({
      pictureUrl: '/boat.webp', pictureSize: 'third', pictureSide: 'left', alignment: 'center',
    })
    expect(pictured[3]).toBe(items[3])
    const reset = formatSections(pictured, null, null)
    expect(reset[0].sectionStyle).toEqual({ pictureUrl: '/boat.webp', pictureSize: 'third', pictureSide: 'left' })
    expect(formatSections(reset, 1, { pictureUrl: '' })[0].sectionStyle).toBeUndefined()
  })
  it('duplicates a section after the original and enforces capacity without changing the source', () => {
    const copy = duplicateSection(items, 0, 20)!
    const groups = groupExercises(copy.items)
    expect(groups).toHaveLength(3)
    expect(groups[0].id).not.toBe(groups[1].id)
    expect(copy.items[0].accepted).toBe(true)
    expect(copy.items[copy.first].accepted).toBeUndefined()
    expect(copy.items[copy.first].line).toBe(items[0].line)
    expect(duplicateSection(items, 0, 6)).toBeNull()
  })
  it('renames a section without merging it with an adjacent one', () => {
    const rows = items.slice(0,2).map(row => ({ ...row, exercise: row.line }))
    expect(groupExercises(updateSectionText(rows, 0, 'exercise', 'B')).map(group => group.title)).toEqual(['B','B'])
  })
})
