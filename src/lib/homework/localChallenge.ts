const PREFIX = 'playtoz-challenge-try:'

type StorableTry = {
  attemptId: string
  mode: string
  status: string
  studentName: string
  questions: { id: string }[]
  selections: { questionId: string; selectedAnswer: string }[]
  startedAt: string
  queue: string[]
  quick?: boolean
  towerVersion?: number
  currentQuestionId: string | null
}

export type ChallengeEvent = {
  questionId: string
  selectedAnswer: string
  timedOut: boolean
  timeUsedMs: number
}

type StoredTry<T> = {
  clientKey: string
  play: T
  events: ChallengeEvent[]
}

function storageKey(token: string): string {
  return `${PREFIX}${token}`
}

export function readChallengeTry<T extends StorableTry>(token: string, clientKey: string): StoredTry<T> | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(storageKey(token))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredTry<T>
    if (parsed.clientKey !== clientKey) return null
    if (parsed.play?.mode !== 'CHALLENGE') return null
    if (!Array.isArray(parsed.play.questions) || parsed.play.questions.length === 0) return null
    if (!Array.isArray(parsed.play.queue) || !Array.isArray(parsed.events)) return null
    if (!parsed.play.startedAt) parsed.play.startedAt = new Date().toISOString()
    return parsed
  } catch {
    return null
  }
}

export function rememberChallengeTry<T extends StorableTry>(
  token: string,
  play: T,
  events: ChallengeEvent[],
  clientKey: string
): void {
  const next: StoredTry<T> = { clientKey, play, events }
  window.localStorage.setItem(storageKey(token), JSON.stringify(next))
}

type PendingScore = {
  studentName: string
  clientKey: string
  startedAt: string
  quick?: boolean
  towerVersion?: number
  events: ChallengeEvent[]
}

const scorePrefix = (token: string, clientKey: string) => `playtoz-challenge-score:${token}:${clientKey}:`

export function queueFinishedChallenge(token: string, clientKey: string): void {
  const stored = readChallengeTry(token, clientKey)
  if (!stored || stored.play.status !== 'FINISHED' || !stored.events.length) return
  const { studentName, startedAt, quick, towerVersion } = stored.play
  const score: PendingScore = { studentName, clientKey, startedAt, quick, towerVersion, events: stored.events }
  const storage = window.localStorage
  // Save the score separately before releasing the slot for the next attempt.
  storage.setItem(scorePrefix(token, clientKey) + startedAt, JSON.stringify(score))
  storage.removeItem(storageKey(token))
}

const inflight = new Map<string, Promise<void>>()

async function postScore(token: string, key: string, body: string): Promise<void> {
  const response = await fetch(`/api/homework-session/${token}/challenge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    keepalive: true,
  })
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    throw new Error(typeof payload?.error === 'string' ? payload.error : 'That challenge could not be saved.')
  }
  window.localStorage.removeItem(key)
}

/** Retry queued scores without reading or modifying the active attempt. */
export async function syncChallengeScores(token: string, clientKey: string): Promise<boolean> {
  const storage = window.localStorage
  const prefix = scorePrefix(token, clientKey)
  const pending = Object.keys(storage).filter((key) => key.startsWith(prefix))
  const results = await Promise.allSettled(pending.map((key) => {
    const active = inflight.get(key)
    if (active) return active
    const body = storage.getItem(key)
    if (!body) return
    const request = postScore(token, key, body).finally(() => inflight.delete(key))
    inflight.set(key, request)
    return request
  }))
  const failure = results.find((result) => result.status === 'rejected')
  if (failure) throw failure.reason
  return pending.length > 0
}
