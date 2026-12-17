import {
  isRealPicture,
  readWorksheetVerification,
  type WorksheetItem,
  type WorksheetVerification,
} from '@/lib/lesson/assess'
import { readWorksheetSectionStyle } from '@/lib/lesson/worksheet-style'
import { QuestionType } from '@/types/question_types'

/** Class the print stylesheet already hides. Editor chrome uses this so a check, a warning, or the image picker is not printed. */
export const WORKSHEET_EDITOR_CHROME = 'no-print'

export type WorksheetSectionId = 'choice' | 'gap' | 'circle' | 'rewrite' | 'unjumble' | 'write' | 'long'

export type WorksheetItemPatch = Partial<Omit<WorksheetItem, 'imageUrl' | 'accepted'>> & {
  imageUrl?: string | null
}

type PrintGateItem = {
  verification?: unknown
  warning?: string
  accepted?: boolean
  held?: boolean
}

const UNDO_LIMIT = 30

export function verificationLabel(status: WorksheetVerification): string {
  if (status === 'checked') return 'Checked'
  if (status === 'review') return 'Needs a teacher check'
  if (status === 'unchecked') return 'Not checked'
  return 'Open answer'
}

/** A stored check wins. A warning with no mark still means a teacher should look. */
export function shownVerification(item: { verification?: unknown; warning?: string }): WorksheetVerification | null {
  const explicit = readWorksheetVerification(item.verification)
  if (explicit) return explicit
  if (item.warning?.trim()) return 'review'
  return null
}

/** Review and unchecked lines still need a teacher. Acceptance settles the line. Held lines are off the page. */
export function isUnresolved(item: PrintGateItem): boolean {
  if (item.accepted === true || item.held === true) return false
  const status = shownVerification(item)
  return status === 'review' || status === 'unchecked'
}

export function unresolvedCount(items: readonly PrintGateItem[]): number {
  return items.filter(isUnresolved).length
}

/** Older sheets have no check mark and can still be printed. Open answers are already decided. Acceptance settles a line, and a held line is left off the page. */
export function canPrint(items: readonly PrintGateItem[], acknowledged: boolean): boolean {
  return acknowledged || !items.some(isUnresolved)
}

/** Flip teacher acceptance. The solver mark and warning stay, so the next flip puts them back. */
export function toggleAcceptance(item: WorksheetItem): WorksheetItem {
  const next: WorksheetItem = { ...item, choices: [...item.choices] }
  if (next.accepted === true) delete next.accepted
  else next.accepted = true
  return next
}

function pictureOf(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed || undefined
}

