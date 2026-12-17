import { beforeEach, describe, expect, it, vi } from 'vitest'

delete process.env.POSTGRES_URL_NON_POOLING

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $executeRawUnsafe: vi.fn(),
    $queryRawUnsafe: vi.fn(),
    billingAccount: { findUnique: vi.fn() },
    billingPayment: { findFirst: vi.fn() },
  },
}))

import { prisma } from '@/lib/prisma'
import { DEFAULT_WORKSHEET_STYLE } from '@/lib/lesson/worksheet-style'
import { readWorksheetStyle, saveWorksheetStyle, worksheetBrandingAllowed } from '@/lib/lesson/worksheet-style-store'

const executeRaw = vi.mocked(prisma.$executeRawUnsafe)
const queryRaw = vi.mocked(prisma.$queryRawUnsafe)
const findAccount = vi.mocked(prisma.billingAccount.findUnique)
const findPayment = vi.mocked(prisma.billingPayment.findFirst)

function mockPayments(resolve: (plan: string | undefined) => unknown) {
  findPayment.mockImplementation((async (args?: { where?: { plan?: string } }) => {
    return resolve(args?.where?.plan)
  }) as never)
}

const now = new Date('2026-06-15T12:00:00.000Z')

describe('worksheet style store', () => {
  beforeEach(() => {
    delete process.env.POSTGRES_URL_NON_POOLING
    executeRaw.mockReset()
    queryRaw.mockReset()
    findAccount.mockReset()
    findPayment.mockReset()
    executeRaw.mockResolvedValue(0)
    queryRaw.mockResolvedValue([])
  })

  it('creates the per-account table on first use', async () => {
    vi.resetModules()
    const store = await import('@/lib/lesson/worksheet-style-store')
    await store.readWorksheetStyle('teacher_1')
    expect(String(executeRaw.mock.calls[0]?.[0])).toContain('CREATE TABLE IF NOT EXISTS "WorksheetStyle"')
    expect(String(executeRaw.mock.calls[0]?.[0])).toContain('"authorId" TEXT PRIMARY KEY')
  })

  it('returns the default style when the account has no row', async () => {
    queryRaw.mockResolvedValueOnce([])
    await expect(readWorksheetStyle('teacher_1')).resolves.toEqual(DEFAULT_WORKSHEET_STYLE)
    const select = queryRaw.mock.calls.at(-1)
    expect(String(select?.[0])).toContain('WHERE "authorId" = $1')
    expect(String(select?.[0])).not.toContain('teacher_1')
    expect(select?.[1]).toBe('teacher_1')
  })

  it('upserts one row for that account and keeps another account out of the statement', async () => {
    await saveWorksheetStyle('teacher_1', {
      headingFont: 'Poppins',
      bodyFont: 'Montserrat',
      headingSize: 18,
      bodySize: 12,
      signature: 'Room 4',
    })
    const insert = executeRaw.mock.calls.find((call) => String(call[0]).includes('INSERT INTO "WorksheetStyle"'))
    expect(String(insert?.[0])).toContain('ON CONFLICT ("authorId") DO UPDATE')
    expect(String(insert?.[0])).not.toContain('teacher_1')
    expect(insert?.slice(1)).toEqual(['teacher_1', 'Poppins', 'Montserrat', 18, 12, 'Room 4'])
  })

  it('drops a stored signature that is no longer plain text without dropping the fonts', async () => {
    queryRaw.mockResolvedValueOnce([{
      headingFont: 'Source Serif 4',
      bodyFont: 'Comic Sans',
      headingSize: '14',
      bodySize: 10,
      signature: 'Room <4>',
    }])
    await expect(readWorksheetStyle('teacher_2')).resolves.toEqual({
      headingFont: 'Source Serif 4',
      bodyFont: 'Comic Sans',
      headingSize: 14,
      bodySize: 10,
      signature: '',
    })
    expect(queryRaw.mock.calls.at(-1)?.[1]).toBe('teacher_2')
  })

  it('falls back to the default when the stored fonts are not allowed', async () => {
    queryRaw.mockResolvedValueOnce([{
      headingFont: 'Papyrus',
      bodyFont: 'Inter',
      headingSize: 16,
      bodySize: 11,
      signature: '',
    }])
    await expect(readWorksheetStyle('teacher_1')).resolves.toEqual(DEFAULT_WORKSHEET_STYLE)
  })

  it('reports a database failure instead of inventing a saved style', async () => {
    queryRaw.mockRejectedValueOnce(new Error('db down'))
    await expect(readWorksheetStyle('teacher_1')).rejects.toThrow('db down')
  })

  it('denies branding for credits alone', async () => {
    findAccount.mockResolvedValue({ byok: false, balance: 5000 } as never)
    findPayment.mockResolvedValue(null)
    await expect(worksheetBrandingAllowed('teacher_1', now)).resolves.toBe(false)
    expect(findAccount).toHaveBeenCalledWith({ where: { userId: 'teacher_1' }, select: { byok: true } })
    expect(JSON.stringify(findAccount.mock.calls[0]?.[0])).not.toContain('balance')
  })

  it('allows lifetime BYOK only when the flag and a non-reversed payment agree', async () => {
    findAccount.mockResolvedValue({ byok: true } as never)
    mockPayments((plan) => plan === 'byok' ? { id: 'pay_byok' } : null)
    await expect(worksheetBrandingAllowed('teacher_1', now)).resolves.toBe(true)
    const byokCall = findPayment.mock.calls.find((call) => (call[0]?.where as { plan?: string }).plan === 'byok')
    expect(byokCall?.[0]).toMatchObject({ where: { userId: 'teacher_1', plan: 'byok', reversed: false } })
    expect((byokCall?.[0]?.where as { createdAt?: unknown }).createdAt).toBeUndefined()

    findPayment.mockResolvedValue(null)
    await expect(worksheetBrandingAllowed('teacher_1', now)).resolves.toBe(false)

    findAccount.mockResolvedValue({ byok: false } as never)
    mockPayments((plan) => plan === 'byok' ? { id: 'pay_byok' } : null)
    await expect(worksheetBrandingAllowed('teacher_1', now)).resolves.toBe(false)
  })

  it('allows a non-reversed monthly payment inside its billing month and rejects the boundary, refunds, and future rows', async () => {
    findAccount.mockResolvedValue({ byok: false, balance: 0 } as never)
    const paidAt = new Date('2026-05-15T12:00:00.000Z')
    mockPayments((plan) => plan === 'monthly' ? { createdAt: paidAt } : null)
    await expect(worksheetBrandingAllowed('teacher_1', new Date('2026-06-15T11:59:59.999Z'))).resolves.toBe(true)
    await expect(worksheetBrandingAllowed('teacher_1', new Date('2026-06-15T12:00:00.000Z'))).resolves.toBe(false)
    await expect(worksheetBrandingAllowed('teacher_1', paidAt)).resolves.toBe(true)

    const monthlyCall = findPayment.mock.calls.find((call) => (call[0]?.where as { plan?: string }).plan === 'monthly')
    expect(monthlyCall?.[0]).toMatchObject({
      where: { userId: 'teacher_1', plan: 'monthly', reversed: false, createdAt: { lte: new Date('2026-06-15T11:59:59.999Z') } },
      orderBy: { createdAt: 'desc' },
    })
    expect((monthlyCall?.[0]?.where as { refunded?: unknown, credits?: unknown }).refunded).toBeUndefined()

    mockPayments((plan) => plan === 'monthly' ? { createdAt: new Date('2026-01-31T15:00:00.000Z') } : null)
    await expect(worksheetBrandingAllowed('teacher_1', new Date('2026-02-28T14:59:59.999Z'))).resolves.toBe(true)
    await expect(worksheetBrandingAllowed('teacher_1', new Date('2026-02-28T15:00:00.000Z'))).resolves.toBe(false)
    await expect(worksheetBrandingAllowed('teacher_1', new Date('2028-02-29T00:00:00.000Z'))).resolves.toBe(false)

    mockPayments((plan) => plan === 'monthly' ? { createdAt: new Date('2028-01-31T00:00:00.000Z') } : null)
    await expect(worksheetBrandingAllowed('teacher_1', new Date('2028-02-28T23:59:59.999Z'))).resolves.toBe(true)
    await expect(worksheetBrandingAllowed('teacher_1', new Date('2028-02-29T00:00:00.000Z'))).resolves.toBe(false)

    findPayment.mockResolvedValue(null)
    await expect(worksheetBrandingAllowed('teacher_1', now)).resolves.toBe(false)

    mockPayments((plan) => plan === 'monthly' ? { createdAt: new Date('2026-12-20T00:00:00.000Z') } : null)
    await expect(worksheetBrandingAllowed('teacher_1', now)).resolves.toBe(false)
  })
})
