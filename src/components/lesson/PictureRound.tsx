'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import GeneratedSheetImport from '@/components/management_ui/GeneratedSheetImport'
import { readLibrarySearchPage, type LibraryImage } from '@/lib/images/library-search'
import { worksheetPictureSheet } from '@/lib/images/generation'
import { isGenericVocabularyWord } from '@/lib/images/worksheet-images'
import { firstPicturePerWord, pictureMatches, pictureTerms, type PictureDraft } from '@/lib/lesson/picture-round'

export default function PictureRound({ pictures, onAdd, suggestions = [] }: {
  pictures: PictureDraft[]
  onAdd: (pictures: PictureDraft[]) => void
  suggestions?: string[]
}) {
  const [custom, setText] = useState<string | null>(null)
  const text = custom ?? suggestions.join(', ')
  const [images, setImages] = useState<LibraryImage[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  const words = pictureTerms(text)
  useEffect(() => {
    current.current?.abort()
    setBusy(false)
    setImages(null)
    setFailed(false)
  }, [text])
  const valid = words.length >= 3 && words.length <= 6 && words.every(word => word.length <= 80)
  const matches = images ? pictureMatches(words, images) : []
  const batch = firstPicturePerWord(matches, pictures)
  const sheet = valid && words.every(isGenericVocabularyWord) ? worksheetPictureSheet(words) : null

  function saved(generated: LibraryImage[]) {
    const ids = new Set(generated.map(image => image.id))
    setImages([...generated, ...(images ?? []).filter(image => !ids.has(image.id))])
    setFailed(false)
    const additions = firstPicturePerWord(pictureMatches(words, generated), pictures)
    if (additions.length) onAdd(additions)
  }

  async function search() {
    if (!valid) return
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    setBusy(true)
    setImages(null)
    setFailed(false)
    try {
      const params = new URLSearchParams(words.map(word => ['word', word]))
      const response = await fetch('/api/images/search?' + params, { signal: controller.signal })
      const page = response.ok && readLibrarySearchPage(await response.json())
      if (!page) throw new Error('Library unavailable')
      if (!controller.signal.aborted) setImages(page.images)
    } catch {
      if (!controller.signal.aborted) setFailed(true)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50/50 p-4 text-sm">
      <h2 className="font-bold text-violet-950">Find pictures for your words</h2>
      <p className="mt-1 text-slate-600">Use 3–6 words. Pick a picture and we’ll write the question and choices for you. Library search is free.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input aria-label="Picture vocabulary" className="min-w-0 flex-1 rounded border px-3 py-2" placeholder="apple, banana, orange" maxLength={500} disabled={busy} value={text} onChange={event => setText(event.target.value)} />
        <Button type="button" variant="outline" disabled={!valid || busy || pictures.length >= 6} onClick={() => void search()}>{busy ? 'Finding pictures…' : 'Find pictures'}</Button>
      </div>
      {text && !valid && <p className="mt-1 text-slate-600">Use 3–6 unique terms of up to 80 characters each.</p>}
      <div aria-live="polite">
        {failed && <p role="alert" className="mt-3 text-red-700">The library search failed. Try Find pictures again{sheet ? ' or generate a new set below' : ''}.</p>}
        {matches.length > 0 && <p className="mt-3 font-semibold">Check that only one answer fits each image.</p>}
        <div className="grid gap-x-3 sm:grid-cols-2">
        {matches.map(({ term, choices }) => (
          <div key={term} className="mt-3 min-w-0 border-t pt-2">
            <b className="break-words">{term}</b>
            {!choices.length ? (
              <p className="text-slate-500">No clear match yet.</p>
            ) : (
              <div className="mt-1 flex flex-wrap gap-2">
                {choices.map(choice => {
                  const used = pictures.some(picture => picture.imageUrl === choice.imageUrl)
                  return (
                    <button key={choice.imageUrl} type="button" disabled={used || pictures.length >= 6}
                      className="max-w-32 rounded-lg border bg-white p-2 text-xs hover:border-violet-600 disabled:opacity-60"
                      onClick={() => onAdd([choice])} aria-label={`Add ${term} with choices ${choice.answers.join(', ')}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img loading="lazy" className="mx-auto h-20 w-24 object-contain" src={choice.imageUrl} alt="" />
                      <span className="block break-words">{used ? 'Added' : choice.answers.join(' · ')}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        ))}
        </div>
        {batch.length > 1 && <Button type="button" className="mt-3 rounded-full bg-[#114257] px-4 text-sm text-white" onClick={() => onAdd(batch)}>
          Add {batch.length} picture questions
        </Button>}
        {pictures.length >= 6 && <p className="mt-2">Six pictures added. Remove one to choose another.</p>}
      </div>
      {valid && pictures.length < 6 && <div className="mt-4 border-t border-violet-200 pt-3">
        {sheet ? <>
          <GeneratedSheetImport key={text} sheetNumber={1} generateWords={words} panels={sheet.panels} disabled={busy} onSaved={saved} />
          <p className="mt-2 text-xs text-slate-600">Free while we build the library. Only send vocabulary, never names or personal details. Review the pictures before sharing them publicly.</p>
        </> : <p>To generate pictures, use short English terms of up to three words each.</p>}
      </div>}
    </section>
  )
}
