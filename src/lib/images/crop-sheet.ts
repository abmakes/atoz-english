import { assertPastableImage, encodeCanvasAsWebp } from './pasted-question-image';
import { getSheetPanelRects, MAX_SHEET_PANEL_BYTES, SHEET_PANEL_SIZE } from './sheet-layout';

export async function cropSheetAsWebp(file: File): Promise<File[]> {
  const problem = assertPastableImage(file);
  if (problem) throw new Error(problem);

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Could not open that image. Try a PNG, JPEG, or WebP file.');
  });
  try {
    const rects = getSheetPanelRects(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SHEET_PANEL_SIZE;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare the image crops.');
    context.imageSmoothingQuality = 'high';

    const files = [];
    for (const [index, { x, y, width, height }] of rects.entries()) {
      const tile = await createImageBitmap(bitmap, x, y, width, height);
      try {
        context.clearRect(0, 0, SHEET_PANEL_SIZE, SHEET_PANEL_SIZE);
        context.drawImage(tile, 0, 0, SHEET_PANEL_SIZE, SHEET_PANEL_SIZE);
      } finally {
        tile.close();
      }
      const cropped = await encodeCanvasAsWebp(canvas);
      if (cropped.size > MAX_SHEET_PANEL_BYTES) throw new Error('A panel is too large to upload.');
      files.push(new File([cropped], `panel-${index + 1}.webp`, { type: cropped.type }));
    }
    return files;
  } finally {
    bitmap.close();
  }
}
