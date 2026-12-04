const PREFIX = 'playtoz-homework-try:'

type StorableTry = {
  attemptId: string
  mode: string
  status: string
  studentName: string
  questions: { id: string }[]
  selections: { questionId: string; selectedAnswer: string }[]
  startedAt: string
}

type StoredTry<T> = {
  dirty: boolean
  paused?: boolean
  clientKey: string
  play: T
}

function storageKey(token: string): string {
  return `${PREFIX}${token}`
}

export function readHomeworkTry<T extends StorableTry>(token: string, clientKey: string): StoredTry<T> | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(storageKey(token))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredTry<T>
    if (parsed.clientKey !== clientKey) return null
    if (parsed.play?.mode !== 'HOMEWORK' || parsed.play.status !== 'IN_PROGRESS') return null
    if (!Array.isArray(parsed.play.questions) || parsed.play.questions.length === 0) return null
    if (!parsed.play.startedAt) parsed.play.startedAt = new Date().toISOString()
    return parsed
  } catch {
    return null
  }
}

export function rememberHomeworkTry<T extends StorableTry>(token: string, play: T, clientKey: string, dirty: boolean, paused = false): void {
  const next: StoredTry<T> = { dirty, paused, clientKey, play }
  window.localStorage.setItem(storageKey(token), JSON.stringify(next))
}

export function clearHomeworkTry(token: string): void {
  window.localStorage.removeItem(storageKey(token))
}

const pendingSyncs = new Map<string, Promise<unknown>>()

/** Save the latest device answers after any earlier write for the same assignment settles. */
export async function flushHomeworkTry<T extends StorableTry>(token: string, clientKey: string, submit: boolean): Promise<T | null> {
  const key = storageKey(token)
  const pending = pendingSyncs.get(key)
  const sync = (pending?.catch(() => undefined) ?? Promise.resolve()).then(() => syncHomeworkTry<T>(token, clientKey, submit))
  pendingSyncs.set(key, sync)
  try {
    return await sync
  } finally {
    if (pendingSyncs.get(key) === sync) pendingSyncs.delete(key)
  }
}

async function syncHomeworkTry<T extends StorableTry>(token: string, clientKey: string, submit: boolean): Promise<T | null> {
  const stored = readHomeworkTry<T>(token, clientKey)
  if (!stored) return null
  if (!submit && !stored.dirty) return stored.play
  if (!submit && stored.play.selections.length === 0) return stored.play
  const play = stored.play
  const body = {
    studentName: play.studentName,
    clientKey,
    questionIds: play.questions.map((question) => question.id),
    selections: play.selections,
    startedAt: play.startedAt,
    submit,
  }
  stored.dirty = false
  window.localStorage.setItem(storageKey(token), JSON.stringify(stored))
  const currentTry = () => {
    const latest = readHomeworkTry<T>(token, clientKey)
    return latest?.play.startedAt === play.startedAt && latest.play.studentName === play.studentName ? latest : null
  }
  try {
    const response = await fetch(`/api/homework-session/${token}/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) {
      throw new Error(typeof payload?.error === 'string' ? payload.error : 'That homework could not be saved.')
    }
    const saved = (payload.data ?? payload) as T
    const latest = currentTry()
    if (!latest) return saved
    if (submit || saved.status === 'FINISHED') clearHomeworkTry(token)
    else {
      const synced = { ...latest.play, attemptId: saved.attemptId, startedAt: saved.startedAt || play.startedAt }
      rememberHomeworkTry(token, synced, clientKey, latest.dirty, latest.paused)
    }
    return saved
  } catch (error) {
    const latest = currentTry()
    if (latest) rememberHomeworkTry(token, latest.play, clientKey, true, latest.paused)
    throw error
  }
}
