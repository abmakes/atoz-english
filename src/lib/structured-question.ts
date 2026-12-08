import { QuestionType } from '@/types/question_types'

export const WORD_ORDER_PROMPT = 'Put the words in order.'

export function savedQuizHref(quizId: string, type: QuestionType): string {
  if (type === QuestionType.SORTING) return `/quizzes/${quizId}/lesson?check=worksheet`
  if (type === QuestionType.MATCHING) return '/quizzes?tab=published'
  return `/games/${quizId}`
}

export interface MatchingPair {
  left: string
  right: string
}

function readArray(value: string): unknown[] | null {
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function readSortingItems(value: string): string[] | null {
  const items = readArray(value)
  return items?.every((item) => typeof item === 'string') ? items : null
}

export function readMatchingPairs(value: string): MatchingPair[] | null {
  const entries = readArray(value)
  if (!entries) return null
  const pairs: MatchingPair[] = []
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') return null
    const pair = entry as Record<string, unknown>
    const left = pair.left ?? pair.prompt
    const right = pair.right ?? pair.answer
    if (typeof left !== 'string' || typeof right !== 'string') return null
    pairs.push({ left, right })
  }
  return pairs
}

export function sortingAnswer(items: string[]) {
  return { answers: items, correctAnswer: JSON.stringify(items) }
}

export function matchingAnswer(pairs: MatchingPair[]) {
  return { answers: pairs.flatMap(({ left, right }) => [left, right]), correctAnswer: JSON.stringify(pairs) }
}

export function normalizeStructuredAnswer(type: QuestionType, value: string) {
  if (type === QuestionType.SORTING) {
    const items = readSortingItems(value)?.map((item) => item.trim())
    if (!items || items.length < 2 || items.some((item) => !item)) return null
    return sortingAnswer(items)
  }
  if (type === QuestionType.MATCHING) {
    const pairs = readMatchingPairs(value)?.map(({ left, right }) => ({ left: left.trim(), right: right.trim() }))
    if (!pairs?.length || pairs.some(({ left, right }) => !left || !right)) return null
    return matchingAnswer(pairs)
  }
  return null
}
