import type { PracticeDraft } from '@/lib/lesson/worksheet-practice'

export interface WorksheetSolverCoverage {
  /** Rows whose key the text check agreed with. */
  checked: number
  /** Rows a teacher should look at again. */
  review: number
  /** Rows the text check did not score, including pictures and worked examples. */
  unchecked: number
  /** Rows with no single correct answer. */
  open: number
  missing: number
  invalid: number
  duplicated: number
  ambiguous: number
  errored: number
  /** Rows not scored, plus checkable rows the solver itself skipped. */
  skipped: number
}

export interface SolverDisagreement {
  number: number
  line: string
  expected: string
  got: string
}

export interface WorksheetCheckNote {
  skipped: boolean
  disagreements: SolverDisagreement[]
  ambiguous: number[]
  error?: string
  coverage: WorksheetSolverCoverage
}

const ABOUT_YOU = /\b(you|your|yours|favou?rite)\b/i

/** A long question about the student's own life cannot be marked right or wrong. */
export function isOpenResponse(draft: PracticeDraft): boolean {
  if (draft.correctAnswer.startsWith('A full sentence about you.')) return true
  return draft.activity === 'question' && ABOUT_YOU.test(draft.line)
}

/** Any picture choice is visual. Text agreement is not an independent check. */
function isVisualChoice(draft: PracticeDraft): boolean {
  return Boolean(draft.imageUrl?.trim())
}

export function isTextCheckable(draft: PracticeDraft): boolean {
  if (isOpenResponse(draft) || isVisualChoice(draft) || draft.example) return false
  return true
}

function emptyCoverage(): WorksheetSolverCoverage {
  return {
    checked: 0,
    review: 0,
    unchecked: 0,
    open: 0,
    missing: 0,
    invalid: 0,
    duplicated: 0,
    ambiguous: 0,
    errored: 0,
    skipped: 0,
  }
}

function sameAnswer(expected: string, got: string): boolean {
  const norm = (value: string) => value.normalize('NFC').toLowerCase().replace(/’/g, "'").trim().replace(/[.?!]+$/, '').replace(/\s+/g, ' ').trim()
  const answer = norm(expected)
  const given = norm(got)
  return Boolean(answer && answer === given)
}

function listedOption(draft: PracticeDraft, got: string): boolean {
  if (draft.activity !== 'choice' && draft.activity !== 'circle') return true
  if (draft.choices.length === 0) return true
  return draft.choices.some((option) => sameAnswer(option, got) || sameAnswer(got, option))
}

function usableSolverText(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed || null
}

function numberList(value: unknown): number[] {
  if (!Array.isArray(value)) return []
  return [...new Set(value.map(Number).filter((number) => Number.isInteger(number) && number > 0))]
}

function skipSpace(text: string, index: number): number {
  let cursor = index
  while (cursor < text.length && /\s/.test(text[cursor])) cursor += 1
  return cursor
}

function readString(text: string, index: number): { next: number } | null {
  if (text[index] !== '"') return null
  let cursor = index + 1
  while (cursor < text.length) {
    const char = text[cursor]
    if (char === '\\') {
      cursor += 2
      continue
    }
    if (char === '"') return { next: cursor + 1 }
    cursor += 1
  }
  return null
}

