'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import Image from 'next/image';
import { ImagePlus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  librarySearchPath,
  readLibrarySearchPage,
  type LibraryImage,
} from '@/lib/images/library-search';
import {
  curatorLinkForConfirmedWord,
  isGenericVocabularyWord,
  suggestedGenericWord,
} from '@/lib/images/worksheet-images';

type Props = {
  query: string;
  imageUrl?: string | null;
  onSelect: (url: string | null) => void;
  disabled?: boolean;
};

function imageLabel(image: LibraryImage) {
  const tag = image.tags.find(isGenericVocabularyWord) ?? image.searchTerm ?? '';
  return isGenericVocabularyWord(tag) ? tag : 'library image';
}

export default function WorksheetImagePicker({ query, imageUrl, onSelect, disabled = false }: Props) {
  const fieldId = useId();
  const hintId = useId();
  const [page, setPage] = useState(1);
  const [images, setImages] = useState<LibraryImage[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [genericWord, setGenericWord] = useState('');
  const requestId = useRef(0);
  const [expanded, setExpanded] = useState(false);
  const [term, setTerm] = useState(() => suggestedGenericWord(query));
  const curatorHref = curatorLinkForConfirmedWord(genericWord);
  const canSearch = Boolean(librarySearchPath(term));

  useEffect(() => {
    setTerm(suggestedGenericWord(query));
    setExpanded(false);
  }, [query, imageUrl]);

  useEffect(() => {
    requestId.current += 1;
    setPage(1);
    setImages([]);
    setHasNext(false);
    setStatus('idle');
    setGenericWord('');
    return () => {
      requestId.current += 1;
    };
  }, [term]);

  async function search(nextPage: number) {
    const path = librarySearchPath(term, nextPage);
    if (!path || disabled) return;
    const id = ++requestId.current;
    setStatus('loading');
    try {
      const response = await fetch(path);
      const payload: unknown = await response.json().catch(() => null);
      const result = response.ok ? readLibrarySearchPage(payload) : null;
      if (!result) throw new Error('Could not search the image library.');
      if (id !== requestId.current) return;
      setImages(current => nextPage > 1 ? [...current, ...result.images] : result.images);
      setHasNext(result.hasNext);
      setPage(nextPage);
      setStatus('ready');
      if (nextPage === 1) setGenericWord(isGenericVocabularyWord(term) ? term : '');
    } catch {
      if (id === requestId.current) setStatus('error');
    }
  }

  function openCurator(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!curatorHref || disabled) return;
    window.open(curatorHref, '_blank', 'noopener,noreferrer');
  }

  return (
    <div role="group" aria-label="Worksheet image" className="space-y-2">
      <div className="flex items-center gap-2">
        {imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-md border border-slate-200 bg-white object-contain" />
        ) : null}
        <div className="flex flex-wrap gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled}
            aria-expanded={expanded}
            aria-label={expanded ? 'Close pictures' : imageUrl ? 'Replace image' : 'Add image'}
            onClick={() => setExpanded(!expanded)}
          >
            <ImagePlus size={15} aria-hidden />
            {expanded ? 'Close' : imageUrl ? 'Replace' : 'Add image'}
          </Button>
          {imageUrl ? (
            <Button type="button" size="sm" variant="ghost" disabled={disabled} aria-label="Remove image" onClick={() => onSelect(null)}>
              <Trash2 size={15} aria-hidden />
            </Button>
          ) : null}
        </div>
      </div>

      {expanded && <>
      <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void search(1); }}>
        <Input className="h-8 w-44" aria-label="Search picture tags" placeholder="Word or phrase" maxLength={80}
          value={term} onChange={event => setTerm(event.target.value)} disabled={disabled} />
        <Button type="submit" size="sm" variant="outline" disabled={disabled || !canSearch || status === 'loading'}>Search library</Button>
      </form>
      {status === 'loading' && <p role="status" className="text-xs text-slate-600">Searching the image library…</p>}
      {status === 'error' && (
        <p role="alert" className="text-xs text-red-700">Could not search the image library.</p>
      )}

      {images.length > 0 && (
        <div className="space-y-1">
          <ul aria-label="Library images" className="flex flex-wrap gap-1">
            {images.map(image => (
              <li key={image.id}>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Use ${imageLabel(image)}`}
                  className="overflow-hidden rounded border border-slate-200 hover:border-[#49c8ff] disabled:opacity-50"
                  onClick={() => { setExpanded(false); onSelect(image.blobUrl); }}
                >
                  <Image unoptimized width={80} height={80} src={image.blobUrl} alt="" className="h-20 w-20 object-contain" />
                </button>
              </li>
            ))}
          </ul>
          {hasNext && (
            <Button type="button" size="sm" variant="ghost" disabled={disabled || status === 'loading'} onClick={() => void search(page + 1)}>
              More library images
            </Button>
          )}
        </div>
      )}

      {status === 'ready' && (
        <form onSubmit={openCurator} className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-2">
          <p className="text-xs text-slate-700">{images.length ? 'Need a different picture?' : 'No matching images in the library.'}</p>
          <label htmlFor={fieldId} className="block text-xs font-medium text-slate-800">
            Generic vocabulary word
            <Input
              id={fieldId}
              value={genericWord}
              disabled={disabled}
              aria-describedby={hintId}
              placeholder="for example, ferry"
              className="mt-1 h-8 text-sm"
              onChange={event => setGenericWord(event.target.value)}
            />
          </label>
          <p id={hintId} className="text-xs text-slate-600">
            Only send generic vocabulary to the curator. Leave out student names and private details.
          </p>
          <Button type="submit" size="sm" variant="outline" disabled={disabled || !curatorHref}>
            Open image curator
          </Button>
        </form>
      )}
      </>}
    </div>
  );
}