function sameList(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

/**
 * A wording, key, choice, picture, or word-bank edit is no longer the checked row,
 * and it clears teacher acceptance. Holding the row or moving its section keeps acceptance.
 * Example and picture stay unless this patch replaces the picture.
 */
export function applyItemPatch(item: WorksheetItem, patch: WorksheetItemPatch): WorksheetItem {
  const next: WorksheetItem = { ...item, choices: patch.choices ? [...patch.choices] : [...item.choices] }
  if (patch.line !== undefined) next.line = patch.line
  if (patch.answer !== undefined) {
    const answer = patch.answer.trim()
    if (item.bank && item.bank === item.answer && patch.bank === undefined) next.bank = answer || undefined
    if (answer) next.answer = answer
    else delete next.answer
  }
  if (patch.imageUrl !== undefined) {
    const image = pictureOf(patch.imageUrl)
    if (image) next.imageUrl = image
    else delete next.imageUrl
  }
  if (patch.bank !== undefined) {
    const bank = patch.bank.trim()
    if (bank) next.bank = bank
    else delete next.bank
  }
  if (patch.questionId !== undefined) next.questionId = patch.questionId
  if (patch.activity !== undefined) next.activity = patch.activity
  if (patch.exercise !== undefined) next.exercise = patch.exercise
  if (patch.instruction !== undefined) next.instruction = patch.instruction
  if (patch.example !== undefined) next.example = patch.example
  if (patch.held !== undefined) next.held = patch.held
  if (patch.sectionId !== undefined) {
    const sectionId = patch.sectionId.trim().slice(0, 80)
    if (sectionId) next.sectionId = sectionId
    else delete next.sectionId
  }
  if (patch.sectionStyle !== undefined) {
    const sectionStyle = readWorksheetSectionStyle(patch.sectionStyle)
    if (sectionStyle) next.sectionStyle = sectionStyle
  }
  if (patch.task !== undefined) next.task = patch.task
  if (patch.warning !== undefined) {
    const warning = patch.warning.trim()
    if (warning) next.warning = warning
    else delete next.warning
  }
  if (patch.verification !== undefined) next.verification = patch.verification

  const changed =
    next.line !== item.line ||
    (next.answer ?? '') !== (item.answer ?? '') ||
    (next.imageUrl ?? '') !== (item.imageUrl ?? '') ||
    (next.bank ?? '') !== (item.bank ?? '') ||
    !sameList(next.choices, item.choices)

  if (changed || Boolean(next.example) !== Boolean(item.example)) delete next.accepted
  if (changed) {
    if (patch.verification === undefined) {
      next.verification = 'unchecked'
      if (patch.warning === undefined) delete next.warning
    }
  }
  return next
}

export function replacementSections(item: {
  activity?: string
  task?: string
  exercise?: string
  line: string
}): [WorksheetSectionId] {
  if (item.task === 'jumbled') return ['unjumble']
  if (item.task === 'cues') return ['write']
  if (item.activity === 'question') return ['long']
  if (item.activity === 'gap') return ['gap']
  if (item.activity === 'circle') return ['circle']
  if (item.activity === 'choice' || item.activity === 'matching') return ['choice']
  if (item.activity === 'rewrite' || item.activity === 'practice') {
    if (/put the words in order/i.test(item.exercise ?? '') || / \/ [.?!]$/.test(item.line.trim())) return ['unjumble']
    if (item.line.includes(' / ')) return ['write']
    if (item.activity === 'rewrite') return ['write']
  }
  if (/_{2,}|______/.test(item.line)) return ['gap']
  if (/\([^)]+\/[^)]+\)/.test(item.line)) return ['circle']
  if (/ \/ [.?!]$/.test(item.line.trim())) return ['unjumble']
  if (item.line.includes(' / ')) return ['write']
  if (item.line.trim().endsWith('?')) return ['long']
  if (/write the sentence/i.test(item.exercise ?? '')) return ['rewrite']
  if (item.activity === 'practice') return ['long']
  return ['choice']
}

export function grammarTags(grammar: string | undefined): string[] {
  return (grammar ?? '')
    .split(/[,;\n]/)
    .map((tag) => tag.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 12)
}

export function itemRetryBody(input: {
  item: WorksheetItem
  level: string
  title: string
  grammar?: string
  source?: string
}) {
  const correct = (input.item.answer || input.item.choices[0] || 'yes').slice(0, 4000)
  const answers = (input.item.choices.length > 0 ? input.item.choices : [correct, 'no'])
    .map((answer) => answer.slice(0, 200))
    .filter(Boolean)
    .slice(0, 8)
  return {
    target: 'worksheet' as const,
    scope: 'item' as const,
    sections: replacementSections(input.item),
    level: input.level,
    title: input.title.slice(0, 200),
    description: (input.grammar ?? '').slice(0, 500),
    grammar: grammarTags(input.grammar),
    sourceText: (input.source ?? '').slice(0, 4000),
    questions: [
      {
        id: input.item.questionId,
        question: input.item.line.slice(0, 500),
        answers: answers.length > 0 ? answers : ['yes', 'no'],
        correctAnswer: correct,
        type: QuestionType.MULTIPLE_CHOICE,
        imageUrl: input.item.imageUrl ?? null,
      },
    ],
  }
}

