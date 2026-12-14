import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import { seal, unseal } from '@/lib/billing/keys'
import { isAdmin } from '@/lib/billing/accounts'
import { POST } from '@/app/api/billing/webhook/route'
import { requireAuth } from '@/lib/auth'

vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => ({ userId: null }) }))

beforeEach(() => {
  vi.stubEnv('BYOK_ENCRYPTION_KEY', Buffer.alloc(32, 42).toString('base64'))
  vi.stubEnv('PADDLE_API_KEY', 'sk_test_fake')
  vi.stubEnv('PADDLE_WEBHOOK_SECRET', 'test_signature')
})
afterEach(() => { vi.unstubAllEnvs() })

it('never assigns an anonymous account to admin', async () => {
  expect(await requireAuth()).toMatchObject({ status: 401 })
  vi.stubEnv('ADMIN_CLERK_USER_IDS', 'admin,user_123, user_34')
  expect(isAdmin('admin')).toBe(false)
  expect(isAdmin('user_12')).toBe(false)
  expect(isAdmin('user_34')).toBe(true)
})

it('encrypts keys with a fresh nonce and binds them to the account and provider', () => {
  const encrypted = seal('one', 'gemini', 'private-provider-key')
  expect(encrypted).not.toContain('private-provider-key')
  expect(encrypted).not.toBe(seal('one', 'gemini', 'private-provider-key'))
  expect(unseal('one', 'gemini', encrypted)).toBe('private-provider-key')
  expect(() => unseal('two', 'gemini', encrypted)).toThrow()
  expect(() => unseal('one', 'openrouter', encrypted)).toThrow()
  vi.stubEnv('BYOK_ENCRYPTION_KEY', '')
  expect(() => unseal('one', 'gemini', encrypted)).toThrow()
})

it('verifies the exact raw webhook body and rejects forged, expired or missing signatures', async () => {
  const payload = JSON.stringify({ event_id: 'evt_test', event_type: 'customer.created', data: { id: 'ctm_test' } })
  const sign = (timestamp = Math.floor(Date.now() / 1000)) => 'ts=' + timestamp + ';h1=' +
    createHmac('sha256', 'test_signature').update(timestamp + ':' + payload).digest('hex')
  const send = (signature: string, body = payload) => POST(new Request('https://example.org/api/billing/webhook', {
    method: 'POST', headers: { 'paddle-signature': signature }, body,
  }))
  expect((await send('')).status).toBe(400)
  expect((await send(sign(), payload + ' ')).status).toBe(400)
  expect((await send(sign(10000))).status).toBe(400)
  expect((await send(sign())).status).toBe(200)
})
