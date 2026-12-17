import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

function masterKey() {
  const key = Buffer.from(process.env.BYOK_ENCRYPTION_KEY ?? '', 'base64')
  if (key.length !== 32) throw new Error('Key storage unavailable')
  return key
}

export function keyStorageReady() {
  try { masterKey(); return true } catch { return false }
}

type Provider = 'gemini' | 'openrouter'

export function seal(userId: string, provider: Provider, value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', masterKey(), iv)
  cipher.setAAD(Buffer.from(userId + ':' + provider))
  const body = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}

export function unseal(userId: string, provider: Provider, value: string) {
  const bytes = Buffer.from(value, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', masterKey(), bytes.subarray(0, 12))
  decipher.setAAD(Buffer.from(userId + ':' + provider))
  decipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
}
