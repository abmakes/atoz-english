import type { LessonImageAnalysis } from '@/lib/ai/generation-brief'
import {
  levelLabelFromId, resolveGrammarTags, resolveTopicTags, type CefrLevelId,
} from '@/lib/taxonomy/quiz-taxonomy'
import { pictureTerms, type PictureDraft } from './picture-round'

export const worksheetStarters = [
  { label: 'Comparing animals', example: 'Which is faster, a rabbit or a snail?', grammar: 'Comparatives & Superlatives', topic: 'Animals' },
  { label: 'Past simple', example: 'Yesterday we ___ (go) to the park.', grammar: 'Past Simple', topic: 'Daily Routines' },
  { label: 'In my classroom', example: 'There ___ three pencils on the desk.', grammar: 'There is / There are', topic: 'School & Classroom' },
]

export function looksLikeExample(text: string) {
  const first = text.trim().split('\n')[0]
  return first.length <= 200 && (first.endsWith('?') || /_{2,}/.test(first))
}

export function extractPage(analysis: LessonImageAnalysis) {
  const tags = [...new Set([...analysis.topics, ...analysis.grammarFocus])]
  const text = [
    analysis.lessonSummary,
    ...analysis.sentencePatterns,
    analysis.teacherNotesDraft,
  ].filter(Boolean).join('\n')
  return { level: analysis.suggestedLevel, tags, text, vocabulary: analysis.keyVocabulary }
}

export function suggestedPictureWords(notes: string, vocabulary: string[]) {
  const candidates = vocabulary.length ? vocabulary : pictureTerms(notes)
  const words = candidates.filter(word => /^[\p{L} '-]{1,80}$/u.test(word) && word.split(/\s+/).length <= 3)
  if (!vocabulary.length && words.length !== candidates.length) return []
  return [...new Set(words.map(word => word.trim().toLowerCase()).filter(Boolean))].slice(0, 6)
}

export function worksheetBrief(input: {
  level: CefrLevelId
  tags: string[]
  notes: string
  pageText: string
  vocabulary?: string[]
  title: string
  grammar: string
  pictures: PictureDraft[]
}) {
  const { tags, pictures, level } = input
  const notes = input.notes.trim()
  const starter = worksheetStarters.find(item => item.example === notes.split('\n')[0].trim())
  const topics = resolveTopicTags(tags)
  const grammarTags = resolveGrammarTags(tags)
  // Keep free-form terms from a scan, even if the tag drawer does not list them.
  const other = tags.filter(tag => !resolveGrammarTags([tag]).length && !resolveTopicTags([tag]).length)
  const grammar = [...new Set([...grammarTags, ...other, input.grammar.trim(), starter?.grammar].filter(Boolean))].join(', ')
  const subjects = [...new Set([...topics, starter?.topic].filter(Boolean))]
  const source = [
    subjects.length ? 'Topics — ' + subjects.join(', ') : '',
    notes,
    input.pageText.trim(),
    input.vocabulary?.length ? 'Vocabulary — ' + input.vocabulary.join(', ') : '',
  ].filter(Boolean).join('\n')
  // Don't print an example, a completed sentence or a list of answers as the title.
  const simpleTopic = /^[\p{L}][\p{L}\d '&/-]{0,54}$/u.test(notes) && notes.split(/\s+/).length <= 6
  const automatic = starter?.label || [...subjects.slice(0, 1), grammarTags[0]].filter(Boolean).join(' · ') ||
    (simpleTopic ? notes[0].toUpperCase() + notes.slice(1) : '') ||
    (pictures.length && !source && !grammar ? 'Picture vocabulary' : levelLabelFromId(level) + ' English practice')
  const ready = Boolean(source || grammar || pictures.length || input.title.trim())
  const error = source.length > 4000 ? `Shorten the notes by ${source.length - 4000} characters.`
    : grammar.length > 500 ? 'Choose fewer grammar points or shorten the grammar notes.' : ''
  return { title: input.title.trim() || automatic, level, grammar, source, ready, error }
}