function readBalanced(text: string, index: number): { next: number } | null {
  const open = text[index]
  if (open !== '{' && open !== '[') return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let cursor = index; cursor < text.length; cursor += 1) {
    const char = text[cursor]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{' || char === '[') depth += 1
    else if (char === '}' || char === ']') {
      depth -= 1
      if (depth === 0) return { next: cursor + 1 }
    }
  }
  return null
}

function readValue(text: string, index: number): { next: number } | null {
  const start = skipSpace(text, index)
  if (text[start] === '{' || text[start] === '[') return readBalanced(text, start)
  if (text[start] === '"') return readString(text, start)
  const matched = /^(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/.exec(text.slice(start))
  if (!matched) return null
  return { next: start + matched[0].length }
}

/** Top-level "answers" value, with strings left intact so a later brace cannot end it early. */
function answersRegion(json: string): string | null {
  let cursor = skipSpace(json, 0)
  if (json[cursor] !== '{') return null
  cursor += 1
  while (cursor < json.length) {
    cursor = skipSpace(json, cursor)
    if (json[cursor] === '}') return null
    const keyStart = cursor
    const key = readString(json, cursor)
    if (!key) return null
    const name = JSON.parse(json.slice(keyStart, key.next)) as string
    cursor = skipSpace(json, key.next)
    if (json[cursor] !== ':') return null
    const valueStart = skipSpace(json, cursor + 1)
    const value = readValue(json, valueStart)
    if (!value) return null
    if (name === 'answers') return json.slice(valueStart, value.next)
    cursor = skipSpace(json, value.next)
    if (json[cursor] === ',') cursor += 1
  }
  return null
}

function numericKeys(objectRaw: string): number[] {
  const keys: number[] = []
  let cursor = skipSpace(objectRaw, 0)
  if (objectRaw[cursor] !== '{') return keys
  cursor += 1
  while (cursor < objectRaw.length) {
    cursor = skipSpace(objectRaw, cursor)
    if (objectRaw[cursor] === '}') break
    const keyStart = cursor
    const key = readString(objectRaw, cursor)
    if (!key) break
    const name = JSON.parse(objectRaw.slice(keyStart, key.next)) as string
    cursor = skipSpace(objectRaw, key.next)
    if (objectRaw[cursor] !== ':') break
    const value = readValue(objectRaw, cursor + 1)
    if (!value) break
    if (/^\d+$/.test(name)) keys.push(Number(name))
    cursor = skipSpace(objectRaw, value.next)
    if (objectRaw[cursor] === ',') cursor += 1
  }
  return keys
}

function jsonSlice(raw: string): string {
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) throw new SyntaxError('The AI returned an invalid question format.')
  return raw.slice(start, end + 1)
}

function readObject(raw: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(jsonSlice(raw))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object')
    }
    return parsed as Record<string, unknown>
  } catch {
    throw new SyntaxError('The AI returned an invalid question format.')
  }
}

interface ParsedSolver {
  values: Map<number, string | null>
  duplicated: Set<number>
  ambiguous: Set<number>
  skipped: Set<number>
  error?: string
}

function blankParsed(page: Record<string, unknown>): ParsedSolver {
  return {
    values: new Map(),
    duplicated: new Set(),
    ambiguous: new Set(numberList(page.ambiguous)),
    skipped: new Set(numberList(page.skipped ?? page.skip)),
  }
}

function foldEntries(entries: { number: number; value: unknown }[], base: ParsedSolver): ParsedSolver {
  const grouped = new Map<number, unknown[]>()
  for (const entry of entries) {
    if (!Number.isInteger(entry.number) || entry.number <= 0) continue
    const list = grouped.get(entry.number) ?? []
    list.push(entry.value)
    grouped.set(entry.number, list)
  }
  for (const [number, list] of grouped) {
    const texts = list.map((value) => usableSolverText(value)).filter((text): text is string => Boolean(text))
    if (list.length > 1) {
      base.duplicated.add(number)
      continue
    }
    if (texts.length === 0) {
      base.values.set(number, null)
      continue
    }
    base.values.set(number, texts[texts.length - 1])
  }
  return base
}

function parseSolverPayload(raw: string, checkable: number[], draftCount: number): ParsedSolver {
  const slice = jsonSlice(raw)
  const page = readObject(slice)
  const parsed = blankParsed(page)
  if (page.answers == null) return parsed
  const answers = page.answers
  if (Array.isArray(answers)) {
    if (answers.length === 0) return parsed
    if (answers.every((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))) {
      return foldEntries(
        answers.map((entry) => {
          const record = entry as Record<string, unknown>
          return {
            number: Number(record.number ?? record.n ?? record.item),
            value: record.answer ?? record.value ?? record.text,
          }
        }),
        parsed
      )
    }
    if (answers.every((entry) => Array.isArray(entry) && entry.length >= 2)) {
      return foldEntries(
        answers.map((entry) => ({ number: Number((entry as unknown[])[0]), value: (entry as unknown[])[1] })),
        parsed
      )
    }
    if (answers.length === checkable.length) {
      return foldEntries(
        checkable.map((number, index) => ({ number, value: answers[index] })),
        parsed
      )
    }
    if (answers.length === draftCount) {
      return foldEntries(
        answers.map((value, index) => ({ number: index + 1, value })),
        parsed
      )
    }
    return { ...parsed, error: 'The check did not number its answers.' }
  }
  if (typeof answers !== 'object') return { ...parsed, error: 'The check did not number its answers.' }
  const region = answersRegion(slice)
  const keys = region?.startsWith('{') ? numericKeys(region) : []
  const seen = new Map<number, number>()
  for (const key of keys) seen.set(key, (seen.get(key) ?? 0) + 1)
  for (const [key, count] of seen) {
    if (count > 1) parsed.duplicated.add(key)
  }
  for (const [key, value] of Object.entries(answers as Record<string, unknown>)) {
    const number = Number(key)
    if (!Number.isInteger(number) || number <= 0 || parsed.duplicated.has(number)) continue
    parsed.values.set(number, usableSolverText(value))
  }
  return parsed
}

