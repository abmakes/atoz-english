import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { lockAccount, record, type Tx } from './accounts'
import { unseal } from './keys'

export const costs = {
  'Quiz questions': 1,
  'Question examples': 1,
  'Lesson image': 1,
  'Lesson assessment': 1,
  'Vocabulary prompts': 1,
  'Worksheet': 1,
  'Story plan': 1,
  'Story panel': 5,
}

type Operation = keyof typeof costs
type Keys = { gemini: string; router: string }
const failure = (error: string, status: number) => NextResponse.json({ error }, { status })

async function settle(tx: Tx, entry: { id: string; userId: string; amount: number; reason: string }, success: boolean) {
  const result = await tx.creditEntry.updateMany({ where: { id: entry.id, pending: true }, data: { pending: false } })
  if (result.count && !success) {
    await record(tx, { userId: entry.userId, amount: -entry.amount, reason: 'Failed · ' + entry.reason, reference: 'refund:' + entry.id })
  }
}

// A killed serverless function cannot run finally. Reconcile abandoned holds on next use.
export async function recoverHolds(userId: string) {
  const stale = await prisma.creditEntry.findMany({
    where: { userId, pending: true, createdAt: { lt: new Date(Date.now() - 15 * 60_000) } },
  })
  if (stale.length) await prisma.$transaction(async tx => {
    await lockAccount(tx, userId)
    for (const entry of stale) await settle(tx, entry, false)
  })
}

export async function withCredits(userId: string, operation: Operation, run: (keys: Keys) => Promise<Response>) {
  await recoverHolds(userId)
  const reservation = await prisma.$transaction(async tx => {
    const account = await lockAccount(tx, userId)
    if (account.suspended) return failure('Account suspended.', 403)
    const personal = account.useOwnKeys
    const cost = personal ? 0 : costs[operation]
    if (personal && !account.byok) return failure('Personal key access is required. Open Billing.', 402)
    if (cost && account.balance < cost) return failure(`This needs ${cost} credits. Open Billing to add credits or use personal keys.`, 402)
    const recent = await tx.creditEntry.count({
      where: { userId, createdAt: { gt: new Date(Date.now() - 60_000) }, amount: { lte: 0 } },
    })
    if (recent >= 24) return failure('Too many requests. Please wait a minute.', 429)
    const panel = operation === 'Story panel'
    if (personal && (!account.geminiCipher || (panel && !account.routerCipher))) {
      return failure('Add your ' + (panel ? 'Gemini and OpenRouter keys' : 'Gemini key') + ' in Billing.', 402)
    }
    const gemini = personal ? unseal(userId, 'gemini', account.geminiCipher!) : process.env.GEMINI_QUIZ_API_KEY
    const router = panel && personal ? unseal(userId, 'openrouter', account.routerCipher!) : panel ? process.env.OPENROUTER_API_KEY : ''
    if (!gemini || (panel && !router)) return failure('This AI service is unavailable.', 503)
    const entry = await record(tx, {
      userId, amount: -cost, reason: operation + (personal ? ' · personal keys' : ''), pending: true,
    })
    return { entry, keys: { gemini, router: router ?? '' } }
  })
  if (reservation instanceof NextResponse) return reservation
  let success = false
  try {
    const response = await run(reservation.keys)
    success = response.ok
    return response
  } finally {
    await prisma.$transaction(async tx => {
      await lockAccount(tx, userId)
      await settle(tx, reservation.entry, success)
    })
  }
}
