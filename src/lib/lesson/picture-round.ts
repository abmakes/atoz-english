import { normalizeImageKeyword } from '@/lib/images/inventory'
import type { LibraryImage } from '@/lib/images/library-search'

export interface PictureDraft {
  imageUrl: string
  question: string
  answers: string[]
  correctAnswer: string
}

const key = (word: string) => normalizeImageKeyword(word).replace(/[.!?]+$/, '').trim()

export function pictureTerms(text: string) {
  return [...new Set(text.split(/[,;\n]/).map(key).filter(Boolean))]
}

export function validPictureDraft(picture: PictureDraft) {
  const choices = picture.answers.map(key)
  return Boolean(picture.question.trim() && choices.every(Boolean) &&
    new Set(choices).size === choices.length && choices.includes(key(picture.correctAnswer)))
}

// A scene tagged with two of the target words would make both answers defensible.
// Tags are only a first pass. The teacher confirms every picture before insertion.
export function pictureChoice(words: string[], target: string, image: LibraryImage): PictureDraft | null {
  const tags = new Set([image.searchTerm ?? '', ...image.tags].map(key))
  if (!tags.has(target) || !words.includes(target)) return null
  const start = words.indexOf(target)
  const distractors = [...words.slice(start + 1), ...words.slice(0, start)].filter(word => !tags.has(word))
  if (distractors.length < 2) return null
  const answers = distractors.slice(0, 2)
  answers.splice(start % 3, 0, target)
  return { imageUrl: image.blobUrl, question: 'Which word matches the picture?', answers, correctAnswer: target }
}

export function pictureMatches(words: string[], images: LibraryImage[]) {
  return words.map(term => ({
    term,
    choices: images.flatMap(image => {
      const draft = pictureChoice(words, term, image)
      return draft ? [draft] : []
    }).slice(0, 4),
  }))
}

export function firstPicturePerWord(matches: ReturnType<typeof pictureMatches>, pictures: PictureDraft[]) {
  const used = new Set(pictures.map(picture => picture.imageUrl))
  const selected: PictureDraft[] = []
  for (const { term, choices } of matches) {
    if (pictures.length + selected.length >= 6) break
    if (pictures.some(picture => key(picture.correctAnswer) === term)) continue
    const choice = choices.find(item => !used.has(item.imageUrl))
    if (choice) {
      used.add(choice.imageUrl)
      selected.push(choice)
    }
  }
  return selected
}
