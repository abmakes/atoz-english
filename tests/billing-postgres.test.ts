import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { EventEntity } from '@paddle/paddle-node-sdk'
import type { prisma as client } from '@/lib/prisma'
import type * as Accounts from '@/lib/billing/accounts'
import type * as Meter from '@/lib/billing/meter'
import type * as Payments from '@/lib/billing/payments'
import { seal } from '@/lib/billing/keys'

const api = vi.hoisted(() => ({
  customerPortalSessions: { create: vi.fn() },
  prices: { get: vi.fn() },
  transactions: { create: vi.fn(), get: vi.fn() },
  subscriptions: { list: vi.fn(), cancel: vi.fn() },
  customers: { list: vi.fn(), create: vi.fn() },
}))
vi.mock('@paddle/paddle-node-sdk', () => ({
  Environment: { sandbox: 'sandbox', production: 'production' },
  Paddle: class { constructor() { return api } },
}))
const verifyWebhook = vi.hoisted(() => vi.fn())
vi.mock('@clerk/nextjs/webhooks', () => ({ verifyWebhook }))
const identity = vi.hoisted(() => ({ userId: '' }))
vi.mock('@clerk/nextjs/server', () => ({ auth: async () => identity }))

// Explicit opt-in. Never run against the application's configured database.
describe.skipIf(!process.env.BILLING_TEST_DATABASE_URL)('billing on migrated PostgreSQL', () => {
  const userId = 'test_' + randomUUID()
  const customer = 'ctm_' + randomUUID()
  const where = { userId }
  let prisma: typeof client
  let accounts: typeof Accounts
  let meter: typeof Meter
  let payments: typeof Payments
  const send = (eventType: string, data: unknown) => payments.processEvent({ eventType, data } as EventEntity)
  const transaction = (id: string, priceId: string, subscriptionId: string | null) => ({
    id, customerId: customer, status: 'completed', subscriptionId, origin: 'api',
    items: [{ quantity: 1, price: { id: priceId } }], payments: [{ status: 'captured', amount: '500' }],
    createdAt: new Date().toISOString(), currencyCode: 'THB', details: { totals: { grandTotal: '500' } },
    customData: { product: 'playtoz', userId: 'fake', credits: 1000 },
  })
  const refund = (id: string, transactionId: string, amount: string) => send('adjustment.updated', {
    id, transactionId, customerId: customer, action: 'refund', status: 'approved', currencyCode: 'THB', totals: { total: amount },
  })
  const account = () => prisma.billingAccount.findUniqueOrThrow({ where })
  beforeAll(async () => {
    const url = process.env.BILLING_TEST_DATABASE_URL!
    if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) throw new Error('Use disposable local Postgres')
    vi.stubEnv('POSTGRES_PRISMA_URL', url)
    vi.stubEnv('WELCOME_CREDITS', '1')
    vi.stubEnv('GEMINI_QUIZ_API_KEY', 'platform')
    vi.stubEnv('OPENROUTER_API_KEY', 'platform-router')
    vi.stubEnv('BYOK_ENCRYPTION_KEY', Buffer.alloc(32, 42).toString('base64'))
    vi.stubEnv('PADDLE_MONTHLY_PRICE_ID', 'price_m')
    vi.stubEnv('PADDLE_BYOK_PRICE_ID', 'price_b')
    vi.stubEnv('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'pk_test_fake')
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_fake')
    vi.stubEnv('PADDLE_ENVIRONMENT', 'sandbox')
    vi.stubEnv('PADDLE_API_KEY', 'fake')
    vi.stubEnv('PADDLE_WEBHOOK_SECRET', 'fake')
    vi.stubEnv('NEXT_PUBLIC_PADDLE_CLIENT_TOKEN', 'test_token')
    vi.stubEnv('CLERK_WEBHOOK_SIGNING_SECRET', 'fake')
    vi.stubEnv('MONTHLY_CREDITS', '10')
    identity.userId = userId
    prisma = (await import('@/lib/prisma')).prisma
    accounts = await import('@/lib/billing/accounts')
    meter = await import('@/lib/billing/meter')
    payments = await import('@/lib/billing/payments')
  })

  afterAll(async () => {
    if (prisma) {
      await prisma.billingCheckout.deleteMany({ where })
      await prisma.creditEntry.deleteMany({ where })
      await prisma.billingPayment.deleteMany({ where })
      await prisma.billingAccount.deleteMany({ where })
      await prisma.$disconnect()
    }
    vi.unstubAllEnvs()
  })

  it('creates only one welcome grant and permits just one concurrent spend', async () => {
    await Promise.all(Array.from({ length: 5 }, () => accounts.ensureAccount(userId)))
    expect((await account()).balance).toBe(1)
    const run = vi.fn(async () => Response.json({ ok: true }))
    const results = await Promise.all([1, 2, 3].map(() => meter.withCredits(userId, 'Worksheet', run)))
    expect(results.map(r => r.status).sort()).toEqual([200, 402, 402])
    expect(run).toHaveBeenCalledTimes(1)
    expect((await account()).balance).toBe(0)
  })

  it('reserves free library sheets at zero balance and enforces both caps atomically', async () => {
    const { reserveLibrarySheet } = await import('@/lib/billing/library-sheets')
    const other = 'other_' + randomUUID()
    await prisma.billingAccount.create({ data: { userId: other, useOwnKeys: true } })
    try {
      vi.stubEnv('LIBRARY_SHEETS_PER_TEACHER', '1')
      vi.stubEnv('LIBRARY_SHEETS_PER_DAY', '2')
      const first = await Promise.all([reserveLibrarySheet(other), reserveLibrarySheet(other)])
      expect(first.map(r => r?.status ?? 200).sort()).toEqual([200, 429])
      vi.stubEnv('LIBRARY_SHEETS_PER_TEACHER', '3')
      const last = await Promise.all([reserveLibrarySheet(userId), reserveLibrarySheet(other)])
      expect(last.map(r => r?.status ?? 200).sort()).toEqual([200, 429])
      const entries = await prisma.creditEntry.findMany({ where: { reason: 'Library picture sheet' } })
      expect(entries.map(entry => entry.amount)).toEqual([0, 0])
      expect((await prisma.billingAccount.findUniqueOrThrow({ where: { userId: other } })).balance).toBe(0)
    } finally {
      await prisma.creditEntry.deleteMany({ where: { userId: other } })
      await prisma.billingAccount.delete({ where: { userId: other } })
    }
  })

  it('checks server orders, grants per completed transaction and deduplicates partial refunds', async () => {
    await prisma.billingAccount.update({ where, data: { paddleCustomerId: customer } })
    const txn = transaction('txn_' + userId, 'price_m', 'sub_' + userId)
    const complete = () => send('transaction.completed', txn)
    await expect(complete()).rejects.toThrow('Unmatched')
    const { checkout } = await import('@/lib/billing/paddle')
    api.prices.get.mockResolvedValue({ id: 'price_m', status: 'active', unitPrice: { amount: '500', currencyCode: 'THB' },
      billingCycle: { interval: 'month', frequency: 1 } })
    api.subscriptions.list.mockReturnValue({ next: async () => [] })
    const draft = { id: txn.id, customerId: customer, status: 'draft' }
    api.transactions.create.mockResolvedValue(draft)
    api.transactions.get.mockResolvedValue(draft)
    const url = await checkout(userId, 'monthly')
    expect(url).toBe('/billing/pay?transaction=' + txn.id)
    expect(await checkout(userId, 'monthly')).toBe(url)
    expect(api.transactions.create).toHaveBeenCalledTimes(1)
    expect(api.transactions.create).toHaveBeenCalledWith(expect.objectContaining({
      customerId: customer, items: [{ priceId: 'price_m', quantity: 1 }],
    }))
    txn.items[0].price.id = 'other'
    await expect(complete()).rejects.toThrow('Unexpected')
    txn.items[0].price.id = 'price_m'
    await Promise.all([complete(), complete()])
    expect((await account()).balance).toBe(10)
    txn.origin = 'subscription_recurring'
    txn.id += '_renew'
    await complete()
    expect((await account()).balance).toBe(20)
    await Promise.all([refund('a' + userId, txn.id, '250'), refund('a' + userId, txn.id, '250')])
    expect((await account()).balance).toBe(20)
    await refund('b' + userId, txn.id, '250')
    expect((await account()).balance).toBe(10)
  })

  it('restores failed, thrown and abandoned reservations exactly once', async () => {
    await meter.withCredits(userId, 'Story panel', async () => new Response(null, { status: 502 }))
    await expect(meter.withCredits(userId, 'Worksheet', async () => { throw new Error('failed') })).rejects.toThrow('failed')
    expect((await account()).balance).toBe(10)
    await prisma.$transaction(tx => accounts.record(tx, { userId, reason: 'timeout', pending: true, amount: -1, createdAt: new Date(0) }))
    await Promise.all([meter.recoverHolds(userId), meter.recoverHolds(userId)])
    expect((await account()).balance).toBe(10)
  })

  it('requires paid personal access, isolates both keys and revokes them on refund', async () => {
    const run = vi.fn(async () => Response.json({ ok: true }))
    const txn = transaction('byok_' + userId, 'price_b', null)
    await prisma.billingCheckout.create({ data: {
      userId, plan: 'byok', priceId: 'price_b', credits: 0, transactionId: txn.id, nonce: randomUUID(), expiresAt: new Date(),
    } })
    await send('transaction.payment_failed', txn)
    expect((await account()).byok).toBe(false)
    await Promise.all([send('transaction.completed', txn), send('transaction.completed', txn)])
    await prisma.billingAccount.update({ where, data: { useOwnKeys: true, geminiCipher: seal(userId, 'gemini', 'personal') } })
    expect((await meter.withCredits(userId, 'Story panel', run)).status).toBe(402)
    expect(run).not.toHaveBeenCalled()
    await prisma.billingAccount.update({ where, data: { routerCipher: seal(userId, 'openrouter', 'personal-router') } })
    await meter.withCredits(userId, 'Story panel', run)
    expect(run).toHaveBeenCalledWith({ gemini: 'personal', router: 'personal-router' })
    expect((await account()).balance).toBe(10)
    await refund('c' + userId, txn.id, '500')
    expect(await account()).toMatchObject({ byok: false, routerCipher: null, geminiCipher: null })
    expect((await meter.withCredits(userId, 'Worksheet', run)).status).toBe(402)
  })

  it('enforces admin checks, audits retries once and allows a suspended user to reach the portal', async () => {
    const { manageUser } = await import('@/app/admin/actions')
    const { startBilling } = await import('@/app/billing/actions')
    const adminId = 'manager_' + userId
    const form = new FormData()
    for (const [name, value] of Object.entries({ userId, reason: 'test', requestId: randomUUID(), action: 'adjust', amount: '3' })) form.set(name, value)
    await expect(manageUser(form)).rejects.toThrow()
    expect((await account()).balance).toBe(10)
    vi.stubEnv('ADMIN_CLERK_USER_IDS', adminId)
    identity.userId = adminId
    try {
      for (let i = 0; i < 2; i++) await expect(manageUser(form)).rejects.toThrow('NEXT_REDIRECT')
      expect((await account()).balance).toBe(13)
      form.set('action', 'suspend')
      form.set('requestId', randomUUID())
      await expect(manageUser(form)).rejects.toThrow('NEXT_REDIRECT')
      identity.userId = userId
      expect((await meter.withCredits(userId, 'Worksheet', vi.fn())).status).toBe(403)
      form.set('plan', 'portal')
      api.customerPortalSessions.create.mockResolvedValue({ urls: { general: { overview: 'https://example.org/portal' } } })
      await expect(startBilling(form)).rejects.toThrow('NEXT_REDIRECT')
      expect(api.customerPortalSessions.create).toHaveBeenCalledWith(customer)
      const sum = await prisma.creditEntry.aggregate({ where, _sum: { amount: true } })
      expect(sum._sum.amount).toBe((await account()).balance)
    } finally {
      await prisma.creditEntry.deleteMany({ where: { userId: adminId } })
      await prisma.billingAccount.deleteMany({ where: { userId: adminId } })
    }
  })
  it('syncs verified Clerk emails and prevents delayed events from reviving deleted identities', async () => {
    const { POST } = await import('@/app/api/billing/identity/route')
    const request = new Request('https://example.org') as import('next/server').NextRequest
    const updated = { type: 'user.updated', data: { id: userId, updated_at: Date.now(), primary_email_address_id: 'email',
      email_addresses: [{ id: 'email', email_address: 'teacher@example.org', verification: { status: 'verified' } }] } }
    verifyWebhook.mockRejectedValueOnce(new Error('Signature'))
    expect((await POST(request)).status).toBe(400)
    verifyWebhook.mockResolvedValueOnce(updated)
    await POST(request)
    expect((await account()).email).toBe('teacher@example.org')
    api.subscriptions.list.mockReturnValue({ next: async () => [{ id: 'sub_1', items: [{ price: { id: 'price_m' } }] }] })
    verifyWebhook.mockResolvedValueOnce({ type: 'user.deleted', data: { id: userId } })
    await POST(request)
    expect(api.subscriptions.cancel).toHaveBeenCalledWith('sub_1', { effectiveFrom: 'next_billing_period' })
    verifyWebhook.mockResolvedValueOnce(updated)
    await POST(request)
    expect(await account()).toMatchObject({ suspended: true, email: null, geminiCipher: null })
  })
})
