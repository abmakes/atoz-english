import { del, put } from '@vercel/blob'
import { CATALOG_PLACEHOLDER_IMAGE } from '@/lib/quiz-catalog-card'

export class QuestionImageSaveError extends Error {
  constructor(message: string, readonly status: 400 | 502) {
    super(message)
  }
}

export async function saveQuizQuestionImages(questions: ReadonlyArray<{
  imageUrl?: string
  imageFile?: unknown
}>): Promise<string[]> {
  const images = questions.map(({ imageFile, imageUrl }, index) => {
    const file = imageFile instanceof File && imageFile.size > 0 ? imageFile : null
    if (!file && imageUrl?.trim().startsWith('blob:')) {
      throw new QuestionImageSaveError(`Reattach the image for question ${index + 1}. Its draft preview has expired.`, 400)
    }
    return { file, imageUrl }
  })

  const uploaded: string[] = []
  const saves = images.map(async ({ file, imageUrl }, index) => {
    if (!file) return imageUrl || CATALOG_PLACEHOLDER_IMAGE
    try {
      const blob = await put(`question-images/${file.name}`, file, { access: 'public', addRandomSuffix: true })
      uploaded.push(blob.url)
      return blob.url
    } catch (error) {
      console.error(`Image upload failed for question ${index + 1}:`, error)
      throw new QuestionImageSaveError(`Could not upload the image for question ${index + 1}. Please try saving again.`, 502)
    }
  })

  try {
    return await Promise.all(saves)
  } catch (error) {
    await Promise.allSettled(saves)
    if (uploaded.length > 0) {
      await del(uploaded).catch((cleanupError) => console.warn('Could not clean up incomplete question uploads:', cleanupError))
    }
    throw error
  }
}
