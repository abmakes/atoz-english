'use client';

import { useEffect, useRef, useState, type ClipboardEvent } from 'react';
import Image from 'next/image';
import { ClipboardPaste, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useCustomToast } from '@/components/ui/CustomToast';
import { cropSheetAsWebp } from '@/lib/images/crop-sheet';
import { imageSheetPanelsSchema, worksheetPictureSheet, type ImagePromptSheet } from '@/lib/images/generation';
import { normalizeImageKeyword } from '@/lib/images/inventory';
import type { LibraryImage } from '@/lib/images/library-search';
import { readClipboardImage } from '@/lib/images/pasted-question-image';
import { PANELS_PER_SHEET, SHEET_PANEL_SIZE } from '@/lib/images/sheet-layout';

type Props = {
  sheetNumber: number;
  panels: ImagePromptSheet['panels'];
  disabled: boolean;
  generateWords?: string[];
  onSaved: (images: LibraryImage[]) => void;
};

export default function GeneratedSheetImport({ sheetNumber, panels, disabled, onSaved, generateWords }: Props) {
  const { addToast } = useCustomToast();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [labels, setLabels] = useState<{ caption: string; tags: string }[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [status, setStatus] = useState<'idle' | 'generate' | 'paste' | 'prepare' | 'save'>('idle');
  const generation = useRef<AbortController | null>(null);
  useEffect(() => () => generation.current?.abort(), []);
  const [error, setError] = useState('');
  const busy = status === 'prepare' || status === 'save' || status === 'generate';

  useEffect(() => {
    const urls = files.map(file => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, [files]);

  function changeOpen(next: boolean) {
    if (!next && (status === 'prepare' || status === 'save')) return;
    setOpen(next);
    setError('');
    setStatus('idle');
    if (!next) {
      generation.current?.abort();
      setFiles([]);
    } else if (generateWords) {
      void generate(generateWords);
    }
  }

  async function generate(words: string[]) {
    const controller = new AbortController();
    generation.current = controller;
    setStatus('generate');
    try {
      const response = await fetch('/api/images/generate-sheet', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ words }), signal: controller.signal,
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error || 'Could not generate these pictures. Try again later.');
      }
      const blob = await response.blob();
      if (!controller.signal.aborted) await prepare(new File([blob], 'sheet', { type: blob.type }));
    } catch (problem) {
      if (controller.signal.aborted) return;
      setError(problem instanceof Error ? problem.message : 'Could not generate these pictures.');
      setStatus('idle');
    }
  }

  async function prepare(file: File) {
    setError('');
    setConfirmed(false);
    setLabels(panels.map(panel => ({ caption: panel.caption, tags: panel.tags.join(', ') })));
    setFiles([]);
    setStatus('prepare');
    try {
      setFiles(await cropSheetAsWebp(file));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not split this image into six panels.');
    } finally {
      setStatus('idle');
    }
  }

  async function pasteFromClipboard() {
    setError('');
    setStatus('prepare');
    const file = await readClipboardImage();
    if (file) {
      await prepare(file);
    } else {
      setStatus('paste');
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    const file = Array.from(event.clipboardData.items)
      .find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile()
      ?? Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'));
    if (!file) return;
    event.preventDefault();
    if (!busy) void prepare(file);
  }

  async function save() {
    if (files.length !== PANELS_PER_SHEET || busy || !confirmed) return;
    const checked = imageSheetPanelsSchema.safeParse(labels.map(label => ({
      caption: label.caption,
      tags: [...new Set(label.tags.split(',').map(normalizeImageKeyword).filter(Boolean))],
    })));
    if (!checked.success) {
      setError('Give each picture a caption and at least one tag. Keep each tag under 81 characters.');
      return;
    }
    setError('');
    setStatus('save');
    try {
      const body = new FormData();
      body.append('panels', JSON.stringify(checked.data));
      files.forEach(file => body.append('image', file));
      const response = await fetch('/api/images/import-sheet', { method: 'POST', body });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.savedCount !== PANELS_PER_SHEET) {
        throw new Error(result?.error || 'Could not save the six images. Try again.');
      }
      setFiles([]);
      setOpen(false);
      onSaved(result.images);
      addToast('Six tagged images saved to the library.', { variant: 'success' });
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save the six images. Try again.');
    } finally {
      setStatus('idle');
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        {generateWords ? (
          <Button type="button" disabled={disabled} className="gap-2 rounded-full bg-violet-700 px-4 text-sm font-semibold text-white hover:bg-violet-800">
            <Sparkles aria-hidden="true" size={16} /> Generate 6 pictures · 0 credits
          </Button>
        ) : <Button type="button" size="sm" variant="outline" disabled={disabled}>
          <ClipboardPaste aria-hidden="true" className="mr-1.5 h-4 w-4" />
          Paste generated sheet
        </Button>}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto" onPaste={handlePaste}>
        <DialogHeader>
          <DialogTitle>{generateWords ? 'Check your pictures' : `Import sheet ${sheetNumber}`}</DialogTitle>
          <DialogDescription>
            {generateWords ? 'Check each picture and change any incorrect label. Saving adds the pictures to the public library and one question per new word to your worksheet, up to six.' :
              'Paste or upload the 3 × 2 image sheet. Check each crop and edit its caption and comma-separated tags. Saved pictures are public and shared across worksheets and quizzes.'}
          </DialogDescription>
        </DialogHeader>
        {status === 'generate' && <p role="status" className="flex items-center gap-2 py-8 text-sm"><Loader2 className="h-5 w-5 animate-spin" />Drawing six pictures for {generateWords?.join(', ')}…</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {generateWords && error && !files.length && (
          <details className="rounded-lg border p-3 text-sm">
            <summary className="cursor-pointer font-semibold">Use the same prompt in your own image tool</summary>
            <p className="my-2">Copy the prompt, create one sheet, then paste or upload it here.</p>
            <textarea readOnly aria-label="Six-picture prompt" rows={4} className="w-full rounded border p-2"
              onFocus={event => event.target.select()} value={worksheetPictureSheet(generateWords).prompt} />
          </details>
        )}
        {(!generateWords || (error && !files.length)) && <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void pasteFromClipboard()}>
            <ClipboardPaste aria-hidden="true" className="mr-1.5 h-4 w-4" /> Paste image
          </Button>
          <label className="text-sm text-slate-700">
            <span className="sr-only">Choose an image file</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              className="max-w-full text-sm"
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void prepare(file);
              }}
            />
          </label>
        </div>}
        {status === 'paste' && <p role="status" className="text-sm text-slate-600">Press Ctrl+V or Cmd+V to paste, or choose the image file.</p>}
        {status === 'prepare' && <p role="status" className="text-sm text-slate-600">Preparing the image previews…</p>}
        {previews.length === PANELS_PER_SHEET && (
          <ol className="grid list-none grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Six cropped images in sheet order">
            {labels.map((panel, index) => (
              <li key={index} className="min-w-0 space-y-1 rounded-lg border border-slate-200 p-1.5 sm:p-2">
                <Image
                  src={previews[index]}
                  alt={panel.caption}
                  width={SHEET_PANEL_SIZE}
                  height={SHEET_PANEL_SIZE}
                  unoptimized
                  className="aspect-square w-full rounded bg-slate-50"
                />
                {generateWords ? (
                  <select aria-label={`Word for picture ${index + 1}`} disabled={busy} value={panel.caption}
                    className="w-full rounded border bg-white p-2 text-sm font-semibold"
                    onChange={event => {
                      setConfirmed(false);
                      const word = event.target.value;
                      setLabels(labels.map((label, i) => i === index ? { caption: word, tags: word } : label));
                    }}>
                    {generateWords.map(word => <option key={word}>{word}</option>)}
                  </select>
                ) : <>
                <label className="block text-xs font-medium">{index + 1}. Caption
                  <input value={panel.caption} disabled={busy} maxLength={160} className="mt-1 w-full rounded border p-1.5"
                    onChange={event => {
                      setConfirmed(false);
                      setLabels(labels.map((label, i) => i === index ? { ...label, caption: event.target.value } : label));
                    }} />
                </label>
                <label className="block text-xs font-medium">Tags
                  <textarea value={panel.tags} disabled={busy} rows={2} className="mt-1 w-full rounded border p-1.5"
                    onChange={event => {
                      setConfirmed(false);
                      setLabels(labels.map((label, i) => i === index ? { ...label, tags: event.target.value } : label));
                    }} />
                </label>
                </>}
              </li>
            ))}
          </ol>
        )}
        {previews.length === PANELS_PER_SHEET && (
          <label className="flex items-start gap-2 text-sm">
            <input className="mt-1" type="checkbox" disabled={busy} checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            I checked the six pictures and tags. They contain no private classroom information and I can share them publicly.
          </label>
        )}
        {(!generateWords || files.length === PANELS_PER_SHEET) && <Button type="button" className="justify-self-end" disabled={!confirmed || files.length !== PANELS_PER_SHEET || busy} onClick={() => void save()}>
          {status === 'save' && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}
          {status === 'save' ? 'Saving six images…' : generateWords ? 'Save & add questions' : 'Save 6 WebP images'}
        </Button>}
      </DialogContent>
    </Dialog>
  );
}
