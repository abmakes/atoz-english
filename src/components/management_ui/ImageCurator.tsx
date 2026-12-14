'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Check, Loader2, Save, Sparkles, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { useCustomToast } from '@/components/ui/CustomToast';
import ImageGenerationPanel from '@/components/management_ui/ImageGenerationPanel';
import ImageSelectModal from '@/components/management_ui/ImageSelectModal';
import wordsByCefr from '@/json/words_by_cefr.json';
import {
  normalizeImageKeyword, type ImageInventoryPage, type ImageInventorySummary,
} from '@/lib/images/inventory';
import { MAX_GENERATION_WORD_LENGTH, MAX_GENERATION_WORDS } from '@/lib/images/generation';
import { confirmedCuratorWord } from '@/lib/images/worksheet-images';

type CefrLevel = keyof typeof wordsByCefr;

const LEVELS: { id: CefrLevel; label: string }[] = [
  { id: 'pre_a1', label: 'Pre-A1' },
  { id: 'a1', label: 'A1' },
  { id: 'a2', label: 'A2' },
];

const BASKET_LIMIT = 10;

type ImageMetadata = {
  pixabayId: number;
  pixabayUser: string;
  tags: string[];
  searchTerm: string;
  width: number;
  height: number;
};

type BasketItem = {
  id: string;
  word: string;
  imageUrl: string;
  metadata: ImageMetadata;
};

type FilterMode = 'all' | 'missing' | 'has';

