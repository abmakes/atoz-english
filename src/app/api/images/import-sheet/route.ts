import { createHash, randomUUID } from 'node:crypto';
import { del, put } from '@vercel/blob';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { isUnauthorized, requireAuth } from '@/lib/auth';
import { imageSheetPanelsSchema } from '@/lib/images/generation';
import { normalizeImageKeyword } from '@/lib/images/inventory';
import { MAX_SHEET_PANEL_BYTES, PANELS_PER_SHEET, SHEET_PANEL_SIZE } from '@/lib/images/sheet-layout';
import { prisma } from '@/lib/prisma';

async function readPanels(form: FormData) {
  const metadata = form.get('panels');
  if (typeof metadata !== 'string') throw new Error('Missing captions and tags for the sheet.');
  let value: unknown;
  try {
    value = JSON.parse(metadata);
  } catch {
    throw new Error('The sheet captions and tags are invalid.');
  }
  const parsed = imageSheetPanelsSchema.safeParse(value);
  if (!parsed.success) throw new Error('Six panels with captions and tags are required.');
  const files = form.getAll('image');
  if (files.length !== PANELS_PER_SHEET) throw new Error('Six WebP images are required.');

  return Promise.all(parsed.data.map(async ({ caption, tags }, index) => {
    const file = files[index];
    if (!(file instanceof File) || file.type !== 'image/webp' || !file.size || file.size > MAX_SHEET_PANEL_BYTES) {
      throw new Error(`Panel ${index + 1} must be a WebP image under 512 KB.`);
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const info = await sharp(bytes, { limitInputPixels: SHEET_PANEL_SIZE ** 2 }).metadata().catch(() => null);
    if (info?.format !== 'webp' || info.width !== SHEET_PANEL_SIZE || info.height !== SHEET_PANEL_SIZE || (info.pages ?? 1) > 1) {
      throw new Error(`Panel ${index + 1} must be a 416 × 416 still WebP image.`);
    }
    return { caption, tags: [...new Set(tags.map(normalizeImageKeyword))], bytes };
  }));
}

async function cleanUpUploads(urls: string[]) {
  if (urls.length) {
    await del(urls).catch(error => console.error('Could not clean up generated image uploads:', error));
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    if (isUnauthorized(auth)) return auth;

    let panels: Awaited<ReturnType<typeof readPanels>>;
    try {
      panels = await readPanels(await request.formData());
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid image sheet.' }, { status: 400 });
    }

    // A retry of the same sheet uses the same row IDs, even if its first response was lost.
    const digest = createHash('sha256');
    for (const { caption, tags, bytes } of panels) {
      digest.update(JSON.stringify([caption, [...tags].sort(), bytes.byteLength])).update(bytes);
    }
    const key = digest.digest('hex');
    const ids = panels.map((_, index) => `curated_${key}_${index + 1}`);
    const findSaved = () => prisma.storedImage.findMany({
      where: { id: { in: ids } },
      select: { id: true, blobUrl: true, searchTerm: true, tags: true },
      orderBy: { id: 'asc' },
    });
    const savedResponse = (images: Awaited<ReturnType<typeof findSaved>>, status = 200) =>
      NextResponse.json({
        savedCount: images.length,
        images: images.map(({ id, blobUrl, searchTerm, tags }) => ({ id, blobUrl, searchTerm, tags })),
      }, { status });
    const existing = await findSaved();
    if (existing.length === PANELS_PER_SHEET) {
      return savedResponse(existing);
    }

    const attempt = randomUUID();
    const uploads = await Promise.allSettled(panels.map(async ({ caption, tags, bytes }, index) => {
      const label = tags[0].replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'panel';
      const filename = `generated-${label}-${attempt}-${index + 1}.webp`;
      const blob = await put(`curator-images/${filename}`, bytes, { access: 'public', contentType: 'image/webp' });
      return {
        id: ids[index],
        filename,
        originalUrl: `generated://${key}/${index + 1}`,
        blobUrl: blob.url,
        searchTerm: caption,
        tags,
        mimeType: 'image/webp',
        width: SHEET_PANEL_SIZE,
        height: SHEET_PANEL_SIZE,
        fileSize: bytes.byteLength,
      };
    }));

    const rows = uploads.flatMap(upload => upload.status === 'fulfilled' ? [upload.value] : []);
    const urls = rows.map(row => row.blobUrl);
    if (rows.length !== PANELS_PER_SHEET) {
      await cleanUpUploads(urls);
      return NextResponse.json({ error: 'Could not upload all six images. Try saving again.' }, { status: 502 });
    }

    try {
      await prisma.storedImage.createMany({ data: rows });
    } catch (error) {
      // Check for a committed write or a concurrent retry before removing this attempt's blobs.
      const saved = await findSaved().catch(() => null);
      if (saved) {
        const referencedUrls = new Set(saved.map(row => row.blobUrl));
        await cleanUpUploads(urls.filter(url => !referencedUrls.has(url)));
        if (saved.length === PANELS_PER_SHEET) {
          return savedResponse(saved);
        }
      }
      throw error;
    }

    return savedResponse(rows, 201);
  } catch (error) {
    console.error('Could not save generated sheet:', error);
    return NextResponse.json({ error: 'Could not save the sheet to the image library. Try saving again.' }, { status: 500 });
  }
}
