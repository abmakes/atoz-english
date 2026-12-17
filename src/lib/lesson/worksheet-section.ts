import { z } from 'zod'
import {
  isRealPicture,
  readWorksheetVerification,
  type LessonAssessmentItem,
  type WorksheetItem,
  type WorksheetVerification,
} from '@/lib/lesson/assess'
import { createSectionId, SECTION_ID_MAX } from '@/lib/lesson/worksheet-order'
import { worksheetScaffold, type WorksheetActivity } from '@/lib/lesson/worksheet-practice'
import type { WorksheetSectionId } from '@/lib/lesson/worksheet-generation'
import type { CefrLevelId } from '@/lib/taxonomy/quiz-taxonomy'

/** Same cap as the worksheet save route. */
export const WORKSHEET_ITEM_LIMIT = 40

export const sectionBodySchema = z.object({
  section: z.enum(['choice', 'gap', 'circle', 'rewrite', 'unjumble', 'write', 'long']),
  description: z.string().trim().max(300),
  count: z.number().int().min(1).max(6),
})

export type SectionBody = z.infer<typeof sectionBodySchema>

export interface WorksheetSectionItem extends WorksheetItem {
  sectionId: string
  answer: string
  verification: WorksheetVerification
}

export function sectionBodyError(error: z.ZodError): string {
  const field = error.issues[0]?.path[0]
  if (field === 'section') return 'Choose a section type.'
  if (field === 'description') return 'Keep the section note to 300 characters.'
  if (field === 'count') return 'Add between 1 and 6 items.'
  return 'Check the section settings.'
}

export function sheetHasRoom(existingCount: number, adding: number): boolean {
  return existingCount >= 0 && existingCount + adding <= WORKSHEET_ITEM_LIMIT
}

/** The teacher's note stays first. Later rows are told which lines are already on the sheet. */
export function sectionPromptDescription(brief: string, lines: readonly string[]): string {
  const note = brief.trim()
  const prior = lines.map((line) => line.trim()).filter(Boolean).slice(0, WORKSHEET_ITEM_LIMIT)
  const avoid = prior.length > 0
    ? `Already on this worksheet. Write new questions and do not repeat these lines:\n${prior.map((line) => `- ${line}`).join('\n')}`
    : ''
  return [note, avoid].filter(Boolean).join('\n\n')
}

/** Matches the one-row generator: rewrite follows the level's sentence scaffold. */
export function expectedSectionShape(
  section: WorksheetSectionId,
  level: string
): { activity: WorksheetActivity; task?: 'jumbled' | 'cues' } {
  if (section === 'long') return { activity: 'question' }
  if (section === 'unjumble') return { activity: 'rewrite', task: 'jumbled' }
  if (section === 'write') return { activity: 'rewrite', task: 'cues' }
  if (section === 'rewrite') {
    return worksheetScaffold(level).sentences === 'jumbled'
      ? { activity: 'rewrite', task: 'jumbled' }
      : { activity: 'rewrite', task: 'cues' }
  }
  return { activity: section }
}

export interface SectionDraft {
  count: number
  section: WorksheetSectionId
  description: string
  level: CefrLevelId
  title: string
  grammar: string[]
  sourceText: string
  solve: boolean
}

export interface SectionWriteInput {
  section: WorksheetSectionId
  description: string
  count: number
  level: CefrLevelId
  title: string
  grammar: string[]
  source: string
  existingLines: readonly string[]
  usedSectionIds: readonly string[]
  solve: boolean
}

const UNUSABLE = 'The AI worksheet was not usable.'

/** Validate the whole batch before the credit is committed. */
export async function writeWorksheetSection(
  input: SectionWriteInput,
  writeBatch: (draft: SectionDraft) => Promise<LessonAssessmentItem[]>
): Promise<WorksheetSectionItem[]> {
  const used = new Set(input.usedSectionIds.map((id) => id.trim()).filter(Boolean))
  const sectionId = unusedSectionId(used)
  const expected = expectedSectionShape(input.section, input.level)
  const seen = new Set(input.existingLines.map(lineKey))
  const batch = await writeBatch({
    section: input.section,
    count: input.count,
    description: sectionPromptDescription(input.description, input.existingLines),
    level: input.level,
    title: input.title,
    grammar: input.grammar,
    sourceText: input.source,
    solve: input.solve,
  })
  if (batch.length !== input.count) throw new Error(UNUSABLE)
  return batch.map((row) => {
    const item = toSectionItem(row, sectionId, expected)
    if (!item || seen.has(lineKey(item.line))) throw new Error(UNUSABLE)
    seen.add(lineKey(item.line))
    return item
  })
}

function unusedSectionId(used: Set<string>): string {
  let id = createSectionId()
  for (let attempt = 0; attempt < 8 && used.has(id); attempt += 1) id = createSectionId()
  return id.slice(0, SECTION_ID_MAX)
}

function lineKey(line: string): string {
  return line.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function storedText(value: string | undefined, max: number): { ok: true; value?: string } | { ok: false } {
  if (!value?.trim()) return { ok: true }
  const trimmed = value.trim()
  if (trimmed.length > max) return { ok: false }
  return { ok: true, value: trimmed }
}

function sameAnswer(left: string, right: string): boolean {
  const norm = (value: string) => value.toLowerCase().replace(/[.?!]+$/, '').replace(/\s+/g, ' ').trim()
  return norm(left) === norm(right)
}

function toSectionItem(
  item: LessonAssessmentItem,
  sectionId: string,
  expected: { activity: WorksheetActivity; task?: 'jumbled' | 'cues' }
): WorksheetSectionItem | null {
  if (item.example === true) return null
  if (item.activity !== expected.activity) return null
  if (expected.task && item.task !== expected.task) return null
  const line = item.line.trim()
  const answer = item.correctAnswer.trim()
  const verification = readWorksheetVerification(item.verification)
  if (!line || line.length > 500 || !answer || answer.length > 500 || !verification) return null
  const choices = item.choices.map((choice) => choice.trim()).filter(Boolean)
  if (choices.length > 4 || choices.some((choice) => choice.length > 200)) return null
  const closedChoice = expected.activity === 'choice' || expected.activity === 'circle'
  if (closedChoice && (choices.length < 2 || !choices.some((choice) => sameAnswer(choice, answer)))) return null
  const questionId = storedText(item.questionId, 80)
  const exercise = storedText(item.exercise, 80)
  const instruction = storedText(item.instruction, 200)
  const bank = storedText(item.bank, 60)
  const warning = storedText(item.warning, 300)
  if (!questionId.ok || !exercise.ok || !instruction.ok || !bank.ok || !warning.ok) return null
  if (isRealPicture(item.imageUrl) && item.imageUrl.length > 2000) return null
  const image = isRealPicture(item.imageUrl) ? item.imageUrl : undefined
  const check: WorksheetVerification = image && verification === 'checked' ? 'unchecked' : verification
  return {
    line,
    choices,
    sectionId,
    answer,
    verification: check,
    ...(questionId.value ? { questionId: questionId.value } : {}),
    ...(image ? { imageUrl: image } : {}),
    ...(item.activity ? { activity: item.activity } : {}),
    ...(exercise.value ? { exercise: exercise.value } : {}),
    ...(instruction.value ? { instruction: instruction.value } : {}),
    ...(bank.value ? { bank: bank.value } : {}),
    ...(warning.value ? { warning: warning.value } : {}),
    ...(item.task === 'jumbled' || item.task === 'cues' ? { task: item.task } : {}),
  }
}
