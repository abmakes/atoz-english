import { Prisma } from '../../../prisma/app/generated/prisma/client';
import type { ImageSearchParams } from './library-search';

function normalized(expression: Prisma.Sql) {
  return Prisma.sql`btrim(regexp_replace(lower(coalesce(${expression}, '')), '[[:space:]]+', ' ', 'g'))`;
}

function likePattern(query: string) {
  return `%${query.replace(/[!%_]/g, match => `!${match}`)}%`;
}

export function storedImageSearchWhere(query: string, tags: string[]) {
  const clauses: Prisma.Sql[] = [];
  if (query) {
    clauses.push(Prisma.sql`(
      ${normalized(Prisma.sql`image."searchTerm"`)} LIKE ${likePattern(query)} ESCAPE '!'
      OR EXISTS (
        SELECT 1
        FROM unnest(image."tags") AS terms(term)
        WHERE ${normalized(Prisma.sql`term`)} = ${query}
      )
    )`);
  }
  if (tags.length > 0) {
    const list = Prisma.join(tags.map(tag => Prisma.sql`${tag}`));
    clauses.push(Prisma.sql`EXISTS (
      SELECT 1
      FROM unnest(image."tags") AS terms(term)
      WHERE ${normalized(Prisma.sql`term`)} IN (${list})
    )`);
  }
  if (clauses.length === 0) return Prisma.sql`TRUE`;
  return Prisma.join(clauses, ' AND ');
}

const imageColumns = Prisma.sql`
  image."id" AS "id",
  image."filename" AS "filename",
  image."blobUrl" AS "blobUrl",
  image."width" AS "width",
  image."height" AS "height",
  image."mimeType" AS "mimeType",
  image."searchTerm" AS "searchTerm",
  image."tags" AS "tags",
  image."usageCount" AS "usageCount",
  image."lastUsedAt" AS "lastUsedAt",
  image."createdAt" AS "createdAt"
`;

// A round needs the best matches for *each* word. A shared LIMIT would let
// one common term crowd out the other words. Deduplicate repeated tags first.
export function pictureRoundQuery(words: string[]) {
  return Prisma.sql`
    WITH matches AS (
      SELECT image."id", keyword, row_number() OVER (
        PARTITION BY keyword ORDER BY image."createdAt" DESC, image."id"
      ) AS position
      FROM "StoredImage" image
      CROSS JOIN LATERAL (
        SELECT DISTINCT ${normalized(Prisma.sql`term`)} AS keyword
        FROM unnest(array_prepend(image."searchTerm", image."tags")) AS terms(term)
      ) keywords
      WHERE keyword IN (${Prisma.join(words)})
    )
    SELECT image."id", image."blobUrl", image."searchTerm", image."tags"
    FROM "StoredImage" image
    WHERE image."id" IN (SELECT "id" FROM matches WHERE position <= 40)
    ORDER BY image."createdAt" DESC, image."id"
  `;
}

export function storedImageSearchQueries(params: ImageSearchParams) {
  const where = storedImageSearchWhere(params.query, params.tags);
  return {
    pageQuery: Prisma.sql`
      SELECT ${imageColumns}
      FROM "StoredImage" AS image
      WHERE ${where}
      ORDER BY image."usageCount" DESC, image."createdAt" DESC, image."id" ASC
      LIMIT ${params.limit} OFFSET ${params.skip}
    `,
    countQuery: Prisma.sql`
      SELECT count(*)::int AS "count"
      FROM "StoredImage" AS image
      WHERE ${where}
    `,
  };
}
