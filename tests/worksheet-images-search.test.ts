import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const { queryRaw } = vi.hoisted(() => ({ queryRaw: vi.fn() }));

vi.mock('@/lib/prisma', () => ({ prisma: { $queryRaw: queryRaw } }));

import { GET } from '@/app/api/images/search/route';
import { IMAGE_SEARCH_MAX_LIMIT, IMAGE_SEARCH_MAX_PAGE } from '@/lib/images/library-search';

const image = {
  id: 'img_1',
  filename: 'ferry.webp',
  blobUrl: 'https://example.com/ferry.webp',
  width: 416,
  height: 416,
  mimeType: 'image/webp',
  searchTerm: 'ferry',
  tags: ['ferry', 'boat'],
  usageCount: 4,
  lastUsedAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
};

function request(query: string) {
  return GET(new NextRequest(`http://localhost/api/images/search${query}`));
}

describe('stored image search route', () => {
  beforeEach(() => {
    queryRaw.mockReset();
    queryRaw.mockImplementation(async (sql: { text: string }) => (
      sql.text.includes('count(*)') ? [{ count: 10 }] : [image]
    ));
  });

  it('looks up six exact transport terms in one read without calling billing', async () => {
    const response = await request('?word=Train&word=plane&word=motorbike&word=Ferry&word=taxi&word=Helicopter');
    expect(response.status).toBe(200);
    expect(queryRaw).toHaveBeenCalledTimes(1);
    expect(queryRaw.mock.calls[0][0].values).toEqual(['train', 'plane', 'motorbike', 'ferry', 'taxi', 'helicopter']);
    expect((await response.json()).data.images[0].id).toBe(image.id);
  });

  it('rejects empty or oversized picture rounds before querying', async () => {
    for (const query of ['?word=%20', '?word=' + 'a'.repeat(81), '?word=a&word=b&word=c&word=d&word=e&word=f&word=g']) {
      expect((await request(query)).status).toBe(400);
    }
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('returns a bounded page for a normalized term', async () => {
    const response = await request('?q=%20Ferry%20&page=1&limit=3');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.success).toBe(true);
    expect(body.data.images).toEqual([{
      ...image,
      createdAt: image.createdAt.toISOString(),
    }]);
    expect(body.data.pagination).toEqual({
      page: 1,
      limit: 3,
      totalCount: 10,
      totalPages: 4,
      hasNext: true,
      hasPrev: false,
    });
    const statements = queryRaw.mock.calls.map(call => call[0] as { text: string; values: unknown[] });
    expect(statements).toHaveLength(2);
    expect(statements.every(sql => sql.values.includes('ferry'))).toBe(true);
    expect(statements.some(sql => sql.text.includes('LIMIT'))).toBe(true);
    expect(statements.some(sql => sql.values.includes(3))).toBe(true);
  });

  it('clamps an oversized page and normalizes tag filters before querying', async () => {
    const response = await request('?q=Train&tags=Black%20%20Hair,TRAIN&page=999999&limit=500');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.pagination.page).toBe(IMAGE_SEARCH_MAX_PAGE);
    expect(body.data.pagination.limit).toBe(IMAGE_SEARCH_MAX_LIMIT);
    const pageSql = queryRaw.mock.calls.map(call => call[0] as { text: string; values: unknown[] })
      .find(sql => sql.text.includes('LIMIT'));
    expect(pageSql?.values).toEqual(expect.arrayContaining([
      'train',
      'black hair',
      IMAGE_SEARCH_MAX_LIMIT,
      (IMAGE_SEARCH_MAX_PAGE - 1) * IMAGE_SEARCH_MAX_LIMIT,
    ]));
    expect(pageSql?.text).not.toContain('Train');
    expect(pageSql?.values).not.toContain('Black   Hair');
  });

  it('returns an error page when the library query fails', async () => {
    queryRaw.mockRejectedValue(new Error('database unavailable'));
    const response = await request('?q=ferry');
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Failed to search images' });
  });
});