type VerdictKind = 'checked' | 'missing' | 'invalid' | 'duplicated' | 'ambiguous' | 'skipped' | 'disagreement'

function verdictFor(
  number: number,
  draft: PracticeDraft,
  parsed: ParsedSolver
): { kind: VerdictKind; warning?: string; got?: string } {
  if (parsed.duplicated.has(number)) {
    return { kind: 'duplicated', warning: 'The check returned more than one answer.' }
  }
  if (parsed.ambiguous.has(number)) {
    return { kind: 'ambiguous', warning: 'A student-style check found more than one possible answer.' }
  }
  if (parsed.skipped.has(number)) {
    return { kind: 'skipped', warning: 'The check skipped this item.' }
  }
  if (!parsed.values.has(number)) {
    return { kind: 'missing', warning: 'The check did not return an answer.' }
  }
  const got = parsed.values.get(number)
  if (!got || !listedOption(draft, got)) {
    return { kind: 'invalid', warning: 'The check returned an answer that could not be used.' }
  }
  if (!sameAnswer(draft.correctAnswer, got)) {
    return {
      kind: 'disagreement',
      got,
      warning: `A student-style check answered "${got}" instead of "${draft.correctAnswer}".`,
    }
  }
  return { kind: 'checked' }
}

function withVerification(
  draft: PracticeDraft,
  verification: PracticeDraft['verification'],
  warning?: string
): PracticeDraft {
  if (!warning) return { ...draft, verification }
  return { ...draft, verification, warning: warning.slice(0, 300) }
}

/**
 * Score every row. Picture rows stay unchecked even when the text matches the key.
 * An unfinished check is review, not a silent pass.
 */
export function reviewWorksheetRows(
  drafts: PracticeDraft[],
  outcome: { ran: boolean; raw?: string; error?: string }
): { drafts: PracticeDraft[]; note: WorksheetCheckNote } {
  const coverage = emptyCoverage()
  const disagreements: SolverDisagreement[] = []
  const ambiguous: number[] = []
  const checkable = drafts.flatMap((draft, index) => (isTextCheckable(draft) ? [index + 1] : []))
  let parsed: ParsedSolver | undefined
  let error = outcome.error
  if (outcome.ran && !error) {
    try {
      const next = parseSolverPayload(outcome.raw ?? '', checkable, drafts.length)
      if (next.error) error = next.error
      else parsed = next
    } catch (caught) {
      error = caught instanceof Error ? caught.message : 'The check could not read the sheet.'
    }
  }

  const reviewed = drafts.map((draft, index) => {
    const number = index + 1
    if (isOpenResponse(draft)) {
      coverage.open += 1
      return withVerification(draft, 'open', 'Open response. It is not marked right or wrong.')
    }
    if (!isTextCheckable(draft)) {
      coverage.unchecked += 1
      coverage.skipped += 1
      return withVerification(draft, 'unchecked')
    }
    if (!outcome.ran) {
      coverage.unchecked += 1
      coverage.skipped += 1
      return withVerification(draft, 'unchecked')
    }
    if (error || !parsed) {
      coverage.review += 1
      coverage.errored += 1
      return withVerification(draft, 'review', 'The answer check did not finish.')
    }
    const verdict = verdictFor(number, draft, parsed)
    if (verdict.kind === 'checked') {
      coverage.checked += 1
      return withVerification(draft, 'checked')
    }
    coverage.review += 1
    if (verdict.kind === 'missing') coverage.missing += 1
    if (verdict.kind === 'invalid') coverage.invalid += 1
    if (verdict.kind === 'duplicated') coverage.duplicated += 1
    if (verdict.kind === 'ambiguous') {
      coverage.ambiguous += 1
      ambiguous.push(number)
    }
    if (verdict.kind === 'skipped') coverage.skipped += 1
    if (verdict.kind === 'disagreement' && verdict.got) {
      disagreements.push({ number, line: draft.line, expected: draft.correctAnswer, got: verdict.got })
    }
    return withVerification(draft, 'review', verdict.warning)
  })

  return {
    drafts: reviewed,
    note: {
      skipped: !outcome.ran,
      disagreements,
      ambiguous,
      ...(error ? { error } : {}),
      coverage,
    },
  }
}

/** ok only when every closed text item was checked. Anything unfinished is review. */
export function worksheetCheckStatus(note: Pick<WorksheetCheckNote, 'error' | 'coverage'>): 'ok' | 'review' {
  if (note.error) return 'review'
  if ((note.coverage?.review ?? 0) > 0) return 'review'
  return 'ok'
}
