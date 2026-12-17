import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/images/generate-sheet/route'
import { createDeterministicStandaloneSheets } from '@/lib/images/generation'

const { authorize, reserve, provider } = vi.hoisted(() => ({
  authorize: vi.fn(), reserve: vi.fn(), provider: vi.fn(),
}))
vi.mock('@/lib/auth', () => ({ requireAuth: authorize, isUnauthorized: (value: unknown) => value instanceof Response }))
vi.mock('@/lib/billing/library-sheets', () => ({ reserveLibrarySheet: reserve }))

const words = ['Train', 'plane', 'motorbike', 'Ferry', 'taxi', 'Helicopter']
const request = (body: unknown) => new Request('http://localhost/api/images/generate-sheet', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})

describe('sponsored library picture generation', () => {
  beforeEach(() => {
    vi.stubEnv('GEMINI_QUIZ_API_KEY', 'platform-key')
    vi.stubEnv('BLOB_READ_WRITE_TOKEN', 'test')
    vi.stubGlobal('fetch', provider)
    authorize.mockResolvedValue({ userId: 'teacher' })
    reserve.mockResolvedValue(null)
  })
  afterEach(() => {
    vi.resetAllMocks()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('runs one curator prompt for six pictures and returns a private preview, skipping thought parts', async () => {
    provider.mockResolvedValue(Response.json({ candidates: [{ content: { parts: [
      { thought: true, inlineData: { mimeType: 'image/png', data: 'YWJj' } },
      { inlineData: { mimeType: 'image/png', data: 'ZmluYWw=' } },
    ] } }] }))
    const response = await POST(request({ words }))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(await response.text()).toBe('final')
    expect(reserve).toHaveBeenCalledWith('teacher')
    expect(provider).toHaveBeenCalledTimes(1)
    const init = provider.mock.calls[0][1]
    expect(init.headers['x-goog-api-key']).toBe('platform-key')
    const payload = JSON.parse(init.body)
    const [sheet] = createDeterministicStandaloneSheets({
      words: words.map(word => word.toLowerCase()), style: 'comedic', standalone: true, sheets: 1,
    })
    expect(payload.contents[0].parts[0].text).toBe(sheet.prompt)
    expect(payload.generationConfig.imageConfig.aspectRatio).toBe('3:2')
  })

  it('does not accept raw prompts, repeated terms, personal details or excess words', async () => {
    for (const body of [{ words, prompt: 'other' }, { words: ['cat', 'Cat', 'bus'] }, { words: ['a@b.com', 'bus', 'car'] },
      { words: words.concat('ship') }, { words: ['plane', 'bus'] }]) {
      expect((await POST(request(body))).status).toBe(400)
    }
    expect(provider).not.toHaveBeenCalled()
    expect(reserve).not.toHaveBeenCalled()
  })

  it('requires an active account and available quota before calling the provider', async () => {
    authorize.mockResolvedValueOnce(new Response(null, { status: 401 }))
    expect((await POST(request({ words }))).status).toBe(401)
    expect(reserve).not.toHaveBeenCalled()
    reserve.mockResolvedValueOnce(new Response(null, { status: 429 }))
    expect((await POST(request({ words }))).status).toBe(429)
    expect(provider).not.toHaveBeenCalled()
  })

  it('handles a provider reply with no image', async () => {
    provider.mockResolvedValue(Response.json({ candidates: [] }))
    expect((await POST(request({ words }))).status).toBe(502)
  })
})
