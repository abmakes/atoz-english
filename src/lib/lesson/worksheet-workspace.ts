import type { WorksheetItem } from './assess'
import { readWorksheetSectionStyle, type WorksheetSectionStyle } from './worksheet-style'
import { applyWorksheetOrder, groupExercises } from './worksheet-order'

const PICTURE_KEYS = ['pictureUrl', 'pictureSize', 'pictureSide', 'pictureAlign', 'pictureRadius'] as const

/** Resetting typography keeps the section illustration. */
function pictureStyle(style: WorksheetSectionStyle | undefined): WorksheetSectionStyle | undefined {
  if (!style?.pictureUrl) return undefined
  return readWorksheetSectionStyle({
    pictureUrl: style.pictureUrl,
    pictureSize: style.pictureSize,
    pictureSide: style.pictureSide,
    pictureAlign: style.pictureAlign,
    pictureRadius: style.pictureRadius,
  })
}

function mergeSectionStyle(
  current: WorksheetSectionStyle | undefined,
  patch: WorksheetSectionStyle,
): WorksheetSectionStyle | undefined {
  const next: WorksheetSectionStyle = { ...current, ...patch }
  if ('pictureUrl' in patch && !patch.pictureUrl?.trim()) {
    for (const key of PICTURE_KEYS) delete next[key]
  }
  return readWorksheetSectionStyle(next)
}

/** A teacher's sign-off leaves the solver's verdict intact. One call is one undo step. */
export function acceptAll(items: WorksheetItem[]): WorksheetItem[] {
  if (!items.some(row => !row.held && !row.accepted)) return items
  return items.map(row => row.held || row.accepted ? row : { ...row, accepted: true })
}

export function formatSections(items: WorksheetItem[], sectionIndex: number | null, patch: WorksheetSectionStyle | null) {
  const group = sectionIndex === null ? null : groupExercises(items).find(g => g.items.some(entry => entry.index === sectionIndex))
  const targets = new Set(group?.items.map(entry => entry.index))
  return items.map((row, i) => {
    if (sectionIndex !== null && !targets.has(i)) return row
    const copy = { ...row }
    const style = patch
      ? mergeSectionStyle(row.sectionStyle, patch)
      : pictureStyle(row.sectionStyle)
    if (style && Object.keys(style).length > 0) copy.sectionStyle = style
    else delete copy.sectionStyle
    return copy
  })
}

/** Assign stable group ids before renaming to keep same-titled exercises separate. */
export function updateSectionText(items: WorksheetItem[], index: number, field: 'exercise' | 'instruction', value: string) {
  const groups = groupExercises(items)
  const target = groups.find(group => group.items.some(entry => entry.index === index))
  if (!target || !value.trim()) return items
  return applyWorksheetOrder(groups.map(group => group !== target ? group : {
    ...group,
    items: group.items.map(entry => ({ ...entry, item: { ...entry.item, [field]: value.trim() } })),
  }))
}

/** Duplicate after the selected group, giving its questions a fresh teacher review. */
export function duplicateSection(items: WorksheetItem[], index: number, limit: number) {
  const groups = groupExercises(items)
  const position = groups.findIndex(group => group.items.some(entry => entry.index === index))
  const group = groups[position]
  if (!group || items.length + group.items.length > limit) return null
  const first = groups.slice(0, position + 1).reduce((total, g) => total + g.items.length, 0)
  const copies = group.items.map(entry => {
    const item = { ...entry.item }
    delete item.sectionId
    delete item.accepted
    return { ...entry, item }
  })
  groups.splice(position + 1, 0, { ...group, id: '', items: copies })
  return { first, items: applyWorksheetOrder(groups) }
}
