import type { WorksheetItem } from '@/lib/lesson/assess'
import { normalizeStoredItems } from '@/lib/lesson/worksheet-editor'
import { createSectionId, SECTION_ID_MAX } from '@/lib/lesson/worksheet-order'

/** Includes questions temporarily left off the printout. */
export const SHEET_LINE_LIMIT = 40
/** One AI request adds a short block, not a whole new worksheet. */
export const AI_COUNT_LIMIT = 6
export const BRIEF_LIMIT = 300

export const AI_SECTIONS = ['choice', 'gap', 'circle', 'rewrite', 'unjumble', 'write', 'long'] as const
export type AiSection = (typeof AI_SECTIONS)[number]

export const MANUAL_COPY = {
  trueFalse: { exercise: 'True or false.', instruction: 'Circle True or False.' },
  questions: { exercise: 'Your questions.', instruction: 'Write a full sentence.' },
  customInstruction: 'Answer in your own words.',
} as const

const TRUE_FALSE_CHOICES = ['True', 'False'] as const
const LINE_LIMIT = 200
const ANSWER_LIMIT = 160
const TITLE_LIMIT = 80
const INSTRUCTION_LIMIT = 200

export type TrueFalseMark = 'true' | 'false' | ''

export interface TrueFalseDraft {
  statement: string
  answer: TrueFalseMark
}

export interface QuestionDraft {
  question: string
  answer: string
}

export interface CustomLineDraft {
  line: string
  answer: string
}

export type ManualSectionDraft =
  | { kind: 'true-false'; rows: TrueFalseDraft[]; remaining: number; sectionId?: string }
  | { kind: 'questions'; rows: QuestionDraft[]; remaining: number; sectionId?: string }
  | { kind: 'custom'; title: string; instruction: string; rows: CustomLineDraft[]; remaining: number; sectionId?: string }

export type ManualRow = WorksheetItem & { sectionId: string }

export type SectionResult<T> = { ok: true; items: T } | { ok: false; error: string }

export type AiRequestResult =
  | { ok: true; body: { section: AiSection; description: string; count: number } }
  | { ok: false; error: string }

export function roomForLines(remaining: number): number {
  if (typeof remaining !== 'number' || !Number.isFinite(remaining)) return 0
  return Math.min(SHEET_LINE_LIMIT, Math.max(0, Math.floor(remaining)))
}

export function aiCountCeiling(remaining: number): number {
  return Math.min(AI_COUNT_LIMIT, roomForLines(remaining))
}

function clip(value: string, max: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, max)
}

function fail(error: string): { ok: false; error: string } {
  return { ok: false, error }
}

function tooMany(count: number, remaining: number): string | null {
  const room = roomForLines(remaining)
  if (count <= room) return null
  if (room < 1) return 'This sheet is full.'
  return `You can add ${room} more ${room === 1 ? 'line' : 'lines'}.`
}

function makeSectionId(given?: string): string {
  const trimmed = given?.trim().slice(0, SECTION_ID_MAX) ?? ''
  if (trimmed) return trimmed
  return createSectionId()
}

/** A question about the student's own life has no single right answer. */
export function isPersonalQuestion(line: string): boolean {
  return /\b(you|your|yours|favou?rite)\b/i.test(line)
}

function finishStatement(value: string): string {
  const text = clip(value, LINE_LIMIT - 1)
  if (!text) return ''
  const cased = /^[a-z]/.test(text) ? text[0].toUpperCase() + text.slice(1) : text
  if (/[.?!]$/.test(cased)) return cased
  return `${cased}.`
}

function finishQuestion(value: string): string {
  const text = clip(value, LINE_LIMIT - 1)
  if (!text) return ''
  const cased = /^[a-z]/.test(text) ? text[0].toUpperCase() + text.slice(1) : text
  const stem = cased.replace(/[.!]+$/, '')
  return stem.endsWith('?') ? stem : `${stem}?`
}

function shared(
  sectionId: string,
  exercise: string,
  instruction: string,
  line: string,
  activity: NonNullable<WorksheetItem['activity']>,
  verification: 'unchecked' | 'open',
  choices: string[],
  answer?: string,
): ManualRow {
  const row: ManualRow = {
    sectionId,
    activity,
    exercise,
    instruction,
    line,
    choices,
    verification,
  }
  if (answer) row.answer = answer
  return row
}

function buildTrueFalse(rows: TrueFalseDraft[], remaining: number, sectionId?: string): SectionResult<ManualRow[]> {
  const filled = rows
    .map((row) => ({ statement: clip(row.statement, LINE_LIMIT), answer: row.answer }))
    .filter((row) => row.statement || row.answer)
  if (filled.length === 0) return fail('Write at least one sentence.')
  const roomError = tooMany(filled.length, remaining)
  if (roomError) return fail(roomError)
  for (const row of filled) {
    if (!row.statement) return fail('Write the sentence before you mark it true or false.')
    if (row.answer !== 'true' && row.answer !== 'false') return fail('Mark each sentence True or False.')
  }
  const seen = new Set<string>()
  const section = makeSectionId(sectionId)
  const items = filled.map((row) => {
    const line = finishStatement(row.statement)
    const key = line.toLowerCase()
    if (seen.has(key)) return null
    seen.add(key)
    const answer = row.answer === 'true' ? 'True' : 'False'
    return shared(
      section,
      MANUAL_COPY.trueFalse.exercise,
      MANUAL_COPY.trueFalse.instruction,
      line,
      'choice',
      'unchecked',
      [...TRUE_FALSE_CHOICES],
      answer,
    )
  })
  if (items.some((item) => item === null)) return fail('Each sentence should be different.')
  return { ok: true, items: items.filter((item): item is ManualRow => item !== null) }
}

