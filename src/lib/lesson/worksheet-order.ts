import type { WorksheetActivity, WorksheetItem } from '@/lib/lesson/assess'
import { EXERCISE_ORDER, EXERCISE_TITLE, exerciseInstruction } from '@/lib/lesson/worksheet-practice'

export const SECTION_ID_MAX = 80

export interface ExerciseGroup {
  id: string
  title: string
  activity: WorksheetActivity
  instruction: string
  items: { item: WorksheetItem; index: number }[]
}

/** Same inference as the printed worksheet when a row has no activity. */
function activityOf(item: WorksheetItem): WorksheetActivity {
  if (item.activity) return item.activity
  if (item.line.includes('______')) return 'gap'
  if (item.choices.length > 0) return 'choice'
  if (item.line.trim().endsWith('?')) return 'question'
  return 'practice'
}

function titleOf(item: WorksheetItem, activity: WorksheetActivity): string {
  if (item.exercise) return item.exercise
  if (activity in EXERCISE_TITLE) return EXERCISE_TITLE[activity as keyof typeof EXERCISE_TITLE]
  return activity
}

function instructionOf(item: WorksheetItem, activity: WorksheetActivity): string {
  return item.instruction || exerciseInstruction(activity)
}

export function readSectionId(item: WorksheetItem): string | undefined {
  const value = (item as { sectionId?: unknown }).sectionId
  if (typeof value !== 'string' || value.length > SECTION_ID_MAX || value.trim().length === 0) return undefined
  return value
}

function persistedSectionId(group: ExerciseGroup): string | undefined {
  if (group.items.length === 0) return undefined
  const ids = group.items.map((entry) => readSectionId(entry.item))
  const first = ids[0]
  if (!first || ids.some((id) => id !== first)) return undefined
  return first
}

/** Ids produced for unsaved legacy groups. A stored section may use the same shape and must win. */
function isSyntheticLegacyId(id: string): boolean {
  return /^legacy:\d+$/.test(id)
}

function mintedId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const id = raw.trim().slice(0, SECTION_ID_MAX)
  return id || undefined
}

function mintSectionId(used: Set<string>, createId: () => string): string {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const id = mintedId(createId())
    if (id && !used.has(id)) return id
  }
  let n = 1
  let id = `section-${n}`
  while (used.has(id)) {
    n += 1
    id = `section-${n}`
  }
  return id
}

export function createSectionId(): string {
  return crypto.randomUUID()
}

/**
 * Legacy rows (no usable sectionId) sort and merge like the printed paper.
 * Rows that already have a sectionId stay in stored order after those groups,
 * and the same title can exist twice when the ids differ.
 */
export function groupExercises(items: WorksheetItem[]): ExerciseGroup[] {
  const legacy: ExerciseGroup['items'] = []
  const sectionOrder: string[] = []
  const sectionItems = new Map<string, ExerciseGroup['items']>()

  items.forEach((item, index) => {
    const entry = { item, index }
    const sectionId = readSectionId(item)
    if (!sectionId) {
      legacy.push(entry)
      return
    }
    const list = sectionItems.get(sectionId)
    if (list) list.push(entry)
    else {
      sectionOrder.push(sectionId)
      sectionItems.set(sectionId, [entry])
    }
  })

  const ordered = legacy.slice().sort(
    (a, b) => (EXERCISE_ORDER[activityOf(a.item)] ?? 9) - (EXERCISE_ORDER[activityOf(b.item)] ?? 9),
  )
  const groups: ExerciseGroup[] = []
  for (const entry of ordered) {
    const activity = activityOf(entry.item)
    const title = titleOf(entry.item, activity)
    const last = groups[groups.length - 1]
    if (last && last.title === title) last.items.push(entry)
    else {
      groups.push({
        id: `legacy:${entry.index}`,
        title,
        activity,
        instruction: instructionOf(entry.item, activity),
        items: [entry],
      })
    }
  }

  for (const id of sectionOrder) {
    const entries = sectionItems.get(id) ?? []
    const activity = activityOf(entries[0].item)
    groups.push({
      id,
      title: titleOf(entries[0].item, activity),
      activity,
      instruction: instructionOf(entries[0].item, activity),
      items: entries,
    })
  }
  return groups
}

export function assignSectionIds(groups: readonly ExerciseGroup[], createId: () => string = createSectionId): ExerciseGroup[] {
  const reserved = new Set<string>()
  for (const group of groups) {
    const stored = persistedSectionId(group)
    if (stored) reserved.add(stored)
  }
  const seen = new Set<string>()
  return groups.map((group) => {
    const stored = persistedSectionId(group)
    let id = stored
    if (!id && isValidDraftId(group.id, reserved)) id = group.id
    if (!id || seen.has(id)) id = mintSectionId(new Set([...reserved, ...seen]), createId)
    seen.add(id)
    reserved.add(id)
    return { ...group, id, items: group.items.map((entry) => ({ ...entry })) }
  })
}

function isValidDraftId(id: string, reserved: Set<string>): boolean {
  return id.length > 0 && id.length <= SECTION_ID_MAX && id.trim().length > 0 && !isSyntheticLegacyId(id) && !reserved.has(id)
}

export function moveWithin<T>(list: readonly T[], from: number, to: number): T[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return list as T[]
  }
  const next = list.slice()
  const moved = next.splice(from, 1)[0]
  if (moved === undefined) return list as T[]
  next.splice(to, 0, moved)
  return next
}

function copyWithSection(item: WorksheetItem, sectionId: string): WorksheetItem {
  const copy = { ...item, choices: Array.isArray(item.choices) ? [...item.choices] : item.choices }
  return Object.assign(copy, { sectionId })
}

/** Flatten the draft into one sheet. Each section receives one stable id. */
export function applyWorksheetOrder(groups: readonly ExerciseGroup[], createId: () => string = createSectionId): WorksheetItem[] {
  return assignSectionIds(groups, createId).flatMap((group) => group.items.map(({ item }) => copyWithSection(item, group.id)))
}
