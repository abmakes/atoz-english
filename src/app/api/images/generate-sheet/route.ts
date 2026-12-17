import { z } from 'zod'
import { isUnauthorized, requireAuth } from '@/lib/auth'
import { reserveLibrarySheet } from '@/lib/billing/library-sheets'
import { worksheetPictureSheet } from '@/lib/images/generation'
import { normalizeImageKeyword } from '@/lib/images/inventory'
import { isGenericVocabularyWord } from '@/lib/images/worksheet-images'
import { QUESTION_IMAGE_MAX_BYTES } from '@/lib/images/question-webp'

export const maxDuration = 90

const schema = z.object({
  words: z.array(z.string().max(80).transform(normalizeImageKeyword).refine(isGenericVocabularyWord))
    .min(3).max(6).refine(words => new Set(words).size === words.length),
}).strict()
const error = (message: string, status: number) => Response.json({ error: message }, { status })

export async function POST(request: Request) {
  const auth = await requireAuth()
  if (isUnauthorized(auth)) return auth
  if (!request.headers.get('content-type')?.startsWith('application/json')) return error('Expected JSON.', 415)
  const input = schema.safeParse(await request.json().catch(() => null))
  if (!input.success) return error('Use 3–6 different vocabulary terms of up to three words each.', 400)
  const apiKey = process.env.GEMINI_QUIZ_API_KEY
  if (!apiKey || !process.env.BLOB_READ_WRITE_TOKEN) return error('Library generation is not configured.', 503)
  const sheet = worksheetPictureSheet(input.data.words)
  const limited = await reserveLibrarySheet(auth.userId).catch(() =>
    error('Could not check the free picture allowance. Please try again later.', 503))
  if (limited) return limited
  try {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(70_000),
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: sheet.prompt }] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '3:2' } },
      }),
    })
    if (!response.ok) {
      console.error('Library picture provider returned HTTP', response.status)
      return error(response.status === 429 ? 'The image provider is busy. Try again later.' :
        'The image provider could not generate this sheet. Try different words or use the library.', 502)
    }
    type Part = { thought?: boolean; inlineData?: { mimeType: string; data: string } }
    const result = await response.json()
    const image = result.candidates?.[0]?.content?.parts?.find((part: Part) =>
      !part.thought && part.inlineData?.data && ['image/jpeg', 'image/png', 'image/webp'].includes(part.inlineData.mimeType)
    )?.inlineData
    if (!image) return error('No sheet was returned. Try simpler vocabulary.', 502)
    const bytes = Buffer.from(image.data, 'base64')
    if (!bytes.length || bytes.length > QUESTION_IMAGE_MAX_BYTES) return error('The image sheet was unusable. Try again.', 502)
    return new Response(bytes, { headers: { 'Content-Type': image.mimeType, 'Cache-Control': 'private, no-store' } })
  } catch {
    return error('Could not reach the image provider. Try again in a moment.', 502)
  }
}
