import { prisma } from '@/lib/prisma'
import type { Prisma } from '../../../prisma/app/generated/prisma/client'

export type Tx = Prisma.TransactionClient

export function isAdmin(userId: string) {
  return userId !== 'admin' && !!userId &&
    !!process.env.ADMIN_CLERK_USER_IDS?.split(',').some(id => id.trim() === userId)
}

export function creditsPerMonth() {
  const amount = Number(process.env.MONTHLY_CREDITS ?? 100)
  if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) throw new Error('Invalid MONTHLY_CREDITS')
  return amount
}

export async function ensureAccount(userId: string) {
  const account = await prisma.billingAccount.findUnique({ where: { userId }, select: { suspended: true, deletedAt: true } })
  if (account) return account
  // A unique Clerk ID makes concurrent first requests safe, including the welcome grant.
  const amount = Number(process.env.WELCOME_CREDITS || 0)
  if (!Number.isInteger(amount) || amount < 0 || amount > 10000) throw new Error('Invalid WELCOME_CREDITS')
  return prisma.$transaction(async tx => {
    const created = await tx.billingAccount.createMany({ data: [{ userId, balance: amount }], skipDuplicates: true })
    if (created.count && amount) {
      await tx.creditEntry.create({ data: { userId, amount, reason: 'Welcome credits', reference: 'welcome:' + userId } })
    }
    return tx.billingAccount.findUniqueOrThrow({ where: { userId }, select: { suspended: true, deletedAt: true } })
  })
}

// Serialize mutations for this identity without holding a connection during provider calls.
export async function lockAccount(tx: Tx, userId: string) {
  await tx.$queryRaw`SELECT "userId" FROM "BillingAccount" WHERE "userId" = ${userId} FOR UPDATE`
  return tx.billingAccount.findUniqueOrThrow({ where: { userId } })
}

export async function record(tx: Tx, data: Prisma.CreditEntryUncheckedCreateInput) {
  if (data.amount) {
    await tx.billingAccount.update({ where: { userId: data.userId }, data: { balance: { increment: data.amount } } })
  }
  return tx.creditEntry.create({ data })
}
