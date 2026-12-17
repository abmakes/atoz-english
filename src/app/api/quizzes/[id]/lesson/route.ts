import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { Prisma } from '../../../../../../prisma/app/generated/prisma/client'
import { requireAuth, isUnauthorized } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { finishWorksheetSentence } from '@/lib/lesson/assess'
import { readWorksheetSectionStyle, worksheetSectionStyleSchema } from '@/lib/lesson/worksheet-style'
import { ensureLessonKitTable } from '@/lib/lesson/lesson-kit-table'
import { studentThoughtPath } from '@/lib/lesson/thought-assignment'

const worksheetActivitySchema = z.enum(['gap', 'question', 'choice', 'rewrite', 'circle', 'matching', 'practice'])
const verificationSchema = z.enum(['checked', 'review', 'unchecked', 'open']).optional()

const worksheetItemSchema = z.object({
  questionId: z.string().optional(),
  line: z.string().trim().min(1).max(500),
  imageUrl: z.string().nullable().optional(),
  choices: z.array(z.string().max(200)).max(4),
  activity: worksheetActivitySchema.optional(),
  exercise: z.string().max(80).optional(),
  instruction: z.string().max(200).optional(),
  bank: z.string().max(60).optional(),
  answer: z.string().max(500).optional(),
  example: z.boolean().optional(),
  warning: z.string().max(300).optional(),
  verification: verificationSchema,
  accepted: z.boolean().optional(),
  sectionId: z.string().max(80).optional(),
  sectionStyle: worksheetSectionStyleSchema.optional(),
  task: z.enum(['jumbled', 'cues']).optional(),
  held: z.boolean().optional(),
})

const sentenceSchema = z.object({
  questionId: z.string().optional(),
  text: z.string().trim().min(1).max(500),
  imageUrl: z.string().nullable().optional(),
})

const commitSchema = z.discriminatedUnion('target', [
  z.object({
    target: z.literal('worksheet'),
    items: z.array(worksheetItemSchema).max(60),
  }),
  z.object({
    target: z.literal('sentence-builder'),
    items: z.array(sentenceSchema).min(1).max(40),
  }),
])

const storedWorksheetSchema = z.object({
  questionId: z.string().optional(),
  line: z.string(),
  imageUrl: z.string().nullable().optional(),
  choices: z.array(z.string()).optional(),
  activity: worksheetActivitySchema.optional(),
  exercise: z.string().max(80).optional(),
  instruction: z.string().max(200).optional(),
  bank: z.string().max(60).optional(),
  answer: z.string().max(500).optional(),
  example: z.boolean().optional(),
  warning: z.string().max(300).optional(),
  verification: verificationSchema,
  accepted: z.boolean().optional(),
  sectionId: z.string().max(80).optional(),
  sectionStyle: z.unknown().optional(),
  task: z.enum(['jumbled', 'cues']).optional(),
  held: z.boolean().optional(),
})

const storedSentenceSchema = z.object({
  text: z.string(),
  imageUrl: z.string().optional(),
  questionId: z.string().optional(),
})

function readWorksheetItems(value: unknown) {
  const parsed = z.array(storedWorksheetSchema).safeParse(value)
  if (!parsed.success) return []
  return parsed.data.map((item) => ({
    questionId: item.questionId,
    line: finishWorksheetSentence(item.line),
    imageUrl: item.imageUrl || undefined,
    choices: item.choices ?? [],
    activity: item.activity,
    exercise: item.exercise,
    instruction: item.instruction,
    bank: item.bank,
    answer: item.answer,
    example: item.example,
    warning: item.warning,
    verification: item.verification,
    accepted: item.accepted,
    sectionId: item.sectionId,
    sectionStyle: readWorksheetSectionStyle(item.sectionStyle),
    task: item.task,
    held: item.held,
  }))
}

function readSentences(value: unknown) {
  const parsed = z.array(storedSentenceSchema).safeParse(value)
  if (!parsed.success) return []
  return parsed.data
}

function lessonPayload(lesson: {
  id: string
  title: string
  worksheetItems: unknown
  sentences: unknown
  thoughtChallenge?: {
    id: string
    title: string
    prompt: string
    shareToken: string
    status: string
  } | null
}) {
  const thought = lesson.thoughtChallenge
  return {
    id: lesson.id,
    title: lesson.title,
    worksheetItems: readWorksheetItems(lesson.worksheetItems),
    sentences: readSentences(lesson.sentences),
    thought: thought
      ? {
          id: thought.id,
          title: thought.title,
          prompt: thought.prompt,
          shareToken: thought.shareToken,
          status: thought.status,
          studentPath: studentThoughtPath(thought.shareToken),
        }
      : null,
  }
}

