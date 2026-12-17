import { PrismaClient } from '../../../prisma/app/generated/prisma/client'
import { prisma } from '@/lib/prisma'
import {
  DEFAULT_WORKSHEET_STYLE,
  worksheetStyleSchema,
  type WorksheetStyle,
} from '@/lib/lesson/worksheet-style'

/**
 * Preview builds do not run migrations, same as WorksheetSheet.
 * The first read or save creates this table on the direct connection.
 */
function ddlClient(): { client: PrismaClient; close: boolean } {
  const direct = process.env.POSTGRES_URL_NON_POOLING
  if (!direct) return { client: prisma, close: false }
  return { client: new PrismaClient({ datasources: { db: { url: direct } } }), close: true }
}

let ready: Promise<void> | null = null

export function ensureWorksheetStyleTable(): Promise<void> {
  if (!ready) {
    ready = createWorksheetStyleTable().catch((error) => {
      ready = null
      throw error
    })
  }
  return ready
}

async function createWorksheetStyleTable(): Promise<void> {
  const { client, close } = ddlClient()
  try {
    await client.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "WorksheetStyle" (
        "authorId" TEXT PRIMARY KEY,
        "headingFont" TEXT NOT NULL,
        "bodyFont" TEXT NOT NULL,
        "headingSize" INTEGER NOT NULL,
        "bodySize" INTEGER NOT NULL,
        "signature" TEXT NOT NULL DEFAULT '',
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `)
  } finally {
    if (close) await client.$disconnect().catch(() => {})
  }
}

type StyleRow = {
  headingFont: string
  bodyFont: string
  headingSize: number | string
  bodySize: number | string
  signature: string
}

function styleFromRow(row: StyleRow): WorksheetStyle {
  const candidate = {
    headingFont: row.headingFont,
    bodyFont: row.bodyFont,
    headingSize: Number(row.headingSize),
    bodySize: Number(row.bodySize),
    signature: typeof row.signature === 'string' ? row.signature : '',
  }
  const parsed = worksheetStyleSchema.safeParse(candidate)
  if (parsed.success) return parsed.data
  const blanked = worksheetStyleSchema.safeParse({ ...candidate, signature: '' })
  if (blanked.success) return blanked.data
  return { ...DEFAULT_WORKSHEET_STYLE }
}

export async function readWorksheetStyle(authorId: string): Promise<WorksheetStyle> {
  await ensureWorksheetStyleTable()
  const rows = await prisma.$queryRawUnsafe<StyleRow[]>(
    `SELECT "headingFont", "bodyFont", "headingSize", "bodySize", "signature"
     FROM "WorksheetStyle" WHERE "authorId" = $1`,
    authorId
  )
  const row = rows[0]
  if (!row) return { ...DEFAULT_WORKSHEET_STYLE }
  return styleFromRow(row)
}

export async function saveWorksheetStyle(authorId: string, style: WorksheetStyle): Promise<void> {
  await ensureWorksheetStyleTable()
  const parsed = worksheetStyleSchema.parse(style)
  await prisma.$executeRawUnsafe(
    `INSERT INTO "WorksheetStyle"
      ("authorId", "headingFont", "bodyFont", "headingSize", "bodySize", "signature", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $6, NOW() AT TIME ZONE 'UTC')
     ON CONFLICT ("authorId") DO UPDATE SET
       "headingFont" = EXCLUDED."headingFont",
       "bodyFont" = EXCLUDED."bodyFont",
       "headingSize" = EXCLUDED."headingSize",
       "bodySize" = EXCLUDED."bodySize",
       "signature" = EXCLUDED."signature",
       "updatedAt" = NOW() AT TIME ZONE 'UTC'`,
    authorId,
    parsed.headingFont,
    parsed.bodyFont,
    parsed.headingSize,
    parsed.bodySize,
    parsed.signature
  )
}

/**
 * One UTC calendar month after the payment, clamped to the last day of the
 * target month. The end instant is excluded, so a 31 Jan payment covers
 * through the moment before 28 Feb (or 29 Feb in a leap year).
 */
function addUtcMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear()
  const monthIndex = date.getUTCMonth() + months
  const day = date.getUTCDate()
  const lastDay = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()
  return new Date(Date.UTC(
    year,
    monthIndex,
    Math.min(day, lastDay),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds(),
  ))
}

function monthlyPaymentCovers(paidAt: Date, now: Date): boolean {
  const paid = paidAt.getTime()
  const current = now.getTime()
  return paid <= current && current < addUtcMonths(paidAt, 1).getTime()
}

/**
 * Custom signatures require a verified paid entitlement. Credit balance is ignored.
 *
 * BYOK is lifetime and fails closed unless both records agree: BillingAccount.byok
 * (set in the payment transaction, cleared when the last BYOK payment is reversed)
 * and a non-reversed plan "byok" BillingPayment. Age does not matter.
 *
 * Monthly access is the latest non-reversed plan "monthly" payment still inside
 * one calendar month of BillingPayment.createdAt. That column is billedAt, or
 * the transaction createdAt when billedAt was absent. This does not call Paddle.
 * A paused or past-due renewal with no new payment ends when that month ends.
 * A full refund or chargeback sets reversed and no longer counts. A partial
 * refund leaves reversed false, so that month still counts.
 */
export async function worksheetBrandingAllowed(userId: string, now = new Date()): Promise<boolean> {
  const [account, byokPayment, monthlyPayment] = await Promise.all([
    prisma.billingAccount.findUnique({ where: { userId }, select: { byok: true } }),
    prisma.billingPayment.findFirst({
      where: { userId, plan: 'byok', reversed: false },
      select: { id: true },
    }),
    prisma.billingPayment.findFirst({
      where: { userId, plan: 'monthly', reversed: false, createdAt: { lte: now } },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
  ])
  if (account?.byok === true && byokPayment) return true
  return !!monthlyPayment && monthlyPaymentCovers(monthlyPayment.createdAt, now)
}
