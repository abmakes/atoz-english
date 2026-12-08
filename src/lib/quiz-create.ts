import { Prisma } from '../../prisma/app/generated/prisma/client'
import { CATALOG_PLACEHOLDER_IMAGE } from '@/lib/quiz-catalog-card'
import { emptyStatisticsJson } from '@/lib/quiz-statistics'
import { quizPlayabilityFields } from '@/lib/quiz-summary'

type QuizQuestionInput = Pick<
  Prisma.QuestionCreateWithoutQuizInput,
  'question' | 'answers' | 'correctAnswer' | 'imageUrl' | 'type'
>

interface QuizCreateInput {
  authorId: string
  title: string
  description?: string
  imageUrl?: string
  quizType: NonNullable<Prisma.QuizCreateInput['quizType']>
  tags?: string[]
  statistics?: Prisma.InputJsonValue
  defaultSettings?: Prisma.InputJsonValue
  questions: Array<QuizQuestionInput & { answers: string[] }>
}

export function quizCreateData(input: QuizCreateInput): Prisma.QuizCreateInput {
  return {
    authorId: input.authorId,
    title: input.title,
    description: input.description || null,
    imageUrl: input.imageUrl || CATALOG_PLACEHOLDER_IMAGE,
    quizType: input.quizType,
    tags: input.tags ?? [],
    statistics: input.statistics ?? emptyStatisticsJson(),
    defaultSettings: input.defaultSettings ?? Prisma.JsonNull,
    ...quizPlayabilityFields(input.quizType, input.questions),
    questions: {
      create: input.questions.map((question) => ({
        ...question,
        imageUrl: question.imageUrl || CATALOG_PLACEHOLDER_IMAGE,
      })),
    },
  }
}