export function applyReplacement(
  row: WorksheetItem,
  fresh: {
    line: string
    choices?: string[]
    correctAnswer?: string
    warning?: string
    verification?: WorksheetVerification
    imageUrl?: string | null
    activity?: WorksheetItem['activity']
    exercise?: string
    instruction?: string
    bank?: string
    task?: 'jumbled' | 'cues'
  }
): WorksheetItem {
  const image = row.imageUrl || (isRealPicture(fresh.imageUrl) ? fresh.imageUrl : undefined)
  const check = readWorksheetVerification(fresh.verification) ?? (fresh.warning?.trim() ? 'review' : 'unchecked')
  const verification = image && check === 'checked' ? 'unchecked' : check
  const next: WorksheetItem = {
    ...row,
    line: fresh.line,
    choices: fresh.choices ? [...fresh.choices] : [...row.choices],
    verification,
    example: row.example,
    activity: fresh.activity ?? row.activity,
    exercise: row.exercise ?? fresh.exercise,
    instruction: row.instruction ?? fresh.instruction,
    bank: fresh.bank ?? (row.bank && row.bank === row.answer ? fresh.correctAnswer : undefined),
    task: fresh.task ?? row.task,
    held: row.held,
    questionId: row.questionId,
    ...(row.sectionId ? { sectionId: row.sectionId } : {}),
    ...(row.sectionStyle ? { sectionStyle: { ...row.sectionStyle } } : {}),
  }
  delete next.accepted
  const answer = fresh.correctAnswer?.trim()
  if (answer) next.answer = answer
  else delete next.answer
  const warning = fresh.warning?.trim()
  if (warning) next.warning = warning
  else delete next.warning
  if (image) next.imageUrl = image
  else delete next.imageUrl
  return next
}

export interface RowEditorState {
  status: WorksheetVerification | null
  statusLabel: string
  /** Printed picture. The picker is editor chrome and is not included. */
  printImage?: string
  picker: { query: string; imageUrl: string | null; disabled: boolean }
  key: string
}

export function rowEditorState(item: WorksheetItem, busy = false): RowEditorState {
  const status = shownVerification(item)
  return {
    status,
    statusLabel: status ? verificationLabel(status) : '',
    ...(isRealPicture(item.imageUrl) ? { printImage: item.imageUrl } : {}),
    picker: { query: item.answer ?? '', imageUrl: item.imageUrl ?? null, disabled: busy },
    key: item.answer ?? '',
  }
}

export interface UndoStack {
  past: WorksheetItem[][]
  present: WorksheetItem[]
}

export function cloneWorksheetItems(items: readonly WorksheetItem[]): WorksheetItem[] {
  return items.map((item) => ({
    ...item,
    choices: [...item.choices],
    ...(item.sectionStyle ? { sectionStyle: { ...item.sectionStyle } } : {}),
  }))
}

function sameItems(left: readonly WorksheetItem[], right: readonly WorksheetItem[]): boolean {
  return JSON.stringify(cloneWorksheetItems(left)) === JSON.stringify(cloneWorksheetItems(right))
}

export function recordEdit(stack: UndoStack, next: readonly WorksheetItem[]): UndoStack {
  const present = cloneWorksheetItems(next)
  if (sameItems(stack.present, present)) return stack
  return { past: [...stack.past, cloneWorksheetItems(stack.present)].slice(-UNDO_LIMIT), present }
}

export function undoEdit(stack: UndoStack): UndoStack {
  const previous = stack.past[stack.past.length - 1]
  if (!previous) return stack
  return { past: stack.past.slice(0, -1), present: cloneWorksheetItems(previous) }
}

export interface SaveClock {
  version: string | null
  saved: WorksheetItem[]
  draft: WorksheetItem[]
  sending: { items: WorksheetItem[]; version: string | null } | null
  conflict: boolean
  failed: boolean
}

export function loadSheet(items: readonly WorksheetItem[], version: string | null): SaveClock {
  const draft = cloneWorksheetItems(items)
  return { version, saved: cloneWorksheetItems(draft), draft, sending: null, conflict: false, failed: false }
}

export function changeDraft(clock: SaveClock, next: readonly WorksheetItem[]): SaveClock {
  return { ...clock, draft: cloneWorksheetItems(next) }
}

