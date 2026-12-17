import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  VOCABULARY_PROMPT_CREDIT_COST,
  buildVocabularySheetPrompt,
  createDeterministicStandaloneSheets,
  imageGenerationRequestSchema,
  imagePromptSheetsSchema,
  parseVocabularyPlan,
} from '@/lib/images/generation';
import {
  IMAGE_SEARCH_MAX_LIMIT,
  IMAGE_SEARCH_MAX_PAGE,
  librarySearchPath,
  parseImageSearchParams,
  readLibrarySearchPage,
} from '@/lib/images/library-search';
import { storedImageSearchQueries } from '@/lib/images/library-search-query';
import {
  confirmedCuratorWord,
  curatorLinkForConfirmedWord,
  suggestedGenericWord,
} from '@/lib/images/worksheet-images';

describe('worksheet library search', () => {
  it('normalizes a term and tag and keeps a small page size', () => {
    expect(parseImageSearchParams({
      q: '  Train  ',
      tags: ' Black   Hair ,TRAIN, train ',
      page: '2',
      limit: '3',
    })).toEqual({
      query: 'train',
      tags: ['black hair', 'train'],
      page: 2,
      limit: 3,
      skip: 3,
    });
    expect(librarySearchPath('  Ferry ')).toBe('/api/images/search?q=ferry&page=1&limit=8');
  });

  it('bounds page, limit, query length, and tag count', () => {
    const tags = Array.from({ length: 30 }, (_, index) => `word${index}`).join(',');
    const parsed = parseImageSearchParams({
      q: `  ${'ferry '.repeat(80)}`,
      tags,
      page: '999999',
      limit: '500',
    });
    expect(parsed.page).toBe(IMAGE_SEARCH_MAX_PAGE);
    expect(parsed.limit).toBe(IMAGE_SEARCH_MAX_LIMIT);
    expect(parsed.skip).toBe((IMAGE_SEARCH_MAX_PAGE - 1) * IMAGE_SEARCH_MAX_LIMIT);
    expect(parsed.query.length).toBeLessThanOrEqual(120);
    expect(parsed.tags).toHaveLength(20);
    expect(parsed.query.startsWith('ferry')).toBe(true);
  });

  it('falls back when page or limit is not a whole number and ignores a blank query', () => {
    expect(parseImageSearchParams({ q: '   ', page: '0', limit: 'nope' })).toMatchObject({
      query: '',
      page: 1,
      limit: 20,
      skip: 0,
    });
    expect(librarySearchPath('   ')).toBeNull();
    expect(librarySearchPath("Sam's answer is the ferry")).toContain('/api/images/search?q=');
    expect(librarySearchPath("Sam's answer is the ferry")).not.toContain('pixabay');
  });

  it('matches a normalized tag or search term without putting the raw text in the statement', () => {
    const params = parseImageSearchParams({ q: '100% Train_', tags: ' Black   Hair ' });
    const { pageQuery, countQuery } = storedImageSearchQueries(params);
    expect(pageQuery.text).toContain('ESCAPE');
    expect(pageQuery.text).toContain('unnest');
    expect(pageQuery.text).not.toContain('Train');
    expect(pageQuery.values).toContain('%100!% train!_%');
    expect(pageQuery.values).toContain('100% train_');
    expect(pageQuery.values).toContain('black hair');
    expect(pageQuery.values).not.toContain('Black   Hair');
    expect(countQuery.text).toContain('count(*)');
    expect(countQuery.values).toEqual(expect.arrayContaining(['100% train_', 'black hair']));
  });

  it('reads a library page and rejects a non-library image url', () => {
    expect(readLibrarySearchPage({
      success: true,
      data: {
        images: [{ id: '1', blobUrl: 'https://example.com/ferry.webp', searchTerm: 'Ferry', tags: ['ferry'] }],
        pagination: { hasNext: true },
      },
    })).toEqual({
      images: [{ id: '1', blobUrl: 'https://example.com/ferry.webp', searchTerm: 'Ferry', tags: ['ferry'] }],
      hasNext: true,
    });
    expect(readLibrarySearchPage({
      success: true,
      data: { images: [{ id: '1', blobUrl: 'javascript:alert(1)', tags: [] }] },
    })).toBeNull();
    expect(readLibrarySearchPage({ success: false })).toBeNull();
  });
});

