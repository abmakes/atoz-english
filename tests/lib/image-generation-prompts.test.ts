import { describe, expect, it } from 'vitest';
import {
  createVocabularyPlanPrompt,
  imageGenerationRequestSchema,
  parseVocabularyPlan,
  withBorderlessCuts,
  worksheetPictureSheet,
} from '@/lib/images/generation';
import { getSheetPanelRects } from '@/lib/images/sheet-layout';

describe('generated sheet crop order', () => {
  it('keeps each panel aligned to its caption in reading order', () => {
    expect(getSheetPanelRects(1248, 832)).toEqual([
      { x: 0, y: 0, width: 416, height: 416 },
      { x: 416, y: 0, width: 416, height: 416 },
      { x: 832, y: 0, width: 416, height: 416 },
      { x: 0, y: 416, width: 416, height: 416 },
      { x: 416, y: 416, width: 416, height: 416 },
      { x: 832, y: 416, width: 416, height: 416 },
    ]);
    expect(getSheetPanelRects(1536, 1024)[5]).toEqual({ x: 1024, y: 512, width: 512, height: 512 });
    expect(() => getSheetPanelRects(1024, 1024)).toThrow('3:2 landscape sheet');
  });
});

describe('vocabulary image generation prompts', () => {
  it('puts the no-black-lines rule first on worksheets and restored curator prompts without duplicating it', () => {
    const worksheet = worksheetPictureSheet(['train', 'plane', 'ferry']);
    for (const prompt of [worksheet.prompt, withBorderlessCuts('Previously saved sheet')]) {
      expect(prompt).toMatch(/^NO BLACK LINES BETWEEN IMAGES\./);
      expect(prompt).toContain('both vertical cuts and the horizontal cut');
      expect(prompt.split('\n\n').at(-1)).toContain('Remove any black lines');
      expect(withBorderlessCuts(prompt)).toBe(prompt);
    }
  });

  it('formats five separate sheets of six panels and keeps the vocabulary tags', () => {
    const input = imageGenerationRequestSchema.parse({
      words: ['motorbike', 'driving', 'ferry', 'onto', 'helicopter'],
      style: 'manga',
      sheets: 5,
      standalone: false,
    });
    const panels = Array.from({ length: 30 }, (_, index) => ({
      kind: 'scene',
      caption: `A rider is driving a motorbike onto a ferry near dock ${index + 1}.`,
      description: `The motorbike is halfway up the ramp to the ferry at dock ${index + 1}.`,
      wordIds: [1, 2, 3, 4],
      descriptiveTags: ['ramp', 'helmet'],
    }));
    panels[29] = {
      kind: 'standalone',
      caption: 'A small helicopter',
      description: 'A small green helicopter viewed from the side.',
      wordIds: [5],
      descriptiveTags: ['small', 'green', 'side view'],
    };

    const sheets = parseVocabularyPlan(`\`\`\`json\n${JSON.stringify({ panels })}\n\`\`\``, input);
    expect(sheets).toHaveLength(5);
    for (const sheet of sheets) expect(sheet.prompt).toMatch(/^NO BLACK LINES BETWEEN IMAGES\./);
    expect(sheets.every(sheet => sheet.panels.length === 6)).toBe(true);
    expect(sheets[0].panels[0].tags).toEqual(['motorbike', 'driving', 'ferry', 'onto', 'ramp', 'helmet']);
    expect(sheets[4].panels[5]).toEqual({ caption: 'helicopter', tags: ['helicopter', 'small', 'green', 'side view'] });
    expect(sheets[4].prompt).toContain('6. Illustrate the word “helicopter”');
    expect(sheets[0].prompt).toContain('1248 × 832 px');
    expect(sheets[0].prompt).toContain('416 × 416 px');
    expect(sheets[0].prompt).toContain('invisible crop coordinates only');
    expect(sheets[0].prompt).toContain('zero pixels of spacing');
    expect(sheets[0].prompt).toContain('Do not draw any divider lines, borders, gutters');
    expect(sheets[0].prompt).toContain('same manga comic style throughout');
    expect(createVocabularyPlanPrompt(input)).toContain('exactly 30 distinct panels');

    expect(() => parseVocabularyPlan(JSON.stringify({ panels: panels.slice(1) }), input))
      .toThrow('Incorrect number of panels');
  });

  it('keeps one vocabulary focus and adds useful visible tags in standalone mode', () => {
    const input = imageGenerationRequestSchema.parse({
      words: ['nice', ' train ', 'TRAIN'], style: 'watercolor', sheets: 1, standalone: true,
    });
    expect(input.words).toHaveLength(2);
    const panels = Array.from({ length: 6 }, (_, index) => ({
      kind: 'standalone',
      caption: 'Ignored in favor of the selected word',
      description: `A girl with black hair and blue eyes giving a friendly wave, variation ${index + 1}.`,
      wordIds: [index === 0 ? 2 : 1],
      descriptiveTags: ['friendly', 'girl', 'waving', 'Black Hair', 'blue eyes'],
    }));
    panels[0].description = 'A small red train with round wheels.';
    panels[0].descriptiveTags = [' TRAIN ', 'red', 'small', 'round wheels', 'artwork'];
    const [sheet] = parseVocabularyPlan(JSON.stringify({ panels }), input);
    expect(sheet.prompt).toContain('transparent background if supported, or on pure white');
    expect(sheet.prompt).toContain('Illustrate the word “nice”. A girl with black hair and blue eyes giving a friendly wave');
    expect(sheet.panels[0]).toEqual({ caption: 'TRAIN', tags: ['TRAIN', 'red', 'small', 'round wheels'] });
    expect(sheet.panels[1]).toEqual({ caption: 'nice', tags: ['nice', 'friendly', 'girl', 'waving', 'black hair', 'blue eyes'] });

    const badPanels = [{ ...panels[0], wordIds: [1, 2] }, ...panels.slice(1)];
    expect(() => parseVocabularyPlan(JSON.stringify({ panels: badPanels }), input))
      .toThrow('Expected one standalone vocabulary ID');
    const tooFewTags = [{ ...panels[0], descriptiveTags: ['red', 'RED', 'small'] }, ...panels.slice(1)];
    expect(() => parseVocabularyPlan(JSON.stringify({ panels: tooFewTags }), input))
      .toThrow('at least four distinct');
    const missingWord = [{ ...panels[0], wordIds: [1] }, ...panels.slice(1)];
    expect(() => parseVocabularyPlan(JSON.stringify({ panels: missingWord }), input))
      .toThrow('Some selected vocabulary was omitted');
    expect(imageGenerationRequestSchema.safeParse({
      ...input, words: ['car', 'train', 'ferry', 'bike', 'plane', 'van', 'bus'],
    }).success).toBe(false);
  });
});
