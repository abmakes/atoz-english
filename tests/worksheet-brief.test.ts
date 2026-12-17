import { describe, expect, it } from 'vitest'
import {
  extractPage, looksLikeExample, suggestedPictureWords, worksheetBrief, worksheetStarters,
} from '@/lib/lesson/worksheet-brief'
import { worksheetPrompt } from '@/lib/lesson/worksheet-generation'

const blank = { title: '', level: 'A1' as const, notes: '', grammar: '', tags: [], pictures: [], pageText: '' }

describe('quick worksheet creation', () => {
  it('only needs one topic, one grammar tag, or one short note', () => {
    expect(worksheetBrief(blank).ready).toBe(false)
    expect(worksheetBrief({ ...blank, tags: ['Animals'] })).toMatchObject({ title: 'Animals', ready: true, source: expect.stringContaining('Animals') })
    expect(worksheetBrief({ ...blank, tags: ['Past Simple'] })).toMatchObject({ title: 'Past Simple', ready: true, grammar: 'Past Simple' })
    expect(worksheetBrief({ ...blank, notes: 'city transport' })).toMatchObject({ title: 'City transport', ready: true })
  })

  it('uses a sample as a pattern, without printing it in the title', () => {
    const notes = 'Can a crocodile fly?\nCan a shark swim?'
    const brief = worksheetBrief({ ...blank, notes })
    expect(looksLikeExample(notes)).toBe(true)
    expect(brief.title).not.toContain('crocodile')
    expect(brief.ready).toBe(true)
    const prompt = worksheetPrompt({ ...brief, sourceText: brief.source, questions: [], grammar: [] },
      { choice: 3, gap: 2, circle: 0, rewrite: 0, jumble: 0, long: 0, sentenceMode: 'cues' }, '')
    expect(prompt).toContain('Can a crocodile fly? Can a shark swim?')
    expect(prompt).toContain('same language pattern')
    expect(prompt).toContain('Do not answer the sample')
  })

  it.each(worksheetStarters)('starts $label from one press and allows edits', starter => {
    const brief = worksheetBrief({ ...blank, notes: starter.example })
    expect(brief.title).toBe(starter.label)
    expect(brief.grammar).toContain(starter.grammar)
    expect(brief.source).toContain(starter.topic)
    expect(looksLikeExample(starter.example)).toBe(true)
    expect(worksheetBrief({ ...blank, notes: 'new subject' }).grammar).toBe('')
  })

  it('retains the teacher input when a lesson page supplies new vocabulary and a level', () => {
    const page = extractPage({
      suggestedLevel: 'A2', topics: ['Food & Drink'], grammarFocus: ['Quantifiers'],
      keyVocabulary: ['apple', 'banana', 'pear'], lessonSummary: 'At a market.',
      sentencePatterns: ['How many pears are there?'], teacherNotesDraft: 'Use shopping contexts.',
      questionStyles: [],
    })
    const input = { ...blank, pageText: page.text, level: page.level, tags: page.tags, vocabulary: page.vocabulary,
      notes: 'Include prices', title: 'My class' }
    const brief = worksheetBrief(input)
    expect(brief).toMatchObject({ title: 'My class', level: 'A2', grammar: 'Quantifiers', ready: true })
    for (const phrase of ['Include prices', 'How many pears are there?', 'Use shopping contexts.', 'apple, banana, pear', 'Food & Drink']) {
      expect(brief.source).toContain(phrase)
    }
    expect(worksheetBrief({ ...input, vocabulary: ['apple', 'pear'] }).source).not.toContain('banana')
    expect(suggestedPictureWords(input.notes, page.vocabulary)).toEqual(page.vocabulary)
  })

  it('suggests pictures for a vocabulary list without treating teacher sentences as search terms', () => {
    expect(suggestedPictureWords('pear, apple, ICE CREAM, pear', [])).toEqual(['pear', 'apple', 'ice cream'])
    expect(suggestedPictureWords('Can a crocodile fly?', [])).toEqual([])
    expect(suggestedPictureWords('', ['one','two','three','four','five','six','seven'])).toHaveLength(6)
  })

  it('does not truncate long notes or silently remove the end of a scanned page', () => {
    const notes = 'a'.repeat(4000)
    expect(worksheetBrief({ ...blank, notes }).error).toBe('')
    expect(worksheetBrief({ ...blank, notes, pageText: 'fish' }).error).toContain('5 characters')
  })
})