async function tagStoredImage(
  imageId: string,
  word: string,
  extraTags: string[]
) {
  const response = await fetch(`/api/images/${imageId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tags: [...extraTags, word] }),
  });
  if (!response.ok) throw new Error('Failed to tag stored image');
}

function ImageInventoryDialog({
  word, total, onClose,
}: {
  word?: string;
  total: number;
  onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<ImageInventoryPage | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ view: 'images', page: String(page) });
    if (word) params.set('word', word);

    async function loadPage() {
      setResult(null);
      setLoadFailed(false);
      try {
        const response = await fetch(`/api/images/inventory?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Failed to load saved image details');
        const data: ImageInventoryPage = await response.json();
        if (!controller.signal.aborted) setResult(data);
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true);
      }
    }

    void loadPage();
    return () => controller.abort();
  }, [word, page, attempt]);

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-2xl">
        <DialogHeader>
          <DialogTitle>{word ? `Saved images for “${word}”` : 'Image library'}</DialogTitle>
          <DialogDescription>{total} {total === 1 ? 'image' : 'images'}</DialogDescription>
        </DialogHeader>
        {loadFailed ? (
          <div role="alert" className="flex items-center justify-between gap-2 text-sm">
            <p>Could not load saved image details.</p>
            <Button type="button" size="sm" onClick={() => setAttempt(attempt + 1)}>Retry</Button>
          </div>
        ) : !result ? (
          <p role="status" className="text-sm text-slate-600">Loading saved image details…</p>
        ) : result.images.length === 0 ? (
          <p className="text-sm text-slate-600">No saved images on this page.</p>
        ) : (
          <ul className="max-h-[60vh] divide-y overflow-y-auto text-sm">
            {result.images.map(image => (
              <li key={image.id} className="space-y-1 py-3 pr-2">
                <a
                  className="break-all font-medium text-[#114257] underline"
                  href={image.blobUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {image.filename}
                </a>
                {image.searchTerm && <p className="break-words text-slate-600">Search term · {image.searchTerm}</p>}
                {image.tags.length > 0 && <p className="break-words text-slate-600">Tags · {image.tags.join(', ')}</p>}
              </li>
            ))}
          </ul>
        )}
        {(page > 1 || result?.hasNextPage) && (
          <div className="flex items-center justify-between gap-2 text-sm">
            <Button type="button" size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <span>Page {page}</span>
            <Button type="button" size="sm" variant="outline" disabled={!result?.hasNextPage} onClick={() => setPage(page + 1)}>
              Next
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default function ImageCurator({ initialWord = '' }: { initialWord?: string }) {
  const { addToast } = useCustomToast();
  const prefilledWord = confirmedCuratorWord(initialWord);
  const appliedWord = useRef(prefilledWord);
  const [level, setLevel] = useState<CefrLevel>('pre_a1');
  const [filter, setFilter] = useState<FilterMode>('missing');
  const [inventory, setInventory] = useState<ImageInventorySummary | null>(null);
  const [inventoryStatus, setInventoryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const inventoryRequestId = useRef(0);
  const [inventoryView, setInventoryView] = useState<{ word?: string } | null>(null);
  const [activeWord, setActiveWord] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [basket, setBasket] = useState<BasketItem[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [generationMode, setGenerationMode] = useState(Boolean(prefilledWord));
  const [generationFilter, setGenerationFilter] = useState<FilterMode>('all');
  const [generationQuery, setGenerationQuery] = useState('');
  const [generationWords, setGenerationWords] = useState<string[]>(() => (prefilledWord ? [prefilledWord] : []));

  const words = useMemo(() => wordsByCefr[level] ?? [], [level]);
  const counts = useMemo(() => new Map(Object.entries(inventory?.counts ?? {})), [inventory]);
  const generationKeywords = useMemo(
    () => new Set(generationWords.map(normalizeImageKeyword)), [generationWords]
  );
  const inventoryReady = inventoryStatus === 'ready';
  const activeFilter = generationMode ? (inventoryReady ? generationFilter : 'all') : filter;

  const refreshInventory = useCallback(async (signal?: AbortSignal) => {
    const requestId = ++inventoryRequestId.current;
    setInventoryStatus('loading');
    try {
      const response = await fetch('/api/images/inventory', { cache: 'no-store', signal });
      if (!response.ok) throw new Error('Failed to load stored images');
      const result: ImageInventorySummary = await response.json();
      if (signal?.aborted || requestId !== inventoryRequestId.current) return;
      setInventory(result);
      setInventoryStatus('ready');
    } catch {
      if (!signal?.aborted && requestId === inventoryRequestId.current) setInventoryStatus('error');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshInventory(controller.signal);
    return () => controller.abort();
  }, [refreshInventory]);

  useEffect(() => {
    if (!prefilledWord || appliedWord.current === prefilledWord) return;
    appliedWord.current = prefilledWord;
    setGenerationMode(true);
    setGenerationWords(current => {
      const keyword = normalizeImageKeyword(prefilledWord);
      if (current.some(word => normalizeImageKeyword(word) === keyword)) return current;
      if (current.length >= MAX_GENERATION_WORDS) return current;
      return [...current, prefilledWord];
    });
  }, [prefilledWord]);

  const filteredWords = useMemo(() => {
    const query = generationMode ? normalizeImageKeyword(generationQuery) : '';
    return words.filter((word) => {
      const keyword = normalizeImageKeyword(word);
      if (query && !keyword.includes(query)) return false;
      const hasImages = counts.has(keyword);
      if (activeFilter === 'missing') return !hasImages;
      if (activeFilter === 'has') return hasImages;
      return true;
    });
  }, [words, counts, activeFilter, generationMode, generationQuery]);

  const coveredCount = useMemo(
    () => words.filter(word => counts.has(normalizeImageKeyword(word))).length,
    [words, counts]
  );

  const addGenerationWords = (wordsToAdd: string[]) => {
    const selected = new Map(generationWords.map(word => [normalizeImageKeyword(word), word]));
    for (const rawWord of wordsToAdd) {
      const word = rawWord.trim().replace(/\s+/g, ' ');
      const keyword = normalizeImageKeyword(word);
      if (!word || selected.has(keyword)) continue;
      if (word.length > MAX_GENERATION_WORD_LENGTH) {
        addToast(`Keep each word or phrase to ${MAX_GENERATION_WORD_LENGTH} characters.`, { variant: 'error' });
        return false;
      }
      selected.set(keyword, word);
    }
    if (selected.size > MAX_GENERATION_WORDS) {
      addToast(`Choose up to ${MAX_GENERATION_WORDS} words per batch.`, { variant: 'error' });
      return false;
    }
    setGenerationWords([...selected.values()]);
    return true;
  };

  const removeGenerationWord = (word: string) => {
    const keyword = normalizeImageKeyword(word);
    setGenerationWords(selected => selected.filter(item => normalizeImageKeyword(item) !== keyword));
  };

  const openPickerForWord = (word: string) => {
    if (basket.length >= BASKET_LIMIT) {
      addToast(`Basket is full (${BASKET_LIMIT}). Save or remove items first.`, {
        variant: 'error',
      });
      return;
    }
    setActiveWord(word);
    setIsModalOpen(true);
  };

  const handleImageSelect = (
    imageUrl: string,
    metadata?: ImageMetadata,
    localFile?: File | null
  ) => {
    if (localFile) {
      addToast('Uploads are not used in the curator — pick a Pixabay photo.', {
        variant: 'error',
      });
      return;
    }

    if (!activeWord) return;

    if (!metadata?.pixabayId) {
      addToast(
        'Pick a Pixabay image to add to the basket. Collection images are already saved.',
        { variant: 'info' }
      );
      setIsModalOpen(false);
      setActiveWord(null);
      return;
    }

    if (basket.length >= BASKET_LIMIT) {
      addToast(`Basket is full (${BASKET_LIMIT}).`, { variant: 'error' });
      return;
    }

    const item: BasketItem = {
      id: `${activeWord}-${metadata.pixabayId}-${Date.now()}`,
      word: activeWord,
      imageUrl,
      metadata,
    };
    setBasket((prev) => [...prev, item]);
    addToast(
      `Added “${activeWord}” to basket (${basket.length + 1}/${BASKET_LIMIT}).`,
      { variant: 'success' }
    );
    setIsModalOpen(false);
    setActiveWord(null);
  };

  const removeBasketItem = (id: string) => {
    setBasket((prev) => prev.filter((item) => item.id !== id));
  };

  const saveBasket = async () => {
    if (basket.length === 0 || isSaving) return;
    setIsSaving(true);

    const savedIds = new Set<string>();

    addToast(`Saving ${basket.length} image(s)...`, {
      variant: 'info',
      position: 'top-center',
    });

    for (const item of basket) {
      try {
        const checkResponse = await fetch('/api/images/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ originalUrl: item.imageUrl }),
        });

        if (checkResponse.ok) {
          const checkResult = await checkResponse.json();
          if (checkResult.exists && checkResult.image?.id) {
            await tagStoredImage(
              checkResult.image.id,
              item.word,
              item.metadata.tags
            );
            savedIds.add(item.id);
            continue;
          }
        }

        const tags = Array.from(
          new Set([...item.metadata.tags, item.word].filter(Boolean))
        );

        const response = await fetch('/api/images/download', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageUrl: item.imageUrl,
            pixabayId: item.metadata.pixabayId,
            pixabayUser: item.metadata.pixabayUser || 'unknown',
            searchTerm: item.word,
            tags,
            width: item.metadata.width || 640,
            height: item.metadata.height || 360,
            mimeType: 'image/jpeg',
          }),
        });

        if (!response.ok) continue;

        const result = await response.json();
        if (result.success && result.image?.id) {
          await tagStoredImage(result.image.id, item.word, item.metadata.tags);
          savedIds.add(item.id);
        }
      } catch (error) {
        console.error('Failed to save curated image:', error);
      }
    }

    const saved = savedIds.size;
    const failed = basket.length - saved;
    if (saved > 0) {
      addToast(
        `Saved ${saved} image(s)${failed ? `, ${failed} failed` : ''}.`,
        { variant: failed ? 'info' : 'success' }
      );
      setBasket(prev => prev.filter(item => !savedIds.has(item.id)));
    } else {
      addToast('No images were saved. Try again.', { variant: 'error' });
    }
    await refreshInventory();
    setIsSaving(false);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 grandstander">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <h1 className="text-3xl font-semibold text-[#114257]">Image curator</h1>
          <p className="text-sm text-slate-600 inclusive-sans max-w-2xl">
            {generationMode
              ? 'Select words across levels. Free standalone prompts stay on this page. AI prompts show their credit cost before you generate them.'
              : 'Choose a word to find Pixabay images, or select its count to see saved matches.'}
          </p>
        </div>
        <Button
          type="button"
          aria-pressed={generationMode}
          variant={generationMode ? 'secondary' : 'default'}
          onClick={() => setGenerationMode(active => !active)}
        >
          <Sparkles className="mr-2 h-4 w-4" /> Select for generation
        </Button>
      </header>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {LEVELS.map((l) => (
          <Button
            key={l.id}
            type="button"
            variant={level === l.id ? 'default' : 'outline'}
            onClick={() => setLevel(l.id)}
            className="rounded-full"
          >
            {l.label}
          </Button>
        ))}
        <span aria-live="polite" className="ml-auto text-sm text-slate-500 inclusive-sans">
          {inventoryStatus === 'ready' && `${coveredCount}/${words.length} words have images`}
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="text-xs text-slate-500"
          disabled={inventoryStatus !== 'ready'}
          onClick={() => setInventoryView({})}
        >
          Library ({inventoryStatus === 'ready' ? inventory?.totalImages : '—'})
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={inventoryStatus === 'loading' || isSaving}
          onClick={() => void refreshInventory()}
        >
          {inventoryStatus === 'error' ? 'Retry inventory' : 'Refresh counts'}
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 mb-6">
        {(
          [
            ['missing', 'Missing images'],
            ['has', 'Has images'],
            ['all', 'All'],
          ] as const
        ).map(([id, label]) => (
          <Button
            key={id}
            type="button"
            size="sm"
            variant={activeFilter === id ? 'secondary' : 'ghost'}
            disabled={generationMode && !inventoryReady && id !== 'all'}
            onClick={() => generationMode ? setGenerationFilter(id) : setFilter(id)}
            className="rounded-full"
          >
            {label}
          </Button>
        ))}
        {generationMode && (
          <Input
            aria-label="Search words in this level"
            placeholder="Search words in this level"
            value={generationQuery}
            onChange={event => setGenerationQuery(event.target.value)}
            className="w-full sm:ml-auto sm:w-56"
          />
        )}
      </div>

      <div className={`grid grid-cols-1 gap-6 ${generationMode ? 'lg:grid-cols-[minmax(0,1fr)_360px]' : 'lg:grid-cols-[1fr_280px]'}`}>
        <section className={`min-h-[40vh] ${generationMode ? 'order-last lg:order-first' : ''}`}>
          {!generationMode && inventoryStatus === 'loading' ? (
            <div role="status" className="py-16 text-center text-slate-500">
              <Loader2 className="h-8 w-8 animate-spin mx-auto mb-2" />
              Loading image inventory…
            </div>
          ) : !generationMode && inventoryStatus === 'error' ? (
            <p role="alert" className="py-12 text-center text-slate-600">
              Could not load the image inventory. Select Retry inventory to try again.
            </p>
          ) : filteredWords.length === 0 ? (
            <p className="py-12 text-center text-slate-500 inclusive-sans">
              No words match this filter.
            </p>
          ) : (
            <ul className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {filteredWords.map((word) => {
                const keyword = normalizeImageKeyword(word);
                const count = counts.get(keyword) ?? 0;
                const selected = generationMode && generationKeywords.has(keyword);
                return (
                  <li
                    key={word}
                    className={`flex items-center rounded-lg border pr-2 hover:border-[#49c8ff] ${selected ? 'border-sky-400 bg-sky-50' : 'border-slate-200 bg-white'}`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (!generationMode) openPickerForWord(word);
                        else if (selected) removeGenerationWord(word);
                        else addGenerationWords([word]);
                      }}
                      aria-pressed={generationMode ? selected : undefined}
                      disabled={!generationMode && isSaving}
                      title={word}
                      className="flex min-w-0 flex-1 items-center gap-1.5 px-3 py-2 text-left text-sm font-medium text-[#114257] hover:underline"
                    >
                      {selected && <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />}
                      <span className="truncate">{word}</span>
                    </button>
                    {inventoryReady && (count > 0 ? (
                      <button
                        type="button"
                        aria-label={`View ${count} saved ${count === 1 ? 'image' : 'images'} for ${word}`}
                        onClick={() => setInventoryView({ word })}
                        className="shrink-0 rounded bg-emerald-50 px-1.5 py-0.5 text-xs tabular-nums text-emerald-700 hover:bg-emerald-100"
                      >
                        {count}
                      </button>
                    ) : (
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs tabular-nums text-slate-500">
                        0
                      </span>
                    ))}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <ImageGenerationPanel
          active={generationMode}
          words={generationWords}
          addWords={addGenerationWords}
          removeWord={removeGenerationWord}
          clearWords={() => setGenerationWords([])}
          onImagesSaved={() => void refreshInventory()}
        />

        <aside hidden={generationMode} className="rounded-xl border border-slate-200 bg-white p-4 h-fit sticky top-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-lg font-semibold text-[#114257]">
              Basket ({basket.length}/{BASKET_LIMIT})
            </h2>
            {basket.length > 0 ? (
              <button
                type="button"
                onClick={() => setBasket([])}
                className="text-xs text-slate-500 hover:text-slate-800"
                disabled={isSaving}
              >
                Clear
              </button>
            ) : null}
          </div>

          {basket.length === 0 ? (
            <p className="text-sm text-slate-500 inclusive-sans mb-4">
              Select words and pick Pixabay photos. Save when ready.
            </p>
          ) : (
            <ul className="space-y-2 mb-4 max-h-[50vh] overflow-y-auto">
              {basket.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center gap-2 rounded-lg border border-slate-100 p-2"
                >
                  <div className="relative h-12 w-12 shrink-0 rounded overflow-hidden bg-slate-100">
                    <Image
                      src={item.imageUrl}
                      alt={item.word}
                      fill
                      className="object-cover"
                      sizes="48px"
                      unoptimized
                    />
                  </div>
                  <span className="flex-1 text-sm text-[#114257] truncate">
                    {item.word}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${item.word}`}
                    onClick={() => removeBasketItem(item.id)}
                    disabled={isSaving}
                    className="p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <Button
            type="button"
            className="w-full rounded-full"
            disabled={basket.length === 0 || isSaving}
            onClick={() => void saveBasket()}
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Saving…
              </>
            ) : (
              <>
                <Save className="h-4 w-4 mr-2" />
                Save {basket.length || ''} to library
              </>
            )}
          </Button>
        </aside>
      </div>

      {inventoryView && (
        <ImageInventoryDialog
          word={inventoryView.word}
          total={inventoryView.word
            ? counts.get(normalizeImageKeyword(inventoryView.word)) ?? 0
            : inventory?.totalImages ?? 0}
          onClose={() => setInventoryView(null)}
        />
      )}

      <ImageSelectModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setActiveWord(null);
        }}
        onImageSelect={handleImageSelect}
        initialQuery={activeWord ?? undefined}
        enableGiphy={false}
        showQuizSaveHint={false}
      />
    </div>
  );
}
