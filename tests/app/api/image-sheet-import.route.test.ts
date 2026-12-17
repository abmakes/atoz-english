import sharp from 'sharp';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/images/import-sheet/route';
import { SHEET_PANEL_SIZE } from '@/lib/images/sheet-layout';

const { put, del, findMany, createMany } = vi.hoisted(() => ({
  put: vi.fn(),
  del: vi.fn(),
  findMany: vi.fn(),
  createMany: vi.fn(),
}));

vi.mock('@vercel/blob', () => ({ put, del }));
vi.mock('@/lib/auth', () => ({ requireAuth: async () => ({ userId: 'teacher' }), isUnauthorized: () => false }));
vi.mock('@/lib/prisma', () => ({ prisma: { storedImage: { findMany, createMany } } }));

const panels = [
  { caption: 'The motorbike is driving onto a ferry.', tags: ['motorbike', 'driving', 'onto', 'ferry'] },
  ...['train', 'plane', 'car', 'bus', 'helicopter'].map(word => ({ caption: word, tags: [word] })),
];
let tile: Blob;
let wrongSize: Blob;

async function makeTile(size: number) {
  const image = await sharp({ create: { width: size, height: size, channels: 3, background: 'orange' } }).webp().toBuffer();
  return new Blob([Uint8Array.from(image)], { type: 'image/webp' });
}

function importRequest(tiles: Blob[] = panels.map(() => tile)) {
  const form = new FormData();
  form.set('panels', JSON.stringify(panels));
  tiles.forEach((image, index) => form.append('image', image, `panel-${index + 1}.webp`));
  return new Request('http://localhost/api/images/import-sheet', { method: 'POST', body: form });
}

describe('generated image sheet import', () => {
  beforeAll(async () => {
    [tile, wrongSize] = await Promise.all([makeTile(SHEET_PANEL_SIZE), makeTile(256)]);
  });

  beforeEach(() => {
    vi.resetAllMocks();
    put.mockImplementation(async (path: string) => ({ url: `https://example.com/${path}` }));
    del.mockResolvedValue(undefined);
    findMany.mockResolvedValue([]);
    createMany.mockResolvedValue({ count: 6 });
  });

  it('stores one batch of six WebPs with the matching captions and tags', async () => {
    const response = await POST(importRequest());
    expect(response.status).toBe(201);
    const result = await response.json();
    expect(result.savedCount).toBe(6);
    expect(put).toHaveBeenCalledTimes(6);
    expect(createMany).toHaveBeenCalledTimes(1);
    const rows = createMany.mock.calls[0][0].data;
    expect(result.images).toEqual(rows.map(({ id, blobUrl, searchTerm, tags }: Record<string, unknown>) =>
      ({ id, blobUrl, searchTerm, tags })));
    expect(rows.map((row: { searchTerm: string; tags: string[] }) =>
      ({ caption: row.searchTerm, tags: row.tags }))).toEqual(panels);
    expect(rows[0]).toMatchObject({
      width: 416, height: 416, mimeType: 'image/webp', fileSize: tile.size,
    });
    expect(new Set(rows.map((row: { id: string }) => row.id)).size).toBe(6);

    findMany.mockResolvedValue(rows);
    const repeated = await POST(importRequest());
    expect(repeated.status).toBe(200);
    expect(await repeated.json()).toEqual(result);
    expect(findMany.mock.calls[0][0]).toEqual(findMany.mock.calls[1][0]);
    expect(put).toHaveBeenCalledTimes(6);
    expect(createMany).toHaveBeenCalledTimes(1);
  });

  it('rejects a wrong-size WebP before uploading any tiles', async () => {
    const response = await POST(importRequest([wrongSize, tile, tile, tile, tile, tile]));
    expect(response.status).toBe(400);
    expect(put).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
  });

  it('cleans up uploaded blobs if the full sheet cannot be uploaded', async () => {
    put.mockRejectedValueOnce(new Error('Unavailable'));
    const response = await POST(importRequest());
    expect(response.status).toBe(502);
    expect(createMany).not.toHaveBeenCalled();
    expect(del.mock.calls[0][0]).toHaveLength(5);
  });

  it('keeps the committed records when an identical import wins the race', async () => {
    createMany.mockRejectedValueOnce(new Error('Duplicate IDs'));
    findMany.mockResolvedValueOnce([]).mockResolvedValueOnce(panels.map((_, index) => ({
      blobUrl: `https://example.com/winner-${index}.webp`,
    })));
    const response = await POST(importRequest());
    expect(response.status).toBe(200);
    expect(del.mock.calls[0][0]).toHaveLength(6);
    expect(del.mock.calls[0][0].every((url: string) => url.includes('/curator-images/'))).toBe(true);
  });
});
