import { z } from 'zod'
import type { GenerationBrief } from '@/lib/ai/generation-brief'
import { extractJsonPayload } from '@/lib/ai/prompt-import'
import { classroomGrammarGuidance } from '@/lib/lexicon/classroom-grammar'
import { sortingAnswer, WORD_ORDER_PROMPT } from '@/lib/structured-question'
import { QuestionType } from '@/types/question_types'

export function sortingGenerationPrompt(brief: GenerationBrief): string {
  const guide = classroomGrammarGuidance(
    brief.level,
    brief.grammarFocus,
    [brief.teacherNotes, brief.modelSentence, brief.lessonSummary].join(' ')
  )
  return `Write exactly ${brief.numberOfQuestions} original English word-order items for ${brief.level} learners.
Every item practises sentence grammar by putting words or short chunks in order.
Quiz title: ${brief.quizTitle}
Quiz description: ${brief.quizDescription}
Teacher's notes or lesson text: ${brief.teacherNotes || 'None'}
Model sentence: ${brief.modelSentence || 'None'}
Grammar targets: ${brief.grammarFocus.join(', ') || 'Infer from the teacher’s material'}
Level and focus: ${guide}
Use the model sentence as a pattern for new examples. Keep the intended structure and vary the people, verbs or nouns.
Each item must have one natural order. Avoid movable adverbs where alternative word orders would also be correct.
Use two to twelve short chunks. Keep a fixed expression together when separating its words would make the answer ambiguous.
Preserve normal capitalization and keep punctuation attached. Return only a JSON array of ordered string arrays.
Format example: [["Sam","can","jump."],["Mia","can","swim."]]`
}

export function parseSortingQuestions(raw: string, count: number) {
  const sentence = z.array(z.string().trim().min(1).max(80)).min(2).max(12)
    .refine((words) => new Set(words.map((word) => word.toLowerCase())).size > 1, 'Needs distinct chunks')
  const items = z.array(sentence)
    .length(count)
    .refine((rows) => new Set(rows.map((words) => words.join(' ').toLowerCase())).size === rows.length, 'Sentences must be unique')
    .parse(JSON.parse(extractJsonPayload(raw)))
  return items.map((words) => ({
    question: WORD_ORDER_PROMPT,
    ...sortingAnswer(words),
    type: QuestionType.SORTING,
    imageUrl: '/images/placeholder.webp',
    imageFile: null,
  }))
}
