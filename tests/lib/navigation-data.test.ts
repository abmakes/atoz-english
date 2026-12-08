import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCatalogEngagement, getPublicQuizCatalog } from '@/lib/quiz-catalog'
import { getQuizPickerSummary } from '@/lib/quiz-summary'

const database = vi.hoisted(() => ({
  quiz: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  question: { findMany: vi.fn() },
  quizLike: { findMany: vi.fn() },
  quizFavorite: { findMany: vi.fn() },
}))

vi.mock('@/lib/prisma', () => ({
  prisma: database,
  withDatabaseRetry: (operation: () => unknown) => operation(),
}))

vi.mock('next/cache', () => ({
  unstable_cache: (operation: unknown) => operation,
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

const quiz = {
  id: 'quiz-1',
  title: 'Animals',
  quizType: 'MULTIPLE_CHOICE',
  description: null,
  imageUrl: null,
  tags: [],
  statistics: null,
  defaultSettings: null,
  authorId: 'teacher-1',
  createdAt: new Date('2026-01-01'),
  questionCount: 1,
}

beforeEach(() => vi.resetAllMocks())

describe('navigation data', () => {
  it('loads the public catalog with a single card query and no backfill', async () => {
    database.quiz.findMany.mockResolvedValue([quiz])

    await expect(getPublicQuizCatalog()).resolves.toMatchObject([{ id: quiz.id, questionCount: 1 }])
    expect(database.quiz.findMany).toHaveBeenCalledTimes(1)
    expect(database.quiz.findMany.mock.calls[0][0].select).not.toHaveProperty('questions')
    expect(database.question.findMany).not.toHaveBeenCalled()
    expect(database.quiz.update).not.toHaveBeenCalled()
  })

  it('still computes eligibility when opening a quiz saved without playability', async () => {
    database.quiz.findUnique.mockResolvedValue({ ...quiz, playability: null, questionCount: 0 })
    database.question.findMany.mockResolvedValue([
      { type: 'MULTIPLE_CHOICE', answers: ['Cat', 'Dog'], correctAnswer: 'Cat' },
    ])

    await expect(getQuizPickerSummary(quiz.id)).resolves.toMatchObject({
      id: quiz.id,
      questionCount: 1,
      playability: { splashDash: { eligible: true } },
    })
    expect(database.question.findMany).toHaveBeenCalledWith({
      where: { quizId: quiz.id },
      select: { type: true, answers: true, correctAnswer: true },
    })
    expect(database.quiz.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: quiz.id },
      data: expect.objectContaining({ questionCount: 1 }),
    }))
  })

  it('returns only the signed-in teacher’s liked and favorited quiz IDs', async () => {
    database.quizLike.findMany.mockResolvedValue([{ quizId: 'quiz-1' }])
    database.quizFavorite.findMany.mockResolvedValue([{ quizId: 'quiz-2' }])

    await expect(getCatalogEngagement('teacher-1')).resolves.toEqual({
      likedIds: ['quiz-1'],
      favoriteIds: ['quiz-2'],
    })
    const query = { where: { userId: 'teacher-1' }, select: { quizId: true } }
    expect(database.quizLike.findMany).toHaveBeenCalledWith(query)
    expect(database.quizFavorite.findMany).toHaveBeenCalledWith(query)
  })
})
