import { beforeEach, describe, expect, it, vi } from 'vitest'

delete process.env.POSTGRES_URL_NON_POOLING

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $executeRawUnsafe: vi.fn(),
    $queryRawUnsafe: vi.fn(),
  },
}))

import { prisma } from '@/lib/prisma'
import { readWorksheetSheet, saveWorksheetRun, updateWorksheetSheet } from '@/lib/lesson/worksheet-store'
import type { WorksheetRunReport } from '@/lib/lesson/worksheet-generation'

const executeRaw = vi.mocked(prisma.$executeRawUnsafe)
const queryRaw = vi.mocked(prisma.$queryRawUnsafe)

describe('worksheet sheet versions', () => {
  beforeEach(() => {
    delete process.env.POSTGRES_URL_NON_POOLING
    executeRaw.mockReset()
    queryRaw.mockReset()
    executeRaw.mockResolvedValue(0)
  })

  it('writes a review run status through to the report row', async () => {
    const report: WorksheetRunReport = {
      status: 'review',
      rejected: [],
      solver: { skipped: false, disagreements: [], ambiguous: [] },
      error: '',
    }
    await saveWorksheetRun({ authorId: 'teacher_1', title: 'Animals', level: 'A1', report })
    const insert = executeRaw.mock.calls.find((call) => String(call[0]).includes('INSERT INTO "WorksheetRun"'))
    expect(insert?.[7]).toBe('review')
  })

  it('updates only when the timestamp still matches', async () => {
    const written = new Date('2026-12-14T08:00:01.000Z')
    queryRaw.mockResolvedValueOnce([{ updatedAt: written }])
    const saved = await updateWorksheetSheet(
      'teacher_1',
      'sheet-1',
      [{ line: 'The cat sat.', choices: [], verification: 'unchecked', example: true, imageUrl: 'https://images.example/cat.jpg' }],
      '2026-12-14T08:00:00.000Z'
    )
    expect(saved).toEqual({ ok: true, updatedAt: written })
    const sql = String(queryRaw.mock.calls[0]?.[0])
    expect(sql).toContain('"updatedAt" = $4')
    expect(queryRaw.mock.calls[0]?.[4]).toEqual(new Date('2026-12-14T08:00:00.000Z'))
    expect(String(queryRaw.mock.calls[0]?.[3])).toContain('"verification":"unchecked"')
    expect(String(queryRaw.mock.calls[0]?.[3])).toContain('https://images.example/cat.jpg')
  })

  it('reports a stale write without replacing the stored row', async () => {
    const current = new Date('2026-12-14T09:00:00.000Z')
    queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'sheet-1',
          title: 'Animals',
          level: 'A1',
          grammar: 'past simple',
          source: 'The cat sat.',
          items: [{ line: 'The cat sat.', choices: [], answer: 'sat' }],
          createdAt: current,
          updatedAt: current,
        },
      ])
    const saved = await updateWorksheetSheet(
      'teacher_1',
      'sheet-1',
      [{ line: 'The dog sat.', choices: [] }],
      '2026-12-14T08:00:00.000Z'
    )
    expect(saved).toEqual({ ok: false, reason: 'stale', updatedAt: current })
    expect(String(queryRaw.mock.calls[0]?.[0])).toContain('UPDATE')
    expect(String(queryRaw.mock.calls[1]?.[0])).toContain('SELECT')
  })

  it('reads an older sheet and drops a mark it does not know', async () => {
    queryRaw.mockResolvedValueOnce([
      {
        id: 'sheet-1',
        title: 'Animals',
        level: 'A1',
        grammar: '',
        source: '',
        items: [
          { line: 'The cat sat.', choices: ['sat'], answer: 'sat' },
          { line: 'Look.', verification: 'later', warning: 'Check this.', example: true },
        ],
        createdAt: new Date('2026-12-14T08:00:00.000Z'),
        updatedAt: new Date('2026-12-14T08:00:00.000Z'),
      },
    ])
    const sheet = await readWorksheetSheet('teacher_1', 'sheet-1')
    expect(sheet?.items).toEqual([
      { line: 'The cat sat.', choices: ['sat'], answer: 'sat' },
      { line: 'Look.', choices: [], warning: 'Check this.', example: true },
    ])
  })
})