export function savePhase(clock: SaveClock): 'saving' | 'saved' | 'pending' | 'conflict' | 'error' {
  if (clock.conflict) return 'conflict'
  if (clock.failed) return 'error'
  if (clock.sending) return 'saving'
  if (!sameItems(clock.draft, clock.saved)) return 'pending'
  return 'saved'
}

export function takeSave(clock: SaveClock): {
  clock: SaveClock
  body: { items: WorksheetItem[]; updatedAt: string | null } | null
} {
  if (clock.conflict || clock.sending || sameItems(clock.draft, clock.saved)) return { clock, body: null }
  const items = cloneWorksheetItems(clock.draft)
  return {
    clock: { ...clock, sending: { items, version: clock.version }, failed: false },
    body: { items, updatedAt: clock.version },
  }
}

/** Ignore a response that is not for the save still in flight. Keep any newer draft. */
export function acceptSave(clock: SaveClock, sent: readonly WorksheetItem[], updatedAt: string): SaveClock {
  if (!clock.sending || !sameItems(clock.sending.items, sent)) return clock
  return { ...clock, version: updatedAt, saved: cloneWorksheetItems(sent), sending: null, conflict: false, failed: false }
}

export function rejectStale(clock: SaveClock): SaveClock {
  if (!clock.sending) return { ...clock, conflict: true }
  return { ...clock, sending: null, conflict: true, failed: false }
}

export function rejectFailed(clock: SaveClock): SaveClock {
  return { ...clock, sending: null, failed: true }
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim().slice(0, max)
  return trimmed || undefined
}

function isActivity(value: unknown): value is NonNullable<WorksheetItem['activity']> {
  return value === 'gap' || value === 'question' || value === 'choice' || value === 'rewrite' || value === 'circle' || value === 'matching' || value === 'practice'
}

/** Older rows stay readable. An unknown check mark is dropped instead of failing the sheet. */
export function normalizeStoredItems(value: unknown): WorksheetItem[] {
  const source = typeof value === 'string' ? safeJson(value) : value
  if (!Array.isArray(source)) return []
  const items: WorksheetItem[] = []
  for (const entry of source) {
    if (!entry || typeof entry !== 'object') continue
    const row = entry as Record<string, unknown>
    const line = text(row.line, 500)
    if (!line) continue
    const choices = Array.isArray(row.choices)
      ? row.choices.filter((choice): choice is string => typeof choice === 'string').map((choice) => choice.trim()).filter(Boolean).slice(0, 4)
      : []
    const verification = readWorksheetVerification(row.verification)
    const task = row.task === 'jumbled' || row.task === 'cues' ? row.task : undefined
    const image = text(row.imageUrl, 2000)
    const sectionStyle = readWorksheetSectionStyle(row.sectionStyle)
    items.push({
      line,
      choices,
      ...(text(row.questionId, 80) ? { questionId: text(row.questionId, 80) } : {}),
      ...(image ? { imageUrl: image } : {}),
      ...(isActivity(row.activity) ? { activity: row.activity } : {}),
      ...(text(row.exercise, 80) ? { exercise: text(row.exercise, 80) } : {}),
      ...(text(row.instruction, 200) ? { instruction: text(row.instruction, 200) } : {}),
      ...(text(row.bank, 60) ? { bank: text(row.bank, 60) } : {}),
      ...(row.example === true ? { example: true } : {}),
      ...(text(row.warning, 300) ? { warning: text(row.warning, 300) } : {}),
      ...(verification ? { verification } : {}),
      ...(task ? { task } : {}),
      ...(row.held === true ? { held: true } : {}),
      ...(row.accepted === true ? { accepted: true } : {}),
      ...(text(row.sectionId, 80) ? { sectionId: text(row.sectionId, 80) } : {}),
      ...(sectionStyle ? { sectionStyle } : {}),
      ...(text(row.answer, 500) ? { answer: text(row.answer, 500) } : {}),
    })
  }
  return items
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown
  } catch {
    return null
  }
}
