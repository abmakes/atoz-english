import { normalizeImageKeyword } from './inventory';

export const IMAGE_SEARCH_DEFAULT_LIMIT = 20;
export const IMAGE_SEARCH_MAX_LIMIT = 48;
export const IMAGE_SEARCH_MAX_PAGE = 200;
export const IMAGE_SEARCH_MAX_QUERY = 120;
export const IMAGE_SEARCH_MAX_TAGS = 20;
export const WORKSHEET_LIBRARY_PAGE_SIZE = 8;

export type ImageSearchParams = {
  query: string;
  tags: string[];
  page: number;
  limit: number;
  skip: number;
};

export function parseImageSearchParams(input: {
  q?: string | null;
  tags?: string | null;
  page?: string | null;
  limit?: string | null;
}): ImageSearchParams {
  const page = boundInt(input.page, 1, 1, IMAGE_SEARCH_MAX_PAGE);
  const limit = boundInt(input.limit, IMAGE_SEARCH_DEFAULT_LIMIT, 1, IMAGE_SEARCH_MAX_LIMIT);
  const query = normalizeImageKeyword((input.q ?? '').slice(0, 500)).slice(0, IMAGE_SEARCH_MAX_QUERY);
  const tags = [...new Set(
    (input.tags ?? '')
      .split(',')
      .slice(0, IMAGE_SEARCH_MAX_TAGS * 2)
      .map(tag => normalizeImageKeyword(tag).slice(0, IMAGE_SEARCH_MAX_QUERY))
      .filter(Boolean),
  )].slice(0, IMAGE_SEARCH_MAX_TAGS);
  return { query, tags, page, limit, skip: (page - 1) * limit };
}

export function librarySearchPath(query: string, page = 1) {
  const parsed = parseImageSearchParams({
    q: query,
    page: String(page),
    limit: String(WORKSHEET_LIBRARY_PAGE_SIZE),
  });
  if (!parsed.query) return null;
  const params = new URLSearchParams({
    q: parsed.query,
    page: String(parsed.page),
    limit: String(parsed.limit),
  });
  return `/api/images/search?${params.toString()}`;
}

export type LibraryImage = {
  id: string;
  blobUrl: string;
  searchTerm: string | null;
  tags: string[];
};

export function readLibrarySearchPage(payload: unknown): { images: LibraryImage[]; hasNext: boolean } | null {
  if (!payload || typeof payload !== 'object') return null;
  const body = payload as { success?: unknown; data?: unknown };
  if (body.success !== true || !body.data || typeof body.data !== 'object') return null;
  const data = body.data as { images?: unknown; pagination?: { hasNext?: unknown } };
  if (!Array.isArray(data.images)) return null;
  const images: LibraryImage[] = [];
  for (const image of data.images) {
    if (!image || typeof image !== 'object') return null;
    const row = image as { id?: unknown; blobUrl?: unknown; searchTerm?: unknown; tags?: unknown };
    if (typeof row.id !== 'string' || !row.id || typeof row.blobUrl !== 'string' || !isLibraryImageUrl(row.blobUrl)) {
      return null;
    }
    images.push({
      id: row.id,
      blobUrl: row.blobUrl,
      searchTerm: typeof row.searchTerm === 'string' ? row.searchTerm : null,
      tags: Array.isArray(row.tags) && row.tags.every(tag => typeof tag === 'string') ? row.tags : [],
    });
  }
  return { images, hasNext: data.pagination?.hasNext === true };
}

export function isLibraryImageUrl(url: string) {
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

function boundInt(raw: string | null | undefined, fallback: number, min: number, max: number) {
  if (raw == null || !/^\d+$/.test(raw.trim())) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min) return fallback;
  return Math.min(value, max);
}
