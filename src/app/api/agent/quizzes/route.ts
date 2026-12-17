import { createHash, timingSafeEqual } from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma, withDatabaseRetry } from '@/lib/prisma'
import { revalidateQuizCatalog } from '@/lib/quiz-catalog'
import { quizCreateData } from '@/lib/quiz-create'
import { normalizeDiscoveryTags } from '@/lib/taxonomy/quiz-taxonomy'
import { QuestionType } from '@/types/question_types'

const text = (maxLength: number) => z.string().trim().min(1).max(maxLength)
  .refine((value) => !value.includes('\0'), 'Text cannot contain a null character')

const questionSchema = z.object({
  question: text(500),
  answers: z.array(text(200)).min(2).max(4),
  correctAnswer: text(200),
}).strict().superRefine(({ answers, correctAnswer }, ctx) => {
  if (new Set(answers.map((answer) => answer.toLowerCase())).size !== answers.length) {
    ctx.addIssue({ code: 'custom', path: ['answers'], message: 'Answer choices must be distinct' })
  }
  if (!answers.includes(correctAnswer)) {
    ctx.addIssue({ code: 'custom', path: ['correctAnswer'], message: 'Use the exact text of an answer choice' })
  }
})

const quizSchema = z.object({
  requestId: z.string().uuid().transform((id) => id.toLowerCase()),
  title: text(120),
  description: z.string().trim().max(1000)
    .refine((value) => !value.includes('\0'), 'Text cannot contain a null character')
    .default(''),
  tags: z.array(text(60)).max(12).default([]).transform(normalizeDiscoveryTags),
  questions: z.array(questionSchema).min(1).max(40),
}).strict()

const quizSelect = { id: true, title: true, questionCount: true } as const

function sha256(value: string) {
  return createHash('sha256').update(value).digest()
}

export async function POST(request: Request) {
  const key = process.env.QUIZ_AGENT_API_KEY?.trim()
  const authorId = process.env.QUIZ_AGENT_AUTHOR_ID?.trim()
  if (!key || key.length < 32 || !authorId) {
    return NextResponse.json({ error: 'Quiz agent API is disabled' }, { status: 503 })
  }

  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token || !timingSafeEqual(sha256(token), sha256(key))) {
    return NextResponse.json({ error: 'Unauthorized' }, {
      status: 401,
      headers: { 'WWW-Authenticate': 'Bearer' },
    })
  }

  const contentType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    return NextResponse.json({ error: 'Expected application/json' }, { status: 415 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Malformed JSON' }, { status: 400 })
  }

  const result = quizSchema.safeParse(body)
  if (!result.success) {
    const issues = result.error.issues.map(({ path, message }) => ({ path, message }))
    return NextResponse.json({ error: 'Invalid quiz', issues }, { status: 422 })
  }

  const { requestId, ...quiz } = result.data
  const payloadHash = sha256(JSON.stringify(quiz)).toString('hex')
  const quizType = QuestionType.MULTIPLE_CHOICE
  const quizData = quizCreateData({
    ...quiz,
    authorId,
    quizType,
    questions: quiz.questions.map((question) => ({ ...question, type: quizType })),
  })

  try {
    const account = await prisma.billingAccount.findUnique({ where: { userId: authorId }, select: { suspended: true } })
    if (account?.suspended) return NextResponse.json({ error: 'Account suspended' }, { status: 403 })
    const saved = await withDatabaseRetry(async () => {
      try {
        const created = await prisma.quiz.create({
          data: { ...quizData, agentRequest: { create: { authorId, requestId, payloadHash } } },
          select: quizSelect,
        })
        return { created: true, payloadHash, quiz: created }
      } catch (error) {
        if (typeof error !== 'object' || !error || !('code' in error) || error.code !== 'P2002') throw error

        // The unique receipt is written atomically with the quiz and questions.
        const receipt = await prisma.quizAgentRequest.findUnique({
          where: { authorId_requestId: { authorId, requestId } },
          select: { payloadHash: true, quiz: { select: quizSelect } },
        })
        if (!receipt) throw error
        return { created: false, ...receipt }
      }
    }, 'Creating agent quiz')

    if (saved.payloadHash !== payloadHash) {
      return NextResponse.json({ error: 'This requestId was already used with different quiz content' }, { status: 409 })
    }
    if (!saved.quiz) {
      return NextResponse.json({ error: 'The quiz created by this request was deleted' }, { status: 410 })
    }

    revalidateQuizCatalog()
    const siteUrl = new URL(request.url)
    const host = request.headers.get('host')
    if (host) {
      // Next.js may construct request.url with the internal server hostname.
      siteUrl.port = ''
      siteUrl.host = host
    }
    const playUrl = new URL(`/games/${saved.quiz.id}`, siteUrl).href
    const editUrl = new URL(`/quizzes/${saved.quiz.id}/edit`, siteUrl).href
    return NextResponse.json({
      data: { ...saved.quiz, playUrl, editUrl },
    }, { status: saved.created ? 201 : 200 })
  } catch (error) {
    console.error('Failed to save agent quiz:', error)
    return NextResponse.json({ error: 'Failed to save quiz. Retry with the same requestId.' }, { status: 500 })
  }
}
