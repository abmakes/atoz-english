import { normalizeImageKeyword, type InventoryImage } from '@/lib/images/inventory'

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
export function pictureChoice(words: string[], target: string, image: InventoryImage): PictureDraft | null {
  const tags = new Set([image.searchTerm ?? '', ...image.tags].map(key))
  if (!tags.has(target) || !words.includes(target)) return null
  const start = words.indexOf(target)
  const distractors = [...words.slice(start + 1), ...words.slice(0, start)].filter(word => !tags.has(word))
  if (distractors.length < 2) return null
  const answers = distractors.slice(0, 2)
  answers.splice(start % 3, 0, target)
  return { imageUrl: image.blobUrl, question: 'Which word matches the picture?', answers, correctAnswer: target }
}
