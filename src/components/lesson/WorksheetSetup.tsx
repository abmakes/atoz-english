'use client'

import { useState } from 'react'
import { AlignLeft, CircleDot, Files, FileText, ListChecks, PenLine, Shuffle, TextCursorInput } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Loader2 } from 'lucide-react'

export type WorksheetPick = 'choice' | 'gap' | 'circle' | 'unjumble' | 'write' | 'long'

const CARDS: { id: WorksheetPick; title: string; detail: string; icon: typeof ListChecks }[] = [
  { id: 'choice', title: 'Multiple choice', detail: 'Choose one answer, with or without pictures.', icon: ListChecks },
  { id: 'gap', title: 'Fill in the blank', detail: 'One word missing, with room to write it.', icon: TextCursorInput },
  { id: 'circle', title: 'Circle the word', detail: 'Three words. Circle the one that fits.', icon: CircleDot },
  { id: 'unjumble', title: 'Unjumble the sentence', detail: 'Put the words in order.', icon: Shuffle },
  { id: 'write', title: 'Write the sentence', detail: 'Key words to turn into a full sentence.', icon: PenLine },
  { id: 'long', title: 'Long answers', detail: 'A short question and a line to write on.', icon: AlignLeft },
]

export function defaultWorksheetSections(level: string, hasPictures: boolean): WorksheetPick[] {
  const sentence: WorksheetPick = level === 'A2' || level === 'B1' ? 'write' : 'unjumble'
  return [...(hasPictures ? (['choice'] as const) : []), 'gap', 'circle', sentence]
}

const worksheetPresets = [
  { id: 'mixed', label: 'Mixed practice' },
  { id: 'word-order', label: 'Word order' },
  { id: 'verb-forms', label: 'Grammar forms' },
  { id: 'writing', label: 'Sentence writing' },
] as const

type WorksheetPreset = (typeof worksheetPresets)[number]['id']

function sectionsForPreset(preset: WorksheetPreset, level: string, hasPictures: boolean): WorksheetPick[] {
  switch (preset) {
    case 'word-order': return ['unjumble']
    case 'verb-forms': return ['gap', 'circle']
    case 'writing': return ['write', 'long']
    case 'mixed': return defaultWorksheetSections(level, hasPictures)
  }
}

