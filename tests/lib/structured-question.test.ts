import { describe, expect, it } from 'vitest'
import { generationBriefSchema } from '@/lib/ai/generation-brief'
import { parseImportedQuestionsJson } from '@/lib/ai/prompt-import'
import { parseSortingQuestions, sortingGenerationPrompt } from '@/lib/ai/sorting-generation'
import { worksheetPrompt } from '@/lib/lesson/worksheet-generation'
import { normalizeStructuredAnswer, savedQuizHref } from '@/lib/structured-question'
import { QuestionType } from '@/types/question_types'

describe('structured question authoring', () => {
  it('opens worksheet setup for a saved word-order quiz', () => {
    expect(savedQuizHref('quiz-1', QuestionType.SORTING)).toBe('/quizzes/quiz-1/lesson?check=worksheet')
    expect(savedQuizHref('quiz-1', QuestionType.MATCHING)).toBe('/quizzes?tab=published')
    expect(savedQuizHref('quiz-1', QuestionType.MULTIPLE_CHOICE)).toBe('/games/quiz-1')
  })

  it('keeps repeated words and their authored order', () => {
    const words = ['I', 'think', 'I', 'can', 'swim.']
    expect(normalizeStructuredAnswer(QuestionType.SORTING, JSON.stringify(words))).toEqual({
      answers: words,
      correctAnswer: JSON.stringify(words),
    })
    expect(normalizeStructuredAnswer(QuestionType.SORTING, '["I"," "]')).toBeNull()
    expect(normalizeStructuredAnswer(QuestionType.SORTING, '["I"]')).toBeNull()
  })

  it('accepts matching pairs in the current and legacy formats', () => {
    const pairs = [
      { left: 'cat', right: 'kitten' },
      { prompt: 'dog', answer: 'puppy' },
    ]
    expect(normalizeStructuredAnswer(QuestionType.MATCHING, JSON.stringify(pairs))).toEqual({
      answers: ['cat', 'kitten', 'dog', 'puppy'],
      correctAnswer: JSON.stringify([{ left: 'cat', right: 'kitten' }, { left: 'dog', right: 'puppy' }]),
    })
    expect(normalizeStructuredAnswer(QuestionType.MATCHING, '[null]')).toBeNull()
  })

  it('imports written word-order and matching answers without multiple-choice options', () => {
    const [sorting] = parseImportedQuestionsJson(
      '[{"question":"Put the words in order.","correctAnswer":["She","can","swim."]}]',
      QuestionType.SORTING
    )
    expect(sorting).toMatchObject({ type: QuestionType.SORTING, answers: ['She', 'can', 'swim.'] })
    const [matching] = parseImportedQuestionsJson(
      '[{"question":"Match.","correctAnswer":[{"left":"bird","right":"nest"}]}]',
      QuestionType.MATCHING
    )
    expect(matching).toMatchObject({ type: QuestionType.MATCHING, answers: ['bird', 'nest'] })
  })

  it('validates AI word-order output and grounds the prompt in the teacher’s model', () => {
    const brief = generationBriefSchema.parse({
      level: 'PRE_A1',
      modelSentence: 'Mia is drawing a cat.',
      teacherNotes: 'Present continuous',
      numberOfQuestions: 2,
    })
    expect(sortingGenerationPrompt(brief)).toContain('subject + am/is/are + verb-ing')
    expect(sortingGenerationPrompt(brief)).toContain('Mia is drawing a cat.')
    expect(parseSortingQuestions('[["Mia","is","drawing."],["Sam","is","reading."]]', 2)).toHaveLength(2)
    expect(() => parseSortingQuestions('[["Mia","is","drawing."],["Mia","is","drawing."]]', 2)).toThrow()
  })

  it('gives the worksheet model the ordered example and keeps it out of picture choices', () => {
    const prompt = worksheetPrompt({
      level: 'PRE_A1',
      grammar: ['Present Continuous'],
      questions: [{
        id: 'sort-1',
        question: 'Put the words in order.',
        correctAnswer: '["Sam","is","reading."]',
        answers: ['Sam', 'is', 'reading.'],
        imageUrl: '/images/classroom.webp',
        type: QuestionType.SORTING,
      }],
    }, { choice: 1, gap: 0, circle: 0, rewrite: 0, jumble: 0, long: 0, sentenceMode: 'jumbled' }, '')
    expect(prompt).toContain('Quiz lines, with the answer filled in: ["Sam is reading."]')
    expect(prompt).toContain('Pictures the student can see (id and what each picture shows): []')
    expect(prompt).toContain('Use one short clause with a concrete subject and action.')
  })
})
