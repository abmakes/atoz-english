import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Prisma } from '../../../prisma/app/generated/prisma/client'
import { POST } from '@/app/api/agent/quizzes/route'

const { create, findUnique, revalidate } = vi.hoisted(() => ({
  create: vi.fn(),
  findUnique: vi.fn(),
  revalidate: vi.fn(),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: { billingAccount: { findUnique: async () => null }, quiz: { create }, quizAgentRequest: { findUnique } },
  withDatabaseRetry: (operation: () => Promise<unknown>) => operation(),
}))
vi.mock('@/lib/quiz-catalog', () => ({ revalidateQuizCatalog: revalidate }))

const key = '00000000000000000000000000000000-test'
const quiz = {
  requestId: '41fc30ec-b881-4a1a-94c9-a05e4dd42a33',
  title: 'Past Simple',
  questions: [{ question: 'I ___ home.', answers: ['went', 'go'], correctAnswer: 'went' }],
}

function submit(payload: unknown = quiz, token = key) {
  return POST(new Request('https://playtoz.test/api/agent/quizzes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  }))
}

describe('quiz agent API', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('QUIZ_AGENT_API_KEY', key)
    vi.stubEnv('QUIZ_AGENT_AUTHOR_ID', 'user_teacher')
  })

  afterEach(() => vi.unstubAllEnvs())

  it('rejects a missing teacher configuration and a wrong key before writing', async () => {
    expect((await submit(quiz, 'wrong')).status).toBe(401)
    vi.stubEnv('QUIZ_AGENT_AUTHOR_ID', '')
    expect((await submit()).status).toBe(503)
    expect(create).not.toHaveBeenCalled()
  })

  it('rejects caller-assigned ownership and reports the path of a missing correct choice', async () => {
    expect((await submit({ ...quiz, authorId: 'another_user' })).status).toBe(422)
    const response = await submit({
      ...quiz,
      questions: [{ ...quiz.questions[0], correctAnswer: 'A' }],
    })
    expect(response.status).toBe(422)
    expect((await response.json()).issues[0].path).toEqual(['questions', 0, 'correctAnswer'])
    expect(create).not.toHaveBeenCalled()
  })

  it('creates a playable quiz and returns the existing quiz when the write is retried', async () => {
    const saved = { id: 'quiz1', title: quiz.title, questionCount: 1 }
    create.mockResolvedValueOnce(saved)
    const created = await submit()
    expect(created.status).toBe(201)
    const { data } = create.mock.calls[0][0]
    expect(data).toMatchObject({
      authorId: 'user_teacher',
      quizType: 'MULTIPLE_CHOICE',
      questionCount: 1,
      playability: { ninjaClimb: { eligible: true } },
      questions: { create: [{ correctAnswer: 'went', type: 'MULTIPLE_CHOICE' }] },
    })

    const { payloadHash } = data.agentRequest.create
    create.mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Duplicate receipt', {
      code: 'P2002',
      clientVersion: Prisma.prismaVersion.client,
    }))
    findUnique.mockResolvedValue({ payloadHash, quiz: saved })
    const retried = await submit()
    expect(retried.status).toBe(200)
    expect(await retried.json()).toEqual(await created.json())
    expect((await submit({ ...quiz, title: 'Different quiz' })).status).toBe(409)
    findUnique.mockResolvedValue({ payloadHash, quiz: null })
    expect((await submit()).status).toBe(410)
    expect(revalidate).toHaveBeenCalledTimes(2)
  })
})
