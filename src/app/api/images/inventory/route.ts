import { NextResponse } from 'next/server';
import { isUnauthorized, requireAuth } from '@/lib/auth';
import {
  normalizeImageKeyword,
  type ImageInventorySummary,
  type InventoryImage,
} from '@/lib/images/inventory';
import { prisma } from '@/lib/prisma';
import wordsByCefr from '@/json/words_by_cefr.json';
import { Prisma } from '../../../../../prisma/app/generated/prisma/client';

const WORDS = [...new Set(Object.values(wordsByCefr).flat().map(normalizeImageKeyword))];
const PAGE_SIZE = 40;
const PRIVATE_HEADERS = { 'Cache-Control': 'private, no-store' };

// Both views match whole search terms or tags, treating repeated metadata as one match per image.
const imageKeywords = Prisma.sql`
  SELECT btrim(regexp_replace(lower(term), '[[:space:]]+', ' ', 'g')) AS keyword
  FROM unnest(array_prepend(image."searchTerm", image."tags")) AS terms(term)
`;

export async function GET(request: Request) {
  try {
    const authResult = await requireAuth();
    if (isUnauthorized(authResult)) return authResult;

    const { searchParams } = new URL(request.url);
    if (searchParams.get('view') === 'images') {
      const page = Number(searchParams.get('page') ?? '1');
      if (!Number.isSafeInteger(page) || page < 1 || page > 1_000_000) {
        return NextResponse.json({ error: 'Invalid page' }, { status: 400 });
      }

      const word = normalizeImageKeyword(searchParams.get('word') ?? '');
      const where = word
        ? Prisma.sql`WHERE EXISTS (
            SELECT 1 FROM (${imageKeywords}) AS keywords WHERE keyword = ${word}
          )`
        : Prisma.empty;
      const images = await prisma.$queryRaw<InventoryImage[]>`
        SELECT image."id", image."filename", image."blobUrl", image."searchTerm", image."tags"
        FROM "StoredImage" AS image
        ${where}
        ORDER BY image."filename", image."id"
        LIMIT ${PAGE_SIZE + 1} OFFSET ${(page - 1) * PAGE_SIZE}
      `;

      return NextResponse.json({
        images: images.slice(0, PAGE_SIZE),
        hasNextPage: images.length > PAGE_SIZE,
      }, { headers: PRIVATE_HEADERS });
    }

    const [summary] = await prisma.$queryRaw<ImageInventorySummary[]>`
      WITH word_counts AS (
        SELECT keywords.keyword, count(DISTINCT image.id)::int AS count
        FROM "StoredImage" AS image
        CROSS JOIN LATERAL (${imageKeywords}) AS keywords
        WHERE keywords.keyword = ANY(${WORDS}::text[])
        GROUP BY keywords.keyword
      )
      SELECT
        (SELECT count(*)::int FROM "StoredImage") AS "totalImages",
        coalesce(jsonb_object_agg(keyword, count), '{}'::jsonb) AS counts
      FROM word_counts
    `;

    return NextResponse.json(summary, { headers: PRIVATE_HEADERS });
  } catch (error) {
    console.error('Error loading image inventory:', error);
    return NextResponse.json({ error: 'Failed to load image inventory' }, { status: 500 });
  }
}
