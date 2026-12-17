import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { pictureRoundQuery, storedImageSearchQueries } from '@/lib/images/library-search-query'
import { parseImageSearchParams } from '@/lib/images/library-search'

// Only run with an explicit disposable, migrated PostgreSQL database.
const url = process.env.WORKSHEET_TEST_DATABASE_URL
describe.skipIf(!url)('worksheets on PostgreSQL', () => {
  const owner = randomUUID()
  const imageId = randomUUID()
  let store: typeof import('@/lib/lesson/worksheet-store')
  let db: typeof import('@/lib/prisma').prisma
  beforeAll(async () => {
    vi.stubEnv('POSTGRES_PRISMA_URL', url)
    vi.stubEnv('POSTGRES_URL_NON_POOLING', url)
    db = (await import('@/lib/prisma')).prisma
    store = await import('@/lib/lesson/worksheet-store')
    await store.ensureWorksheetTables()
  })
  afterAll(async () => {
    if (db) {
      await db.storedImage.deleteMany({ where: { id: imageId } })
      await db.$executeRaw`DELETE FROM "WorksheetSheet" WHERE "authorId" = ${owner}`
      await db.$disconnect()
    }
    vi.unstubAllEnvs()
  })
  it('keeps ownership and permits only one concurrent writer from the same revision', async () => {
    const id = await store.saveWorksheetSheet({
      authorId: owner, title: 'Quiz', grammar: 'articles', source: 'x'.repeat(4000), level: 'A1',
      items: [{ line: 'Choose the fruit.', choices: ['pear', 'apple'], verification: 'unchecked' }],
    })
    expect(await store.readWorksheetSheet('other', id)).toBeNull()
    const sheet = await store.readWorksheetSheet(owner, id)
    expect(sheet?.source.length).toBe(4000)
    const version = sheet!.updatedAt.toISOString()
    const results = await Promise.all(['pear', 'apple'].map(answer =>
      store.updateWorksheetSheet(owner, id, [{ ...sheet!.items[0], answer }], version)))
    expect(results.filter(result => result.ok)).toHaveLength(1)
    expect(results).toContainEqual(expect.objectContaining({ reason: 'stale' }))
    const reloaded = await store.readWorksheetSheet(owner, id)
    expect(reloaded?.items[0]).toMatchObject({ verification: 'unchecked', answer: results[0].ok ? 'pear' : 'apple' })
  })
  it('round trips teacher acceptance and repeated sections in the chosen order', async () => {
    const items = ['second', 'first'].map(sectionId => ({
      sectionId, exercise: 'Travel', choices: [], activity: 'gap' as const,
      line: `The ${sectionId} train ______ here.`, answer: 'stops', accepted: true, verification: 'review' as const,
    }))
    const id = await store.saveWorksheetSheet({ authorId: owner, title: 'Travel', level: 'A1', grammar: '', source: '', items })
    expect((await store.readWorksheetSheet(owner, id))?.items).toEqual(items)
  })
  it('stores a single bulk approval without losing verification, excluded rows or formatting', async () => {
    const { acceptAll, formatSections } = await import('@/lib/lesson/worksheet-workspace')
    const id = await store.saveWorksheetSheet({
      authorId: owner, title: 'Transport', grammar: '', source: '', level: 'A1',
      items: [
        { line: 'Look at the train.', choices: [], verification: 'review', warning: 'Check the photo' },
        { line: 'Look at the bus.', choices: [], held: true, verification: 'unchecked' },
      ],
    })
    const sheet = (await store.readWorksheetSheet(owner, id))!
    const next = acceptAll(formatSections(sheet.items, 0, { alignment: 'center', bodySize: 12, lineSpacing: 1.5 }))
    const result = await store.updateWorksheetSheet(owner, id, next, sheet.updatedAt.toISOString())
    expect(result.ok).toBe(true)
    const loaded = (await store.readWorksheetSheet(owner, id))!
    expect(loaded.items).toEqual(next)
    expect(loaded.items[0]).toMatchObject({ accepted: true, verification: 'review', warning: 'Check the photo' })
    expect(loaded.items[1].accepted).toBeUndefined()
  })
  it('loads a saved style only for its owner and never treats a credit grant as paid branding', async () => {
    const styles = await import('@/lib/lesson/worksheet-style-store')
    const { DEFAULT_WORKSHEET_STYLE } = await import('@/lib/lesson/worksheet-style')
    const preset = { ...DEFAULT_WORKSHEET_STYLE, bodyFont: 'Poppins', bodySize: 12, headingSize: 18 }
    await db.billingAccount.create({ data: { userId: owner, balance: 10000 } })
    try {
      expect(await styles.worksheetBrandingAllowed(owner)).toBe(false)
      await styles.saveWorksheetStyle(owner, preset)
      expect(await styles.readWorksheetStyle(owner)).toEqual(preset)
      expect(await styles.readWorksheetStyle(randomUUID())).toEqual(DEFAULT_WORKSHEET_STYLE)
      await styles.saveWorksheetStyle(owner, { ...preset, bodySize: 10 })
      expect((await styles.readWorksheetStyle(owner)).bodySize).toBe(10)
    } finally {
      await db.billingAccount.delete({ where: { userId: owner } })
      await db.$executeRaw`DELETE FROM "WorksheetStyle" WHERE "authorId" = ${owner}`
    }
  })
  it('uses the same normalized tag and literal matching for count and search', async () => {
    await db.storedImage.create({ data: {
      id: imageId, blobUrl: 'https://example.org/test.webp', originalUrl: 'test', filename: 'test.webp',
      width: 416, height: 416, mimeType: 'image/webp', fileSize: 100,
      searchTerm: 'A 100% match', tags: ['  Ice   Cream  ', owner],
    } })
    const round = await db.$queryRaw<{ id: string }[]>(pictureRoundQuery(['ice cream', owner, 'a 100% match']))
    expect(round.map(row => row.id)).toEqual([imageId])
    expect(await db.$queryRaw(pictureRoundQuery(['ice', 'cream', '100%']))).toEqual([])
    for (const q of ['ice cream', '100%', '100_']) {
      const query = storedImageSearchQueries(parseImageSearchParams({ q, tags: owner }))
      const rows = await db.$queryRaw<{ id: string }[]>(query.pageQuery)
      const counts = await db.$queryRaw<{ count: number }[]>(query.countQuery)
      expect(rows.map(row => row.id)).toEqual(q === '100_' ? [] : [imageId])
      expect(counts[0].count).toBe(rows.length)
    }
  })
})
