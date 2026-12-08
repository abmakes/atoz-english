import { describe, expect, it } from 'vitest'
import { readQuizSaveResponse } from '@/lib/quiz-save-response'

describe('readQuizSaveResponse', () => {
  it('reports a gateway timeout even if the host returns plain text', async () => {
    const response = new Response('An error occurred with your deployment', { status: 504 })
    await expect(readQuizSaveResponse(response)).rejects.toThrow('too long to confirm the save')
  })

  it('shows the quiz API error when it returns JSON', async () => {
    const response = Response.json({ error: 'Invalid input data' }, { status: 400 })
    await expect(readQuizSaveResponse(response)).rejects.toThrow('Invalid input data')
  })

  it('requires confirmation of which quiz was saved', async () => {
    await expect(readQuizSaveResponse(Response.json({ data: { id: 'quiz-1' } })))
      .resolves.toBe('quiz-1')
    await expect(readQuizSaveResponse(Response.json({})))
      .rejects.toThrow('did not confirm the save')
  })
})
