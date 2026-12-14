import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { storedImageSearchQueries } from '@/lib/images/library-search-query'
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
  it('uses the same normalized tag and literal matching for count and search', async () => {
    await db.storedImage.create({ data: {
      id: imageId, blobUrl: 'https://example.org/test.webp', originalUrl: 'test', filename: 'test.webp',
      width: 416, height: 416, mimeType: 'image/webp', fileSize: 100,
      searchTerm: 'A 100% match', tags: ['  Ice   Cream  ', owner],
    } })
    for (const q of ['ice cream', '100%', '100_']) {
      const query = storedImageSearchQueries(parseImageSearchParams({ q, tags: owner }))
      const rows = await db.$queryRaw<{ id: string }[]>(query.pageQuery)
      const counts = await db.$queryRaw<{ count: number }[]>(query.countQuery)
      expect(rows.map(row => row.id)).toEqual(q === '100_' ? [] : [imageId])
      expect(counts[0].count).toBe(rows.length)
    }
  })
})
