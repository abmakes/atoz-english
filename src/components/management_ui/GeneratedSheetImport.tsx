'use client';

import { useEffect, useState, type ClipboardEvent } from 'react';
import Image from 'next/image';
import { ClipboardPaste, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useCustomToast } from '@/components/ui/CustomToast';
import { cropSheetAsWebp } from '@/lib/images/crop-sheet';
import type { ImagePromptSheet } from '@/lib/images/generation';
import { readClipboardImage } from '@/lib/images/pasted-question-image';
import { PANELS_PER_SHEET, SHEET_PANEL_SIZE } from '@/lib/images/sheet-layout';

type Props = {
  sheetNumber: number;
  panels: ImagePromptSheet['panels'];
  disabled: boolean;
  onSaved: () => void;
};

export default function GeneratedSheetImport({ sheetNumber, panels, disabled, onSaved }: Props) {
  const { addToast } = useCustomToast();
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [status, setStatus] = useState<'idle' | 'paste' | 'prepare' | 'save'>('idle');
  const [error, setError] = useState('');
  const busy = status === 'prepare' || status === 'save';

  useEffect(() => {
    const urls = files.map(file => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, [files]);

  function changeOpen(next: boolean) {
    if (!next && busy) return;
    setOpen(next);
    setError('');
    setStatus('idle');
    if (!next) setFiles([]);
  }

  async function prepare(file: File) {
    setError('');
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
    if (files.length !== PANELS_PER_SHEET || busy) return;
    setError('');
    setStatus('save');
    try {
      const body = new FormData();
      body.append('panels', JSON.stringify(panels));
      files.forEach(file => body.append('image', file));
      const response = await fetch('/api/images/import-sheet', { method: 'POST', body });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.savedCount !== PANELS_PER_SHEET) {
        throw new Error(result?.error || 'Could not save the six images. Try again.');
      }
      setFiles([]);
      setOpen(false);
      onSaved();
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
        <Button type="button" size="sm" variant="outline" disabled={disabled}>
          <ClipboardPaste aria-hidden="true" className="mr-1.5 h-4 w-4" />
          Paste generated sheet
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-y-auto" onPaste={handlePaste}>
        <DialogHeader>
          <DialogTitle>Import sheet {sheetNumber}</DialogTitle>
          <DialogDescription>
            Paste the generated image for this prompt. Check that the six crops match their tags before saving.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-3">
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
        </div>
        {status === 'paste' && <p role="status" className="text-sm text-slate-600">Press Ctrl+V or Cmd+V to paste, or choose the image file.</p>}
        {status === 'prepare' && <p role="status" className="text-sm text-slate-600">Preparing the image previews…</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {previews.length === PANELS_PER_SHEET && (
          <ol className="grid list-none grid-cols-3 gap-3" aria-label="Six cropped images in sheet order">
            {panels.map((panel, index) => (
              <li key={index} className="min-w-0 space-y-1 rounded-lg border border-slate-200 p-1.5 sm:p-2">
                <Image
                  src={previews[index]}
                  alt={panel.caption}
                  width={SHEET_PANEL_SIZE}
                  height={SHEET_PANEL_SIZE}
                  unoptimized
                  className="aspect-square w-full rounded bg-slate-50"
                />
                <p className="break-words text-xs font-medium sm:text-sm">{index + 1}. {panel.caption}</p>
                <p className="break-words text-xs text-slate-600">{panel.tags.join(', ')}</p>
              </li>
            ))}
          </ol>
        )}
        <Button type="button" className="justify-self-end" disabled={files.length !== PANELS_PER_SHEET || busy} onClick={() => void save()}>
          {status === 'save' && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}
          {status === 'save' ? 'Saving six images…' : 'Save 6 WebP images'}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
