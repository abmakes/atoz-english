import { describe, expect, it } from 'vitest'
import { firstPicturePerWord, pictureChoice, pictureMatches, pictureTerms, validPictureDraft } from '@/lib/lesson/picture-round'
import { generateWorksheet } from '@/lib/lesson/worksheet-generation'

const image = { id: '1', filename: 'a.webp', blobUrl: '/a.webp', searchTerm: 'Red fruit', tags: [' Apple ', 'banana'] }
const words = pictureTerms('apple, banana, pear, peach')

describe('picture vocabulary', () => {
  it('adds one choice per transport word, keeping existing questions and avoiding repeated panels', () => {
    const terms = pictureTerms('Train, plane, motorbike, Ferry, taxi, Helicopter')
    const images = terms.map((word, i) => ({ ...image, id: String(i), tags: [word], blobUrl: '/' + word }))
    const matches = pictureMatches(terms, [...images, ...images])
    const all = firstPicturePerWord(matches, [])
    expect(all.map(row => row.correctAnswer)).toEqual(terms)
    expect(all.every(validPictureDraft)).toBe(true)
    expect(firstPicturePerWord(matches, [all[1]])).toEqual(all.filter(row => row !== all[1]))
    const three = terms.slice(0, 3)
    expect(firstPicturePerWord(pictureMatches(three, images), [])).toHaveLength(3)
  })
  it('normalizes typed vocabulary, punctuation and duplicates without splitting phrases', () => {
    expect(pictureTerms('APPLE, apple!; Ice   Cream\npear, ')).toEqual(['apple', 'ice cream', 'pear'])
  })
  it('uses exact tags and excludes distractors depicted by the image', () => {
    expect(pictureChoice(words, 'apple', image)?.answers).toEqual(['apple', 'pear', 'peach'])
    expect(pictureChoice(words.slice(0, 3), 'apple', image)).toBeNull()
    expect(pictureChoice(words, 'pear', image)).toBeNull()
    expect(pictureChoice(words, 'apple', { ...image, tags: ['pineapple'] })).toBeNull()
  })
  it('rejects blank, duplicate or missing answers after teacher edits', () => {
    const draft = pictureChoice(words, 'apple', image)!
    expect(validPictureDraft(draft)).toBe(true)
    expect(validPictureDraft({ ...draft, correctAnswer: 'plum' })).toBe(false)
    expect(validPictureDraft({ ...draft, answers: ['Apple', ' apple.'] })).toBe(false)
    expect(validPictureDraft({ ...draft, answers: ['Apple', ' '] })).toBe(false)
  })
  it('preserves each picture with its own key through worksheet generation', async () => {
    const questions = words.map((word, index) => ({
      ...pictureChoice(words, word, { ...image, tags: [word], blobUrl: '/' + word + '.webp' })!,
      id: String(index),
    }))
    const rows = await generateWorksheet({ level: 'A1', questions, sections: ['choice'], solve: false,
      generate: async () => { throw Error('A curated round does not need an AI author') } })
    expect(rows).toHaveLength(4)
    for (const [i, row] of rows.entries()) {
      expect(row.imageUrl).toBe(questions[i].imageUrl)
      expect(row.correctAnswer.toLowerCase()).toBe(words[i])
      expect(row.choices).toContain(row.correctAnswer)
    }
  })
})
