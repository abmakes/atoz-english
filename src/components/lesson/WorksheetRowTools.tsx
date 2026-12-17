'use client'

import React, { useId, useState } from 'react'
import { AlertTriangle, Check, CircleDashed, Loader2, MessageCircle, Pencil, Sparkles, Trash2 } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import WorksheetImagePicker from '@/components/lesson/WorksheetImagePicker'
import type { WorksheetItem, WorksheetVerification } from '@/lib/lesson/assess'
import { isUnresolved, rowEditorState, type WorksheetItemPatch } from '@/lib/lesson/worksheet-editor'
import { cn } from '@/lib/utils'

const CREDIT = 'Uses 1 credit or your own API key.'

const hit =
  'inline-flex h-10 w-10 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40'

const textButton =
  'inline-flex min-h-11 items-center justify-center rounded-full border border-slate-300 px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-700 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40'

export type WorksheetRowToolsProps = {
  item: WorksheetItem
  number: number
  disabled?: boolean
  regenerating?: boolean
  onRemove: () => void
  onAccept: () => void
  onEdit?: () => void
  onReplace?: () => void
  onPatch: (patch: WorksheetItemPatch) => void
}

function questionName(number: number, line: string): string {
  const short = line.trim().replace(/\s+/g, ' ').slice(0, 48)
  return short ? `question ${number}, ${short}` : `question ${number}`
}

function statusTone(status: WorksheetVerification | null): string {
  if (status === 'checked') return 'border-emerald-700 bg-emerald-50 text-emerald-950'
  if (status === 'open') return 'border-sky-800 bg-sky-50 text-sky-950'
  if (status === 'review' || status === 'unchecked') return 'border-amber-800 bg-amber-50 text-amber-950'
  return 'border-slate-300 bg-slate-50 text-slate-800'
}

function StatusIcon({ status }: { status: WorksheetVerification | null }) {
  if (status === 'checked') return <Check size={16} aria-hidden />
  if (status === 'open') return <MessageCircle size={16} aria-hidden />
  if (status === 'review') return <AlertTriangle size={16} aria-hidden />
  return <CircleDashed size={16} aria-hidden />
}