export default function WorksheetSetup({
  level,
  hasPictures,
  busy,
  initialPreset = 'mixed',
  initialChoice,
  actionLabel = 'Write the worksheet',
  appearance = 'classic',
  onBack,
  onWrite,
}: {
  level: string
  hasPictures: boolean
  busy: boolean
  initialPreset?: WorksheetPreset
  initialChoice?: { pages: 1 | 2; sections: WorksheetPick[] }
  actionLabel?: string
  appearance?: 'classic' | 'workspace'
  onBack: () => void
  onWrite: (choice: { pages: 1 | 2; sections: WorksheetPick[] }) => void
}) {
  const [pages, setPages] = useState<1 | 2>(initialChoice?.pages ?? 1)
  const [sections, setSections] = useState<WorksheetPick[]>(() => initialChoice?.sections ?? sectionsForPreset(initialPreset, level, hasPictures))
  const [preset, setPreset] = useState<WorksheetPreset | null>(initialChoice ? null : initialPreset)

  const toggle = (id: WorksheetPick) => {
    setPreset(null)
    setSections((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))
  }

  if (appearance === 'workspace') {
    return (
      <div className="teacher-workspace tw-setup">
        <div>
          <h3 className="tw-title tw-title-sm">What should the worksheet include?</h3>
          <p className="tw-setup-copy">Pick one page or two, then the kinds of questions. You can change any line after it is written.</p>
        </div>
        <fieldset className="tw-presets">
          <legend className="tw-legend">Start with a preset</legend>
          <div className="tw-row tw-block">
            {worksheetPresets.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                disabled={busy}
                aria-pressed={preset === id}
                className="tw-chip"
                onClick={() => {
                  setPreset(id)
                  setSections(sectionsForPreset(id, level, hasPictures))
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <div>
          <p className="tw-group-label">Length</p>
          <div className="tw-lengths">
            {([1, 2] as const).map((count) => {
              const selected = pages === count
              const Icon = count === 1 ? FileText : Files
              return (
                <button
                  key={count}
                  type="button"
                  aria-pressed={selected}
                  disabled={busy}
                  onClick={() => setPages(count)}
                  className="tw-length"
                >
                  <Icon className="tw-choice-icon" size={20} />
                  <span>{count === 1 ? '1 page' : '2 pages'}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div>
          <p className="tw-group-label">Questions</p>
          <div className="tw-choices">
            {CARDS.map((card) => {
              const selected = sections.includes(card.id)
              const Icon = card.icon
              return (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={busy}
                  onClick={() => toggle(card.id)}
                  className="tw-choice"
                >
                  <Icon className="tw-choice-icon" size={20} />
                  <span className="tw-choice-title">{card.title}</span>
                  <span className="tw-choice-detail">{card.detail}</span>
                </button>
              )
            })}
          </div>
        </div>
        <div className="tw-setup-bar">
          {hasPictures && !sections.includes('choice') && (
            <p className="tw-warn">
              Your picture questions are left out of this selection. Choose Multiple choice to include them.
            </p>
          )}
          <button type="button" className="tw-action tw-action-quiet" onClick={onBack} disabled={busy}>
            Back
          </button>
          <button
            type="button"
            disabled={busy || sections.length === 0}
            onClick={() => onWrite({ pages, sections })}
            className="tw-action"
          >
            {busy ? <Loader2 className="animate-spin" size={16} /> : null}
            {actionLabel}
          </button>
        </div>
        {sections.length === 0 ? <p className="tw-warn">Choose at least one kind of question.</p> : null}
      </div>
    )
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <div>
        <h3 className="text-xl font-bold">What should the worksheet include?</h3>
        <p className="mt-1 text-sm text-slate-600">Pick one page or two, then the kinds of questions. You can change any line after it is written.</p>
      </div>
      <fieldset>
        <legend className="text-sm font-semibold">Start with a preset</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {worksheetPresets.map(({ id, label }) => (
            <Button
              key={id}
              type="button"
              variant="outline"
              disabled={busy}
              aria-pressed={preset === id}
              onClick={() => {
                setPreset(id)
                setSections(sectionsForPreset(id, level, hasPictures))
              }}
              className={preset === id ? 'border-[--primary-accent] bg-[--primary-light]' : ''}
            >
              {label}
            </Button>
          ))}
        </div>
      </fieldset>
      <div>
        <p className="text-sm font-semibold">Length</p>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {([1, 2] as const).map((count) => {
            const selected = pages === count
            const Icon = count === 1 ? FileText : Files
            return (
              <button
                key={count}
                type="button"
                aria-pressed={selected}
                disabled={busy}
                onClick={() => setPages(count)}
                className={`flex items-center gap-3 rounded-xl border-2 px-4 py-3 text-left ${selected ? 'border-[--primary-accent] bg-[--primary-light]' : 'border-[--border-dark] bg-white'}`}
              >
                <Icon size={20} />
                <span className="font-semibold">{count === 1 ? '1 page' : '2 pages'}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div>
        <p className="text-sm font-semibold">Questions</p>
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CARDS.map((card) => {
            const selected = sections.includes(card.id)
            const Icon = card.icon
            return (
              <button
                key={card.id}
                type="button"
                aria-pressed={selected}
                disabled={busy}
                onClick={() => toggle(card.id)}
                className={`flex min-h-[7.5rem] flex-col items-start gap-2 rounded-xl border-2 px-4 py-4 text-left shadow-[3px_3px_0px_0px_var(--border-dark)] ${selected ? 'border-[--primary-accent] bg-[--primary-light]' : 'border-[--border-dark] bg-white'}`}
              >
                <Icon size={20} />
                <span className="font-semibold">{card.title}</span>
                <span className="text-xs text-slate-600">{card.detail}</span>
              </button>
            )
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        {hasPictures && !sections.includes('choice') && (
          <p className="w-full rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            Your picture questions are left out of this selection. Choose Multiple choice to include them.
          </p>
        )}
        <Button type="button" variant="outline" onClick={onBack} disabled={busy}>
          Back
        </Button>
        <Button
          type="button"
          disabled={busy || sections.length === 0}
          onClick={() => onWrite({ pages, sections })}
          className="bg-[--primary-accent] text-white hover:bg-[--primary-accent-hover]"
        >
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          {actionLabel}
        </Button>
      </div>
      {sections.length === 0 ? <p className="text-sm text-amber-800">Choose at least one kind of question.</p> : null}
    </div>
  )
}
