import { del, get, put } from '@vercel/blob'

function privateToken() {
  const token = process.env.AUDIO_BLOB_READ_WRITE_TOKEN
  if (!token) throw new Error('Private recording storage unavailable')
  return token
}

// Existing public recordings remain readable through the proxy until migrated.
function storage(url: string) {
  const host = new URL(url).hostname
  if (host.endsWith('.private.blob.vercel-storage.com')) return { access: 'private' as const, token: privateToken() }
  if (host.endsWith('.public.blob.vercel-storage.com')) return { access: 'public' as const }
  throw new Error('Invalid recording location')
}

export async function savePrivateAudio(pathname: string, body: Buffer, contentType: string): Promise<string> {
  const blob = await put(pathname, body, {
    token: privateToken(), access: 'private', addRandomSuffix: true, contentType,
  })
  return blob.url
}

export async function openPrivateAudio(
  url: string
): Promise<{ stream: ReadableStream<Uint8Array>; contentType: string } | null> {
  const result = await get(url, { ...storage(url), useCache: false })
  if (!result || result.statusCode !== 200 || !result.stream) return null
  return {
    stream: result.stream,
    contentType: result.blob.contentType || 'application/octet-stream',
  }
}

export async function removePrivateAudio(url: string): Promise<void> {
  await del(url, { token: storage(url).token })
}