export default function WorksheetRowTools({
  item,
  number,
  disabled = false,
  regenerating = false,
  onRemove,
  onAccept,
  onEdit,
  onReplace,
  onPatch,
}: WorksheetRowToolsProps) {
  const creditId = useId()
  const keyId = useId()
  const name = questionName(number, item.line)
  const locked = disabled || regenerating
  const editor = rowEditorState(item, locked)
  const accepted = item.accepted === true
  const needsReview = isUnresolved(item)
  const showExample = editor.status !== 'open' || item.example === true
  const answer = item.answer ?? ''
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<WorksheetItemPatch>({})
  const keyDraft = draft.answer ?? answer
  const held = draft.held ?? item.held
  const example = draft.example ?? item.example
  const reviewText = [editor.statusLabel, item.warning?.trim()].filter(Boolean).join('. ')
  function apply() {
    if (locked) return
    if (Object.keys(draft).length) onPatch(draft)
    setOpen(false)
  }

  return (
    <div
      className="ws-row-tools no-print flex flex-row flex-wrap items-center gap-1 sm:flex-nowrap"
      role="group"
      onClick={event => event.stopPropagation()}
      aria-label={`Tools for ${name}`}
    >
      <button
        type="button"
        className={cn(hit, 'ws-detail', needsReview
          ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
          : 'border-slate-200 bg-white text-slate-600 hover:bg-sky-50')}
        aria-label={`Edit the answer key and picture for ${name}`}
        title={needsReview ? reviewText + ' · Edit answer and picture' : 'Edit answer and picture'}
        disabled={locked}
        aria-haspopup={onEdit ? undefined : 'dialog'}
        aria-expanded={onEdit ? undefined : open}
        onClick={event => {
          event.stopPropagation()
          if (onEdit) return onEdit()
          setDraft({})
          setOpen(true)
        }}
      >
        {needsReview ? <AlertTriangle size={15} aria-hidden /> : <Pencil size={14} aria-hidden />}
      </button>
      <button type="button" className={cn(hit, 'border-red-200 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white')}
        aria-label={`Remove ${name}`} title="Remove question" disabled={locked} onClick={onRemove}>
        <Trash2 size={15} aria-hidden />
      </button>
      <button type="button" className={cn(hit, accepted
          ? 'border-emerald-700 bg-emerald-700 text-white hover:bg-emerald-800'
          : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-600 hover:text-white')}
        aria-pressed={accepted} aria-label={accepted ? `Undo acceptance of ${name}` : `Accept ${name}`}
        title={accepted ? 'Undo acceptance' : 'Accept question'}
        disabled={locked} onClick={onAccept}>
        <Check size={16} strokeWidth={3} aria-hidden />
      </button>
      {onReplace && <button type="button"
        className={cn(hit, 'border-violet-200 bg-violet-100 text-violet-800 hover:bg-violet-700 hover:text-white')}
        aria-label={regenerating ? `Regenerating ${name}` : `Regenerate ${name}`}
        title={`Regenerate question · ${CREDIT}`}
        aria-describedby={creditId} aria-busy={regenerating || undefined}
        disabled={locked} onClick={onReplace}>
        {regenerating ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />}
      </button>}
      <span id={creditId} className="sr-only">{CREDIT}</span>
      {regenerating ? <span className="sr-only" role="status">Regenerating {name}</span> : null}

      {!onEdit && <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto text-[#114257]">
          <DialogHeader>
            <DialogTitle>Question {number}</DialogTitle>
            <DialogDescription>
              {item.line}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <p role="status" className={cn('flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold', statusTone(editor.status))}>
              <StatusIcon status={editor.status} />
              <span>{editor.statusLabel || 'No check stored yet'}</span>
            </p>
            {item.warning?.trim() ? (
              <p role="alert" className="flex gap-2 rounded-lg border-2 border-amber-800 bg-amber-100 px-3 py-2 text-sm font-medium text-amber-950">
                <AlertTriangle className="mt-0.5 shrink-0" size={16} aria-hidden />
                <span>{item.warning}</span>
              </p>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor={keyId}>Answer key</Label>
              {item.activity === 'choice' && item.choices.length ? (
                <select id={keyId} className="w-full rounded-lg border border-slate-300 bg-white p-2"
                  disabled={locked} value={keyDraft} onChange={e => setDraft({ ...draft, answer: e.target.value })}>
                  {!item.choices.includes(keyDraft) && <option value={keyDraft}>{keyDraft || 'Select an answer'}</option>}
                  {item.choices.map((choice, i) => <option key={i} value={choice}>{choice}</option>)}
                </select>
              ) : (
                <Input id={keyId} value={keyDraft} maxLength={500} disabled={locked}
                  placeholder="Add the answer key"
                  onChange={event => setDraft({ ...draft, answer: event.target.value })}
                  onKeyDown={event => { if (event.key === 'Enter') apply() }} />
              )}
            </div>
            <WorksheetImagePicker
              query={keyDraft}
              imageUrl={draft.imageUrl === undefined ? editor.picker.imageUrl : draft.imageUrl}
              disabled={editor.picker.disabled}
              onSelect={url => setDraft({ ...draft, imageUrl: url })}
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={textButton}
                disabled={locked}
                aria-pressed={!!held}
                onClick={() => setDraft({ ...draft, held: !held })}
              >
                {held ? 'Put back' : 'Leave off the page'}
              </button>
              {showExample ? (
                <button
                  type="button"
                  className={cn(textButton, example && 'border-emerald-700 bg-emerald-50 text-emerald-950')}
                  aria-pressed={!!example}
                  disabled={locked}
                  onClick={() => setDraft({ ...draft, example: !example })}
                >
                  {example ? 'Worked example' : 'Mark as worked example'}
                </button>
              ) : null}
            </div>
            {showExample ? (
              <p className="text-xs text-slate-600">A worked example prints its answer on the student page.</p>
            ) : null}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-full px-4 py-2 text-sm">Cancel</button>
            <button type="button" onClick={apply} disabled={locked} className="rounded-full bg-[#114257] px-5 py-2 text-sm font-semibold text-white">Done</button>
          </div>
        </DialogContent>
      </Dialog>}
    </div>
  )
}
