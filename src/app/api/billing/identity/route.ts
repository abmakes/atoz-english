import { verifyWebhook } from '@clerk/nextjs/webhooks'
import { prisma } from '@/lib/prisma'
import { ensureAccount } from '@/lib/billing/accounts'
import { currentSubscription, paddle } from '@/lib/billing/paddle'

export async function POST(request: import('next/server').NextRequest) {
  if (!process.env.CLERK_WEBHOOK_SIGNING_SECRET) return new Response(null, { status: 503 })
  let event
  try {
    event = await verifyWebhook(request)
  } catch {
    return new Response(null, { status: 400 })
  }
  if (event.type === 'user.created' || event.type === 'user.updated') {
    const user = event.data
    const userId = user.id
    const primary = user.email_addresses.find(email => email.id === user.primary_email_address_id)
    const email = primary?.verification?.status === 'verified' ? primary.email_address : null
    const identityUpdatedAt = new Date(user.updated_at)
    await ensureAccount(userId)
    await prisma.billingAccount.updateMany({
      where: { userId, deletedAt: null, OR: [{ identityUpdatedAt: null }, { identityUpdatedAt: { lt: identityUpdatedAt } }] },
      data: { email, identityUpdatedAt },
    })
  } else if (event.type === 'user.deleted' && event.data.id) {
    const userId = event.data.id
    // Keep a tombstone so delayed creation events cannot restore access or issue a second grant.
    const data = { deletedAt: new Date(), suspended: true, email: null, geminiCipher: null, routerCipher: null }
    const account = await prisma.billingAccount.upsert({ where: { userId }, create: { userId, ...data }, update: data })
    if (account.paddleCustomerId) {
      const sub = await currentSubscription(account.paddleCustomerId)
      if (sub && sub.scheduledChange?.action !== 'cancel') await paddle().subscriptions.cancel(sub.id, { effectiveFrom: 'next_billing_period' })
    }
  }
  return new Response(null, { status: 200 })
}
