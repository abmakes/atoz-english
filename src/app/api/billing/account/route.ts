import { currentUser } from '@clerk/nextjs/server'
import { requireAuth, isUnauthorized } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const identity = await requireAuth({ allowSuspended: true })
  if (isUnauthorized(identity)) return identity
  const { userId } = identity
  const account = await prisma.billingAccount.findUniqueOrThrow({
    where: { userId }, select: { email: true, balance: true, useOwnKeys: true, suspended: true },
  })
  if (!account.email && userId !== 'admin') {
    const user = await currentUser()
    const primary = user?.primaryEmailAddress
    if (user?.id === userId && primary?.verification?.status === 'verified') {
      await prisma.billingAccount.updateMany({ where: { userId, deletedAt: null, identityUpdatedAt: null }, data: { email: primary.emailAddress } })
    }
  }
  return Response.json({
    balance: account.balance, personal: account.useOwnKeys, suspended: account.suspended,
  }, { headers: { 'Cache-Control': 'private, no-store' } })
}
