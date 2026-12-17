import { Environment, Paddle } from '@paddle/paddle-node-sdk'
import { currentUser } from '@clerk/nextjs/server'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { lockAccount, creditsPerMonth } from './accounts'
import { keyStorageReady } from './keys'

export type Plan = 'monthly' | 'byok'

export function paddle() {
  const key = process.env.PADDLE_API_KEY
  if (!key) throw new Error('Billing unavailable')
  const environment = process.env.PADDLE_ENVIRONMENT === 'production' ? Environment.production : Environment.sandbox
  return new Paddle(key, { environment })
}

export function priceId(plan: Plan) {
  return plan === 'monthly' ? process.env.PADDLE_MONTHLY_PRICE_ID : process.env.PADDLE_BYOK_PRICE_ID
}

export async function offer(plan: Plan) {
  const id = priceId(plan)
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN
  const production = process.env.PADDLE_ENVIRONMENT === 'production'
  if (!id || !process.env.PADDLE_WEBHOOK_SECRET || !token?.startsWith(production ? 'live_' : 'test_')) return null
  if (plan === 'byok' && !keyStorageReady()) return null
  if (plan === 'monthly' && !process.env.GEMINI_QUIZ_API_KEY) return null
  const price = await paddle().prices.get(id)
  if (price.status !== 'active' || Number(price.unitPrice.amount) <= 0 || price.trialPeriod) return null
  if (plan === 'monthly' ? price.billingCycle?.interval !== 'month' || price.billingCycle.frequency !== 1 : price.billingCycle) return null
  return { id, amount: Number(price.unitPrice.amount), currency: price.unitPrice.currencyCode }
}

export async function currentSubscription(customer: string) {
  const subscriptions = await paddle().subscriptions.list({
    customerId: [customer], status: ['active', 'past_due', 'paused', 'trialing'],
  }).next()
  return subscriptions.find(s => s.items.some(item => item.price?.id === priceId('monthly')) ||
    s.customData?.product === 'playtoz')
}

async function getCustomer(userId: string) {
  const account = await prisma.billingAccount.findUniqueOrThrow({ where: { userId } })
  if (account.paddleCustomerId) return account.paddleCustomerId
  const user = await currentUser()
  const primary = user?.primaryEmailAddress
  if (user?.id !== userId || primary?.verification?.status !== 'verified') throw new Error('Verified email required')
  const email = primary.emailAddress
  const api = paddle()
  const [existing] = await api.customers.list({ email: [email] }).next()
  // Only recover our own customer after an interrupted create. Never link unrelated billing history by email.
  if (existing && existing.customData?.clerkId !== userId) throw new Error('Customer requires reconciliation')
  const customer = existing ?? await api.customers.create({ email, customData: { clerkId: userId } })
  await prisma.billingAccount.updateMany({ where: { userId, paddleCustomerId: null, deletedAt: null },
    data: { paddleCustomerId: customer.id } })
  return (await prisma.billingAccount.findUniqueOrThrow({ where: { userId } })).paddleCustomerId!
}

export async function checkout(userId: string, plan: Plan) {
  const price = await offer(plan)
  if (!price) return null
  const customerId = await getCustomer(userId)
  if (!customerId) return null
  const monthly = plan === 'monthly'
  if (monthly && await currentSubscription(customerId)) return null

  // Lease creation to one request. A later click resumes the same transaction.
  const nonce = randomUUID()
  const where = { userId_plan: { userId, plan } }
  const attempt = await prisma.$transaction(async tx => {
    const account = await lockAccount(tx, userId)
    if (account.suspended || (!monthly && account.byok)) return null
    const existing = await tx.billingCheckout.findUnique({ where })
    if (existing?.transactionId) return existing
    if (existing && existing.expiresAt.getTime() > Date.now()) return null
    const data = { nonce, expiresAt: new Date(Date.now() + 60000), priceId: price.id, credits: monthly ? creditsPerMonth() : 0 }
    return tx.billingCheckout.upsert({ where, create: { userId, plan, ...data }, update: data })
  })
  if (!attempt) return null
  const api = paddle()
  const transaction = attempt.transactionId
    ? await api.transactions.get(attempt.transactionId)
    : await api.transactions.create({
        customerId, items: [{ priceId: price.id, quantity: 1 }], collectionMode: 'automatic',
        customData: { product: 'playtoz', nonce },
      })
  if (transaction.status === 'canceled') {
    await prisma.billingCheckout.deleteMany({ where: { nonce: attempt.nonce } })
    return null
  }
  if (transaction.customerId !== customerId || !['draft', 'ready', 'past_due'].includes(transaction.status)) return null
  if (!attempt.transactionId) {
    await prisma.billingCheckout.update({ where: { nonce }, data: { transactionId: transaction.id } })
  }
  return '/billing/pay?transaction=' + encodeURIComponent(transaction.id)
}
