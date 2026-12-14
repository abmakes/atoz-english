import { beforeEach, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/quizzes/route'
import { GET, PUT } from '@/app/api/quizzes/[id]/route'
import { stripReviewSessionFields } from '@/lib/ai/review-commit'
import { QuestionType } from '@/types/question_types'

const { create, findUnique, updateQuiz, put, del } = vi.hoisted(() => ({
  create: vi.fn(), findUnique: vi.fn(), updateQuiz: vi.fn(), put: vi.fn(), del: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({ requireAuth: async () => ({ userId: 'teacher' }), isUnauthorized: () => false }))
vi.mock('@/lib/prisma', () => ({ prisma: { quiz: { create, findUnique } }, withDatabaseRetry: (run: () => unknown) => run() }))
vi.mock('@/lib/db', () => ({ updateQuiz }))
vi.mock('@/lib/quiz-catalog', () => ({ revalidateQuizCatalog: vi.fn() }))
vi.mock('@vercel/blob', () => ({ put, del }))

const context = { params: Promise.resolve({ id: 'quiz1' }) }
const endpoint = 'https://playtoz.test/api/quizzes'

function request(method: 'POST' | 'PUT', images: (string | File)[]) {
  const body = new FormData()
  body.set('title', 'Prompt import')
  for (const [index, image] of images.entries()) {
    const name = `questions[${index}]`
    body.set(`${name}[question]`, `Question ${index + 1}`)
    body.set(`${name}[answers]`, JSON.stringify(['went', 'go']))
    body.set(`${name}[correctAnswer]`, 'went')
    body.set(`${name}[type]`, QuestionType.MULTIPLE_CHOICE)
    body.set(`${name}[${typeof image === 'string' ? 'imageUrl' : 'imageFile'}]`, image)
  }
  return new Request(method === 'PUT' ? `${endpoint}/quiz1` : endpoint, { method, body })
}

beforeEach(() => vi.resetAllMocks())

it('keeps a reviewed GIF URL intact through publishing, reading, and editing the quiz', async () => {
  const gifUrl = 'https://media2.giphy.com/media/example/giphy.gif?cid=teacher&ct=g'
  const [reviewed] = stripReviewSessionFields([{
    question: 'What happened?', answers: ['went', 'go'], correctAnswer: 'went',
    type: QuestionType.MULTIPLE_CHOICE, imageKeyword: 'walking', imageUrl: gifUrl, imageFile: null, status: 'approved',
  }])
  create.mockImplementation(async ({ data }) => ({
    ...data, id: 'quiz1', questions: data.questions.create.map((question: object) => ({ ...question, id: 'q1' })),
  }))
  const published = await POST(request('POST', [reviewed.imageUrl]))
  expect(published.status).toBe(201)
  const { data } = await published.json()
  expect(data.questions[0].imageUrl).toBe(gifUrl)
  expect(create.mock.calls[0][0].data.questions.create[0].imageUrl).toBe(gifUrl)
  findUnique.mockResolvedValue(data)
  const read = await GET(new Request(`${endpoint}/quiz1`), context)
  expect((await read.json()).data.questions[0].imageUrl).toBe(gifUrl)
  updateQuiz.mockImplementation(async (id, quiz) => ({ ...quiz, id }))
  const updated = await PUT(request('PUT', [gifUrl]), context)
  expect(updated.status).toBe(200)
  expect(updateQuiz.mock.calls[0][1].questions[0].imageUrl).toBe(gifUrl)
  expect(put).not.toHaveBeenCalled()
})

it('reports a failed upload and cleans up partial uploads before writing a quiz', async () => {
  const uploadedUrl = 'https://example.public.blob.vercel-storage.com/first.gif'
  put.mockResolvedValueOnce({ url: uploadedUrl }).mockRejectedValueOnce(new Error('Upload unavailable'))
  del.mockResolvedValue(undefined)
  const response = await POST(request('POST', [
    new File(['first'], 'first.gif', { type: 'image/gif' }),
    new File(['second'], 'second.gif', { type: 'image/gif' }),
  ]))
  expect(response.status).toBe(502)
  expect((await response.json()).error).toContain('question 2')
  expect(create).not.toHaveBeenCalled()
  expect(del).toHaveBeenCalledWith([uploadedUrl])
})

it('asks for an expired draft preview to be reattached before updating', async () => {
  findUnique.mockResolvedValue({ id: 'quiz1' })
  const response = await PUT(request('PUT', ['blob:https://playtoz.test/expired']), context)
  expect(response.status).toBe(400)
  expect((await response.json()).error).toContain('Reattach the image for question 1')
  expect(updateQuiz).not.toHaveBeenCalled()
})

it('rejects editing another teacher’s quiz before uploading', async () => {
  findUnique.mockResolvedValue(null)
  expect((await PUT(request('PUT', ['example.gif']), context)).status).toBe(404)
  expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'quiz1', authorId: 'teacher' } }))
  expect(updateQuiz).not.toHaveBeenCalled()
})
