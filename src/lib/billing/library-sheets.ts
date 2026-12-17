import { prisma } from '@/lib/prisma'
import { lockAccount, record } from './accounts'

const reason = 'Library picture sheet'
const failure = (error: string, status: number) => Response.json({ error }, { status })

// The library owns this promotion, including for teachers who normally use their
// own keys. Count attempts before calling Gemini so concurrent requests and
// interrupted responses cannot overrun the provider budget.
export async function reserveLibrarySheet(userId: string) {
  const perTeacher = Number(process.env.LIBRARY_SHEETS_PER_TEACHER ?? 5)
  const total = Number(process.env.LIBRARY_SHEETS_PER_DAY ?? 100)
  if (![perTeacher, total].every(n => Number.isSafeInteger(n) && n > 0)) {
    return failure('Free picture generation is paused. You can still search the library.', 503)
  }
  return prisma.$transaction(async tx => {
    const account = await lockAccount(tx, userId)
    if (account.suspended || account.deletedAt) return failure('Account unavailable.', 403)
    // Serialize only the short quota check and insert, never the provider call.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('playtoz.library.sheets'))`
    const today = new Date()
    today.setUTCHours(0, 0, 0, 0)
    const where = { reason, createdAt: { gte: today } }
    if (await tx.creditEntry.count({ where: { ...where, userId } }) >= perTeacher) {
      return failure('You’ve reached today’s free picture limit. Try again tomorrow.', 429)
    }
    if (await tx.creditEntry.count({ where }) >= total) {
      return failure('Today’s free picture allowance is used up. Try again tomorrow.', 429)
    }
    await record(tx, { userId, amount: 0, reason })
    return null
  })
}
