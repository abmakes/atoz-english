import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queueFinishedChallenge, readChallengeTry, rememberChallengeTry, syncChallengeScores } from '@/lib/homework/localChallenge'

const token = 'assignment'
const clientKey = 'student-browser'
const events = [{ questionId: 'q1', selectedAnswer: 'A', timedOut: false, timeUsedMs: 1000 }]

function attempt(startedAt: string, status: 'IN_PROGRESS' | 'FINISHED') {
  return {
    attemptId: 'local', mode: 'CHALLENGE', status, studentName: 'Student',
    questions: [{ id: 'q1' }], selections: [], startedAt, queue: ['q1'], currentQuestionId: 'q1',
  }
}

describe('background challenge score sync', () => {
  beforeEach(() => {
    const storage: Record<string, string> = {}
    vi.stubGlobal('window', { localStorage: Object.assign(storage, {
      getItem: (key: string) => storage[key] ?? null,
      setItem: (key: string, value: string) => { storage[key] = value },
      removeItem: (key: string) => { delete storage[key] },
    }) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('continues saving the finished run while a new attempt is active', async () => {
    const first = attempt('first', 'FINISHED')
    const next = attempt('second', 'IN_PROGRESS')
    let finish!: (response: Response) => void
    const request = vi.fn((_url: string, _options: { body: string }) => new Promise<Response>((resolve) => { finish = resolve }))
    vi.stubGlobal('fetch', request)
    rememberChallengeTry(token, first, events, clientKey)
    queueFinishedChallenge(token, clientKey)
    const upload = syncChallengeScores(token, clientKey)
    rememberChallengeTry(token, next, [], clientKey)
    const secondSync = syncChallengeScores(token, clientKey)
    expect(request).toHaveBeenCalledTimes(1)
    expect(JSON.parse(request.mock.calls[0]?.[1]?.body ?? '{}').startedAt).toBe(first.startedAt)
    finish(new Response(null, { status: 200 }))
    await expect(Promise.all([upload, secondSync])).resolves.toEqual([true, true])
    expect(readChallengeTry(token, clientKey)?.play).toEqual(next)
    await expect(syncChallengeScores(token, clientKey)).resolves.toBe(false)
  })

  it('retries a score after a failed upload while a later score can also be saved', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('Offline'))
      .mockImplementation(async () => new Response(null, { status: 200 }))
    vi.stubGlobal('fetch', request)
    rememberChallengeTry(token, attempt('first', 'FINISHED'), events, clientKey)
    queueFinishedChallenge(token, clientKey)
    await expect(syncChallengeScores(token, clientKey)).rejects.toThrow('Offline')
    rememberChallengeTry(token, attempt('second', 'FINISHED'), events, clientKey)
    queueFinishedChallenge(token, clientKey)
    await expect(syncChallengeScores(token, clientKey)).resolves.toBe(true)
    expect(request.mock.calls.slice(1).map((call) => JSON.parse(call[1].body).startedAt)).toEqual(['first', 'second'])
  })
})
