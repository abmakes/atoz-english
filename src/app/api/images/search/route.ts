import { NextRequest, NextResponse } from 'next/server';
import { parseImageSearchParams } from '@/lib/images/library-search';
import { pictureRoundQuery, storedImageSearchQueries } from '@/lib/images/library-search-query';
import { normalizeImageKeyword } from '@/lib/images/inventory';
import { prisma } from '@/lib/prisma';

type StoredImageRow = {
  id: string;
  filename: string;
  blobUrl: string;
  width: number;
  height: number;
  mimeType: string;
  searchTerm: string | null;
  tags: string[];
  usageCount: number;
  lastUsedAt: Date | null;
  createdAt: Date;
};

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    if (searchParams.has('word')) {
      const words = [...new Set(searchParams.getAll('word').map(normalizeImageKeyword))];
      if (words.length > 6 || words.some(word => !word || word.length > 80)) {
        return NextResponse.json({ error: 'Use up to six vocabulary words.' }, { status: 400 });
      }
      const images = await prisma.$queryRaw(pictureRoundQuery(words));
      return NextResponse.json({ success: true, data: { images } }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const params = parseImageSearchParams({
      q: searchParams.get('q'),
      tags: searchParams.get('tags'),
      page: searchParams.get('page'),
      limit: searchParams.get('limit'),
    });
    const { pageQuery, countQuery } = storedImageSearchQueries(params);
    const [images, counts] = await Promise.all([
      prisma.$queryRaw<StoredImageRow[]>(pageQuery),
      prisma.$queryRaw<{ count: number }[]>(countQuery),
    ]);
    const totalCount = Number(counts[0]?.count ?? 0);
    const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / params.limit);

    return NextResponse.json({
      success: true,
      data: {
        images,
        pagination: {
          page: params.page,
          limit: params.limit,
          totalCount,
          totalPages,
          hasNext: params.page < totalPages,
          hasPrev: params.page > 1,
        },
      },
    });
  } catch (error) {
    console.error('Error searching images:', error);
    return NextResponse.json(
      { error: 'Failed to search images' },
      { status: 500 },
    );
  }
}