async function lessonWithThought(quizId: string) {
  try {
    return await prisma.lessonKit.findUnique({
      where: { quizId },
      include: { thoughtChallenge: true },
    })
  } catch (error) {
    if (!missingLessonTable(error) && !missingThoughtColumn(error)) throw error
    await ensureLessonKitTable()
    return prisma.lessonKit.findUnique({
      where: { quizId },
      include: { thoughtChallenge: true },
    })
  }
}

function missingThoughtColumn(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /thoughtChallengeId/i.test(message)
}

async function ownedQuiz(quizId: string, userId: string) {
  const quiz = await prisma.quiz.findUnique({
    where: { id: quizId },
    include: { questions: true },
  })
  if (!quiz) return { error: NextResponse.json({ error: 'Quiz not found' }, { status: 404 }) }
  if (quiz.authorId !== userId) {
    return { error: NextResponse.json({ error: 'This quiz is not on your profile.' }, { status: 403 }) }
  }
  return { quiz }
}

function missingLessonTable(error: unknown): boolean {
  const code =
    typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : ''
  const message = error instanceof Error ? error.message : String(error)
  return code === 'P2021' || (/lessonkit/i.test(message) && /does not exist/i.test(message))
}

async function upsertLesson(input: {
  userId: string
  quizId: string
  title: string
  worksheetItems?: Prisma.InputJsonValue
  sentences?: Prisma.InputJsonValue
}) {
  const create = {
    authorId: input.userId,
    quizId: input.quizId,
    title: input.title,
    worksheetItems: input.worksheetItems ?? [],
    sentences: input.sentences ?? [],
  }
  const update =
    input.worksheetItems !== undefined
      ? { worksheetItems: input.worksheetItems }
      : input.sentences !== undefined
        ? { sentences: input.sentences }
        : {}
  try {
    return await prisma.lessonKit.upsert({
      where: { quizId: input.quizId },
      create,
      update,
    })
  } catch (error) {
    if (!missingLessonTable(error)) throw error
    await ensureLessonKitTable()
    return prisma.lessonKit.upsert({
      where: { quizId: input.quizId },
      create,
      update,
    })
  }
}

function quizPayload(quiz: {
  id: string
  title: string
  description: string | null
  imageUrl: string | null
  tags: string[]
  questions: Array<{
    id: string
    question: string
    answers: string[]
    correctAnswer: string
    type: string
    imageUrl: string | null
  }>
}) {
  return {
    id: quiz.id,
    title: quiz.title,
    description: quiz.description,
    imageUrl: quiz.imageUrl,
    tags: quiz.tags,
    questions: quiz.questions.map((question) => ({
      id: question.id,
      question: question.question,
      answers: question.answers,
      correctAnswer: question.correctAnswer,
      type: question.type,
      imageUrl: question.imageUrl,
    })),
  }
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireAuth()
    if (isUnauthorized(authResult)) return authResult

    const owned = await ownedQuiz(id, authResult.userId)
    if (owned.error) return owned.error
    const quiz = owned.quiz

    await upsertLesson({
      userId: authResult.userId,
      quizId: quiz.id,
      title: quiz.title,
    })
    const lesson = await lessonWithThought(quiz.id)
    if (!lesson) {
      return NextResponse.json({ error: 'Failed to open this lesson.' }, { status: 500 })
    }

    return NextResponse.json({
      data: {
        quiz: quizPayload(quiz),
        lesson: lessonPayload(lesson),
      },
    })
  } catch (error) {
    console.error(`API Error in GET /api/quizzes/${id}/lesson:`, error)
    return NextResponse.json({ error: 'Failed to open this lesson.' }, { status: 500 })
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  try {
    const authResult = await requireAuth()
    if (isUnauthorized(authResult)) return authResult

    const parsed = commitSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Approve at least one item before continuing.', details: parsed.error.flatten() },
        { status: 400 }
      )
    }

    const owned = await ownedQuiz(id, authResult.userId)
    if (owned.error) return owned.error
    const quiz = owned.quiz

    const worksheetItems =
      parsed.data.target === 'worksheet'
        ? (parsed.data.items as unknown as Prisma.InputJsonValue)
        : undefined
    const sentences =
      parsed.data.target === 'sentence-builder'
        ? (parsed.data.items as unknown as Prisma.InputJsonValue)
        : undefined

    await upsertLesson({
      userId: authResult.userId,
      quizId: quiz.id,
      title: quiz.title,
      worksheetItems,
      sentences,
    })
    const lesson = await lessonWithThought(quiz.id)
    if (!lesson) {
      return NextResponse.json({ error: 'Failed to save the approved items.' }, { status: 500 })
    }

    return NextResponse.json({
      data: {
        quiz: quizPayload(quiz),
        lesson: lessonPayload(lesson),
      },
    })
  } catch (error) {
    console.error(`API Error in POST /api/quizzes/${id}/lesson:`, error)
    return NextResponse.json({ error: 'Failed to save the approved items.' }, { status: 500 })
  }
}