describe('curator handoff', () => {
  it('opens a new curator link only for a confirmed generic word', () => {
    expect(suggestedGenericWord('  Ferry ')).toBe('Ferry');
    expect(suggestedGenericWord('ice-cream')).toBe('ice-cream');
    expect(curatorLinkForConfirmedWord('Ferry')).toBe('/tools/image-curator?word=Ferry');
    expect(confirmedCuratorWord('black hair')).toBe('black hair');
    expect(curatorLinkForConfirmedWord('black hair')).toBe('/tools/image-curator?word=black+hair');
  });

  it('does not suggest or link student sentences and names', () => {
    const sentence = "Sam's answer is the ferry";
    expect(suggestedGenericWord(sentence)).toBe('');
    expect(suggestedGenericWord('Sam Smith')).toBe('');
    expect(curatorLinkForConfirmedWord(sentence)).toBeNull();
    expect(confirmedCuratorWord('grade 3')).toBe('');
    expect(curatorLinkForConfirmedWord('')).toBeNull();
  });
});

describe('free standalone vocabulary sheets', () => {
  it('builds a stable sheet with the same layout as the metered planner', () => {
    const input = imageGenerationRequestSchema.parse({
      words: ['Ferry', 'train'],
      style: 'watercolor',
      sheets: 1,
      standalone: true,
    });
    const sheets = createDeterministicStandaloneSheets(input);
    expect(sheets).toEqual(createDeterministicStandaloneSheets(input));
    expect(imagePromptSheetsSchema.parse(sheets)).toHaveLength(1);
    expect(sheets[0].panels.map(panel => panel.caption)).toEqual([
      'Ferry', 'train', 'Ferry', 'train', 'Ferry', 'train',
    ]);
    expect(sheets[0].panels[0].tags).toEqual(['Ferry']);
    expect(sheets[0].prompt).toContain('1248 × 832 px');
    expect(sheets[0].prompt).toContain('invisible crop coordinates only');
    expect(sheets[0].prompt).toContain('same pen and watercolor style throughout');
    expect(sheets[0].prompt).toContain('Illustrate the word “Ferry”');
    expect(sheets[0].prompt).toContain('example 1 of the same word');
    expect(sheets[0].prompt).not.toContain('example 0');

    const planned = parseVocabularyPlan(JSON.stringify({
      panels: Array.from({ length: 6 }, (_, index) => ({
        kind: 'standalone',
        caption: 'ignored',
        description: `A plain ferry drawing ${index + 1}.`,
        wordIds: [1],
        descriptiveTags: ['dock', 'water', 'white'],
      })),
    }), { ...input, words: ['Ferry'] });
    expect(planned[0].prompt).toContain('invisible crop coordinates only');
    expect(sheets[0].prompt).toMatch(/^NO BLACK LINES BETWEEN IMAGES\./);
    expect(planned[0].prompt.split('\n\n').slice(0, 3)).toEqual(sheets[0].prompt.split('\n\n').slice(0, 3));
  });

  it('rejects scene mode, an empty list, too many words, and a short panel list', () => {
    const input = imageGenerationRequestSchema.parse({
      words: ['ferry'], style: 'comedic', sheets: 1, standalone: true,
    });
    expect(() => createDeterministicStandaloneSheets({ ...input, standalone: false }))
      .toThrow('standalone only');
    expect(() => createDeterministicStandaloneSheets({ ...input, words: [] }))
      .toThrow('at least one word');
    expect(() => createDeterministicStandaloneSheets({
      ...input,
      words: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
    })).toThrow('enough sheets');
    expect(() => buildVocabularySheetPrompt('manga', [])).toThrow('six panels');
  });

  it('keeps the free builder local and shows the metered credit cost', () => {
    const meter = readFileSync('src/lib/billing/meter.ts', 'utf8');
    expect(meter).toContain(`'Vocabulary prompts': ${VOCABULARY_PROMPT_CREDIT_COST}`);
    const panel = readFileSync('src/components/management_ui/ImageGenerationPanel.tsx', 'utf8');
    const free = panel.slice(panel.indexOf('function generateFreePrompts'), panel.indexOf('async function generatePrompts'));
    expect(free).toContain('createDeterministicStandaloneSheets');
    expect(free).not.toMatch(/fetch|generateWithBilling|openai|chatgpt|gemini/i);
    expect(panel).toContain('VOCABULARY_PROMPT_CREDIT_COST');
    expect(panel).toContain('Personal keys are not charged');
    const picker = readFileSync('src/components/lesson/WorksheetImagePicker.tsx', 'utf8');
    expect(picker).toContain('curatorLinkForConfirmedWord');
    expect(picker).toContain("window.open(curatorHref, '_blank', 'noopener,noreferrer')");
    expect(picker).not.toMatch(/pixabay|giphy|generateWithBilling/i);
  });
});
