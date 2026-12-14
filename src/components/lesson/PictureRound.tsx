'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { ImageInventoryPage } from '@/lib/images/inventory'
import { pictureChoice, pictureTerms, type PictureDraft } from '@/lib/lesson/picture-round'

interface Matches { term: string; choices: PictureDraft[]; failed: boolean }

export default function PictureRound({ pictures, onAdd }: {
  pictures: PictureDraft[]
  onAdd: (picture: PictureDraft) => void
}) {
  const [text, setText] = useState('')
  const [matches, setMatches] = useState<Matches[]>([])
  const [busy, setBusy] = useState(false)
  const current = useRef<AbortController | null>(null)
  useEffect(() => () => current.current?.abort(), [])
  const words = pictureTerms(text)
  const valid = words.length >= 3 && words.length <= 6 && words.every(word => word.length <= 80)

  async function search() {
    if (!valid) return
    current.current?.abort()
    const controller = new AbortController()
    current.current = controller
    setBusy(true)
    setMatches([])
    const results = await Promise.all(words.map(async term => {
      try {
        const params = new URLSearchParams({ view: 'images', word: term })
        const response = await fetch('/api/images/inventory?' + params, { signal: controller.signal })
        if (!response.ok) throw new Error('Library unavailable')
        const data: ImageInventoryPage = await response.json()
        const choices = data.images.flatMap(image => {
          const draft = pictureChoice(words, term, image)
          return draft ? [draft] : []
        })
        return { term, choices: choices.slice(0, 4), failed: false }
      } catch {
        return { term, choices: [], failed: true }
      }
    }))
    if (controller.signal.aborted) return
    setMatches(results)
    setBusy(false)
  }

  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50/50 p-4 text-sm">
      <h2 className="font-bold text-violet-950">Build a picture round</h2>
      <p className="mt-1 text-slate-600">Enter 3–6 different words, separated by commas. Choose a picture to add a question and three editable answers. Library search uses no credits.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <input aria-label="Picture vocabulary" className="min-w-0 flex-1 rounded border px-3 py-2" placeholder="apple, banana, orange" maxLength={500} disabled={busy} value={text} onChange={event => { setText(event.target.value); setMatches([]) }} />
        <Button type="button" variant="outline" disabled={!valid || busy || pictures.length >= 6} onClick={() => void search()}>{busy ? 'Finding pictures…' : 'Find pictures'}</Button>
      </div>
      {text && !valid && <p className="mt-1 text-slate-600">Use 3–6 unique terms of up to 80 characters each.</p>}
      <div aria-live="polite">
        {matches.length > 0 && <p className="mt-3 font-semibold">Check that only one answer fits each image.</p>}
        {matches.map(({ term, choices, failed }) => (
          <div key={term} className="mt-3 border-t pt-2">
            <b className="break-words">{term}</b>
            {failed ? <p>Could not reach the library. Try again.</p> : !choices.length ? (
              <p>No clear match in the first results. <a className="underline" href="/tools/image-curator" target="_blank" rel="noreferrer">Prepare images in the curator</a> and search again.</p>
            ) : (
              <div className="mt-1 flex flex-wrap gap-2">
                {choices.map(choice => {
                  const used = pictures.some(picture => picture.imageUrl === choice.imageUrl)
                  return (
                    <button key={choice.imageUrl} type="button" disabled={used || pictures.length >= 6}
                      className="max-w-32 rounded-lg border bg-white p-2 text-xs hover:border-violet-600 disabled:opacity-60"
                      onClick={() => onAdd(choice)} aria-label={`Add ${term} with choices ${choice.answers.join(', ')}`}>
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
        {pictures.length >= 6 && <p className="mt-2">Six pictures added. Remove one to choose another.</p>}
      </div>
    </section>
  )
}
