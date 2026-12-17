'use server'

import { z } from 'zod'
import { notFound, redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { isUnauthorized, requireAuth } from '@/lib/auth'
import { isAdmin, lockAccount, record } from '@/lib/billing/accounts'

const base = z.object({
  userId: z.string().min(1).max(150),
  reason: z.string().trim().min(3).max(180),
  requestId: z.string().uuid(),
})
const input = z.discriminatedUnion('action', [
  base.extend({ action: z.literal('adjust'), amount: z.coerce.number().int().min(-100000).max(100000).refine(n => n !== 0) }),
  base.extend({ action: z.enum(['suspend', 'restore']) }),
])

export async function manageUser(form: FormData) {
  const identity = await requireAuth()
  if (isUnauthorized(identity) || !isAdmin(identity.userId)) notFound()
  const parsed = input.safeParse(Object.fromEntries(form))
  if (!parsed.success) redirect('/admin?error=invalid')
  const { userId, reason, requestId, action } = parsed.data
  const url = '/admin?user=' + encodeURIComponent(userId)
  const amount = parsed.data.action === 'adjust' ? parsed.data.amount : 0
  const reference = 'admin:' + requestId
  try {
    await prisma.$transaction(async tx => {
      const account = await lockAccount(tx, userId)
      if (await tx.creditEntry.findUnique({ where: { reference } })) return
      if (amount < 0 && account.balance + amount < 0) throw new Error('Insufficient credits')
      if (action !== 'adjust') {
        if (account.deletedAt || isAdmin(userId)) throw new Error('Cannot suspend an administrator')
        await tx.billingAccount.update({ where: { userId }, data: { suspended: action === 'suspend' } })
      }
      await record(tx, { userId, amount, reference, actor: identity.userId, reason: action + ' · ' + reason })
    })
  } catch {
    redirect(url + '&error=failed')
  }
  redirect(url + '&saved=1')
}