function buildQuestions(rows: QuestionDraft[], remaining: number, sectionId?: string): SectionResult<ManualRow[]> {
  const filled = rows
    .map((row) => ({ question: clip(row.question, LINE_LIMIT), answer: clip(row.answer, ANSWER_LIMIT) }))
    .filter((row) => row.question || row.answer)
  if (filled.length === 0) return fail('Add at least one question.')
  const roomError = tooMany(filled.length, remaining)
  if (roomError) return fail(roomError)
  const seen = new Set<string>()
  const section = makeSectionId(sectionId)
  const items: ManualRow[] = []
  for (const row of filled) {
    if (!row.question) return fail('Write the question.')
    const line = finishQuestion(row.question)
    const key = line.toLowerCase()
    if (seen.has(key)) return fail('Each question should be different.')
    seen.add(key)
    const open = !row.answer && isPersonalQuestion(line)
    if (!open && !row.answer) return fail('Add the answer key.')
    items.push(shared(
      section,
      MANUAL_COPY.questions.exercise,
      MANUAL_COPY.questions.instruction,
      line,
      'question',
      open ? 'open' : 'unchecked',
      [],
      row.answer || undefined,
    ))
  }
  return { ok: true, items }
}

function buildCustom(
  title: string,
  instruction: string,
  rows: CustomLineDraft[],
  remaining: number,
  sectionId?: string,
): SectionResult<ManualRow[]> {
  const exercise = clip(title, TITLE_LIMIT + 1)
  if (!exercise) return fail('Name this section.')
  if (exercise.length > TITLE_LIMIT) return fail('Keep the section name to 80 characters.')
  const written = clip(instruction, INSTRUCTION_LIMIT + 1)
  if (written.length > INSTRUCTION_LIMIT) return fail('Keep the instruction to 200 characters.')
  const heading = written || MANUAL_COPY.customInstruction
  const filled = rows
    .map((row) => ({ line: clip(row.line, LINE_LIMIT), answer: clip(row.answer, ANSWER_LIMIT) }))
    .filter((row) => row.line || row.answer)
  if (filled.length === 0) return fail('Add at least one line.')
  const roomError = tooMany(filled.length, remaining)
  if (roomError) return fail(roomError)
  const seen = new Set<string>()
  const section = makeSectionId(sectionId)
  const items: ManualRow[] = []
  for (const row of filled) {
    if (!row.line) return fail('Write the line.')
    const line = finishStatement(row.line)
    const key = line.toLowerCase()
    if (seen.has(key)) return fail('Each line should be different.')
    seen.add(key)
    items.push(shared(
      section,
      exercise,
      heading,
      line,
      'practice',
      row.answer ? 'unchecked' : 'open',
      [],
      row.answer || undefined,
    ))
  }
  return { ok: true, items }
}

/** Teacher-typed rows. Nothing here is marked checked: the solver did not see them. */
export function buildManualSection(draft: ManualSectionDraft): SectionResult<ManualRow[]> {
  if (draft.kind === 'true-false') return buildTrueFalse(draft.rows, draft.remaining, draft.sectionId)
  if (draft.kind === 'questions') return buildQuestions(draft.rows, draft.remaining, draft.sectionId)
  return buildCustom(draft.title, draft.instruction, draft.rows, draft.remaining, draft.sectionId)
}

export function aiSectionBody(input: {
  section: string
  description: string
  count: number
  remaining: number
}): AiRequestResult {
  if (!AI_SECTIONS.includes(input.section as AiSection)) return fail('Choose a section type.')
  const trimmed = input.description.trim()
  if (trimmed.length > BRIEF_LIMIT) return fail('Keep the section note to 300 characters.')
  const ceiling = aiCountCeiling(input.remaining)
  if (ceiling < 1) return fail('This sheet is full.')
  if (!Number.isInteger(input.count) || input.count < 1 || input.count > ceiling) {
    return fail(`Choose 1 to ${ceiling} lines.`)
  }
  return {
    ok: true,
    body: {
      section: input.section as AiSection,
      description: trimmed.replace(/\s+/g, ' '),
      count: input.count,
    },
  }
}

/** Accept only a real list of lines. Leave a server check mark as the server sent it. */
export function readGeneratedItems(body: unknown): SectionResult<WorksheetItem[]> {
  if (!body || typeof body !== 'object') return fail('The new section did not come back. Try again.')
  const record = body as { items?: unknown; error?: unknown }
  const reported = typeof record.error === 'string' ? record.error.trim().slice(0, 300) : ''
  if (!Array.isArray(record.items) || record.items.length === 0) {
    return fail(reported || 'The new section did not come back. Try again.')
  }
  const items = normalizeStoredItems(record.items)
  if (items.length !== record.items.length) return fail('The new section did not come back. Try again.')
  for (const item of items) delete item.accepted
  return { ok: true, items }
}
