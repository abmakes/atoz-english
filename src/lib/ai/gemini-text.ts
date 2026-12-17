import { GoogleGenerativeAI, type Part } from '@google/generative-ai'

// Never include raw SDK errors in logs, worksheet reports or HTTP responses.
export async function generateText(apiKey: string, prompt: string | Part[]): Promise<string> {
  if (typeof prompt === 'string' && prompt.length > 100_000) throw new Error('Prompt too long')
  try {
    const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({
      model: 'gemini-2.5-flash-lite',
      generationConfig: { maxOutputTokens: 8192 },
    })
    const result = await model.generateContent(prompt, { timeout: 40_000 })
    return result.response.text()
  } catch (error) {
    const status = error instanceof Error && 'status' in error ? error.status : undefined
    throw Object.assign(new Error('Gemini request failed. Check your provider settings and try again.'), { status })
  }
}
