'use client';

import { generateWithBilling } from '@/lib/billing/client'
import { useEffect, useState, type FormEvent } from 'react';
import { Copy, Loader2, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { useCustomToast } from '@/components/ui/CustomToast';
import GeneratedSheetImport from '@/components/management_ui/GeneratedSheetImport';
import {
  IMAGE_STYLES, MAX_IMAGE_SHEETS, PANELS_PER_SHEET, VOCABULARY_PROMPT_CREDIT_COST,
  createDeterministicStandaloneSheets, imageGenerationRequestSchema, imagePromptSheetsSchema, withBorderlessCuts,
  type ImageGenerationRequest, type ImagePromptSheet,
} from '@/lib/images/generation';

const DRAFT_KEY = 'image-curator-generation-draft-v1';
type PromptBatch = { sheets: ImagePromptSheet[]; saved: number[] };

type Props = {
  words: string[];
  addWords: (words: string[]) => boolean;
  removeWord: (word: string) => void;
  clearWords: () => void;
  active: boolean;
  onImagesSaved: () => void;
};

export default function ImageGenerationPanel({ words, addWords, removeWord, clearWords, active, onImagesSaved }: Props) {
  const { addToast } = useCustomToast();
  const [customWords, setCustomWords] = useState('');
  const [style, setStyle] = useState<ImageGenerationRequest['style']>('comedic');
  const [sheets, setSheets] = useState(1);
  const [standalone, setStandalone] = useState(false);
  const [batch, setBatch] = useState<PromptBatch>({ sheets: [], saved: [] });
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const slots = sheets * PANELS_PER_SHEET;
  const needsMoreSheets = standalone && words.length > slots;
  const freeOverflow = words.length > slots;
  const displaySheets = batch.sheets.map(sheet => ({ ...sheet, prompt: withBorderlessCuts(sheet.prompt) }));

  useEffect(() => {
    try {
      const draft = JSON.parse(window.localStorage.getItem(DRAFT_KEY) ?? 'null');
      const parsed = imagePromptSheetsSchema.safeParse(draft?.sheets);
      if (!parsed.success) return;
      const saved = Array.isArray(draft.saved)
        ? draft.saved.filter((index: unknown) =>
            typeof index === 'number' && Number.isInteger(index) && index >= 0 && index < parsed.data.length
          )
        : [];
      setBatch({ sheets: parsed.data, saved });
    } catch {
      // The prompt planner can still be used when browser storage is unavailable.
    }
  }, []);

  function updateBatch(next: PromptBatch) {
    setBatch(next);
    try {
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
    } catch {
      // Keep the current batch available until the page closes.
    }
  }

  function submitWords(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (addWords(customWords.split(/[,\n]/))) setCustomWords('');
  }

  function generateFreePrompts() {
    setError('');
    const pendingWords = customWords.split(/[,\n]/).map(word => word.trim()).filter(Boolean);
    const parsed = imageGenerationRequestSchema.safeParse({
      words: [...words, ...pendingWords], style, sheets, standalone: true,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the generation settings.');
      return;
    }
    if (pendingWords.length) {
      if (!addWords(pendingWords)) return;
      setCustomWords('');
    }
    updateBatch({ sheets: createDeterministicStandaloneSheets(parsed.data), saved: [] });
    addToast('Free standalone prompts are ready. No credits were used.', { variant: 'success' });
  }

  async function generatePrompts() {
    setError('');
    const pendingWords = customWords.split(/[,\n]/).map(word => word.trim()).filter(Boolean);
    const parsed = imageGenerationRequestSchema.safeParse({
      words: [...words, ...pendingWords], style, sheets, standalone,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the generation settings.');
      return;
    }
    if (pendingWords.length) {
      if (!addWords(pendingWords)) return;
      setCustomWords('');
    }
    setIsGenerating(true);
    try {
      const response = await generateWithBilling('/api/images/generate-prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not generate the image prompts.');
      updateBatch({ sheets: imagePromptSheetsSchema.parse(data.sheets), saved: [] });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not generate the image prompts.');
    } finally {
      setIsGenerating(false);
    }
  }

  async function copyPrompt(prompt: string, message: string) {
    try {
      await navigator.clipboard.writeText(prompt);
      addToast(message, { variant: 'success' });
    } catch {
      addToast('Clipboard unavailable. Select and copy the prompt text directly.', { variant: 'error' });
    }
  }

  return (
    <aside hidden={!active} className="h-fit rounded-xl border border-slate-200 bg-white p-4 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-[#114257]">Generate image prompts</h2>
        <span className="text-sm tabular-nums text-slate-600" aria-live="polite">{words.length} selected</span>
      </div>
      <p className="mb-3 mt-1 text-sm text-slate-600">
        Select vocabulary from the list or add your own words below.
      </p>

      {words.length > 0 && (
        <div className="mb-3 space-y-2">
          <ul className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
            {words.map(word => (
              <li key={word}>
                <button
                  type="button"
                  aria-label={`Remove ${word} from generation`}
                  onClick={() => removeWord(word)}
                  className="flex items-center gap-1 rounded-full bg-sky-50 px-2 py-1 text-xs font-medium text-[#114257] hover:bg-sky-100"
                >
                  {word} <X aria-hidden="true" className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="text-xs text-slate-600 underline" onClick={clearWords}>
            Clear selected words
          </button>
        </div>
      )}

      <form onSubmit={submitWords} className="mb-4 flex items-end gap-2">
        <label className="min-w-0 flex-1 text-sm font-medium">
          Add words
          <Input
            className="mt-1"
            value={customWords}
            onChange={event => setCustomWords(event.target.value)}
            placeholder="ferry, driving, onto"
          />
        </label>
        <Button type="submit" variant="outline" disabled={!customWords.trim()}>Add</Button>
      </form>

      <div className="mb-4 grid grid-cols-[1fr_auto] gap-2">
        <label className="min-w-0 text-sm font-medium">
          Art style
          <select
            value={style}
            onChange={event => setStyle(event.target.value as ImageGenerationRequest['style'])}
            className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            {Object.entries(IMAGE_STYLES).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium">
          Sheets
          <select
            value={sheets}
            onChange={event => setSheets(Number(event.target.value))}
            className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
          >
            {Array.from({ length: MAX_IMAGE_SHEETS }, (_, index) => index + 1).map(count => (
              <option key={count} value={count}>{count}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="mb-4 rounded-lg bg-slate-50 p-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="standalone-image-mode" className="text-sm font-medium">Standalone images only</label>
          <Switch id="standalone-image-mode" checked={standalone} onCheckedChange={setStandalone} />
        </div>
        <p className="mt-1 text-xs text-slate-600">
          {standalone
            ? 'One target word per panel, illustrated with visible details for four to six tags on a transparent or white background.'
            : 'Related words become short ESL scenes. Other words can become standalone pictures.'}
        </p>
      </div>

      <div className="mb-3 space-y-2">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={isGenerating || (!words.length && !customWords.trim()) || freeOverflow}
          onClick={generateFreePrompts}
        >
          Free standalone prompts
        </Button>
        <p className="text-xs text-slate-600">
          Builds a fixed one-word-per-panel sheet on this page. No credit charge and no AI request. Copy a prompt, create the sheet in your own image tool, then import and tag it here.
        </p>
      </div>

      <Button
        type="button"
        className="w-full"
        disabled={isGenerating || (!words.length && !customWords.trim()) || needsMoreSheets}
        onClick={() => void generatePrompts()}
      >
        {isGenerating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
        {isGenerating ? 'Planning panels…' : `Generate AI prompts · ${VOCABULARY_PROMPT_CREDIT_COST} credit`}
      </Button>
      <p className="mt-2 text-xs text-slate-600">
        AI planning costs {VOCABULARY_PROMPT_CREDIT_COST} credit for each successful request. Personal keys are not charged.
      </p>

      {freeOverflow && (
        <p className="mt-2 text-sm text-red-700">
          {standalone
            ? 'Add more sheets or remove words to give every word its own panel.'
            : 'Add more sheets or remove words to give every word its own free panel. AI scene prompts can still use the longer list.'}
        </p>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}

      {batch.sheets.length > 0 && (
        <section className="mt-5 space-y-3 border-t pt-4" aria-label="Generated image prompts">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-[#114257]">Generated prompts</h3>
            {batch.sheets.length > 1 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void copyPrompt(
                  [`Generate ${batch.sheets.length} separate images, one file per sheet.`,
                    ...displaySheets.map((sheet, index) => `Sheet ${index + 1}\n${sheet.prompt}`)].join('\n\n'),
                  'All sheet prompts copied.'
                )}
              >
                <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy all
              </Button>
            )}
          </div>
          {displaySheets.map((sheet, index) => (
            <details key={index} open={index === 0} className="rounded-lg border border-slate-200 p-2">
              <summary className="cursor-pointer text-sm font-medium">
                Sheet {index + 1}
                {batch.saved.includes(index) && <span className="ml-2 text-xs text-emerald-700">Saved</span>}
              </summary>
              <ol className="my-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
                {sheet.panels.map(({ caption, tags }, index) => (
                  <li key={index}>
                    {caption} {tags.length > 1 && <span className="block text-xs text-slate-500">{tags.join(', ')}</span>}
                  </li>
                ))}
              </ol>
              <Textarea readOnly value={sheet.prompt} aria-label={`Prompt for sheet ${index + 1}`} rows={4} />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void copyPrompt(sheet.prompt, `Sheet ${index + 1} prompt copied.`)}
                >
                  <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy prompt
                </Button>
                <GeneratedSheetImport
                  sheetNumber={index + 1}
                  panels={sheet.panels}
                  disabled={isGenerating}
                  onSaved={() => {
                    updateBatch({ ...batch, saved: [...new Set([...batch.saved, index])] });
                    onImagesSaved();
                  }}
                />
              </div>
            </details>
          ))}
        </section>
      )}
    </aside>
  );
}
