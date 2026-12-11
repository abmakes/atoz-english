import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAuth, isUnauthorized } from '@/lib/auth';
import { Prisma } from '../../../../../prisma/app/generated/prisma/client';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const image = await prisma.storedImage.findUnique({
      where: { id },
      select: {
        id: true,
        filename: true,
        blobUrl: true,
        width: true,
        height: true,
        mimeType: true,
        searchTerm: true,
        tags: true,
        usageCount: true,
        lastUsedAt: true,
        createdAt: true,
        originalUrl: true,
        pixabayId: true,
        pixabayUser: true
      }
    });

    if (!image) {
      return NextResponse.json(
        { error: 'Image not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      image
    });

  } catch (error) {
    console.error('Error fetching image:', error);
    return NextResponse.json(
      { error: 'Failed to fetch image' },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireAuth();
    if (isUnauthorized(authResult)) return authResult;

    const { id } = await params;
    const body = await request.json();
    const { tags, searchTerm } = body;

    const updatedImage = await prisma.storedImage.update({
      where: { id },
      data: {
        ...(tags && { tags }),
        ...(searchTerm && { searchTerm }),
        lastUsedAt: new Date()
      },
      select: {
        id: true,
        filename: true,
        blobUrl: true,
        width: true,
        height: true,
        mimeType: true,
        searchTerm: true,
        tags: true,
        usageCount: true,
        lastUsedAt: true,
        createdAt: true
      }
    });

    return NextResponse.json({
      success: true,
      image: updatedImage
    });

  } catch (error) {
    console.error('Error updating image:', error);
    return NextResponse.json(
      { error: 'Failed to update image' },
      { status: 500 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requireAuth();
    if (isUnauthorized(authResult)) return authResult;

    const { id } = await params;
    const body = await request.json();
    if (!Array.isArray(body?.tags) || !body.tags.every((tag: unknown) => typeof tag === 'string')) {
      return NextResponse.json({ error: 'Expected a list of tags' }, { status: 400 });
    }

    const tags: string[] = body.tags;
    const uniqueTags = [...new Set(tags.map(tag => tag.trim()).filter(Boolean))];
    if (uniqueTags.length === 0) {
      return NextResponse.json({ error: 'Add at least one tag' }, { status: 400 });
    }

    const updated = await prisma.$executeRaw`
      UPDATE "StoredImage"
      SET "tags" = "tags" || ARRAY(
        SELECT incoming.tag
        FROM unnest(ARRAY[${Prisma.join(uniqueTags)}]::text[]) AS incoming(tag)
        WHERE NOT (incoming.tag = ANY("StoredImage"."tags"))
      ),
      "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${id}
    `;

    if (updated === 0) {
      return NextResponse.json({ error: 'Image not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error adding image tags:', error);
    return NextResponse.json({ error: 'Failed to add image tags' }, { status: 500 });
  }
}
