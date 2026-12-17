import { afterEach, expect, it, vi } from 'vitest'
import { openPrivateAudio, savePrivateAudio } from '@/lib/thoughts/audio-store'
import { GET } from '@/app/api/story-session/[token]/submissions/[submissionId]/audio/[order]/route'

const { put, get, findFirst } = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn(), findFirst: vi.fn() }))
vi.mock('@vercel/blob', () => ({ put, get, del: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { storyRecording: { findFirst } } }))
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

it('stores new audio privately and refuses to use a public fallback', async () => {
  vi.stubEnv('AUDIO_BLOB_READ_WRITE_TOKEN', '')
  await expect(savePrivateAudio('sample', Buffer.alloc(2), 'audio/ogg')).rejects.toThrow()
  expect(put).not.toHaveBeenCalled()
  vi.stubEnv('AUDIO_BLOB_READ_WRITE_TOKEN', 'private')
  const url = 'https://example.private.blob.vercel-storage.com/sample'
  put.mockResolvedValue({ url })
  expect(await savePrivateAudio('sample', Buffer.alloc(2), 'audio/ogg')).toBe(url)
  expect(put).toHaveBeenCalledWith('sample', expect.any(Buffer), expect.objectContaining({ access: 'private', token: 'private' }))
  await openPrivateAudio(url)
  expect(get).toHaveBeenCalledWith(url, expect.objectContaining({ access: 'private', token: 'private' }))
})

it('requires a matching active story, token, submission and panel before fetching audio', async () => {
  findFirst.mockResolvedValue(null)
  const response = await GET(new Request('https://example.org'), { params: Promise.resolve({ token: 't', submissionId: 's', order: '1' }) })
  expect(response.status).toBe(404)
  expect(findFirst.mock.calls[0][0].where).toEqual({
    submissionId: 's', panelOrder: 1, submission: { story: { shareToken: 't', status: { not: 'ARCHIVED' } } },
  })
  expect(get).not.toHaveBeenCalled()
})
