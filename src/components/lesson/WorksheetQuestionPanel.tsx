'use client'

import { useEffect, useId, useRef, useState, type FocusEvent } from 'react'
import { AlertTriangle, Check, CircleDashed, MessageCircle, PenLine, SlidersHorizontal, Sparkles, Trash2 } from 'lucide-react'
import WorksheetImagePicker from '@/components/lesson/WorksheetImagePicker'
import type { WorksheetItem, WorksheetVerification } from '@/lib/lesson/assess'
import { rowEditorState, type WorksheetItemPatch } from '@/lib/lesson/worksheet-editor'
import { sectionPicture, type WorksheetSectionStyle } from '@/lib/lesson/worksheet-style'

function statusTone(status: WorksheetVerification | null): string {
  if (status === 'checked') return 'border-emerald-700 bg-emerald-50 text-emerald-950'
  if (status === 'open') return 'border-sky-800 bg-sky-50 text-sky-950'
  if (status === 'review' || status === 'unchecked') return 'border-amber-800 bg-amber-50 text-amber-950'
  return 'border-slate-200 bg-white text-slate-700'
}

function StatusIcon({ status }: { status: WorksheetVerification | null }) {
  if (status === 'checked') return <Check size={14} aria-hidden />
  if (status === 'open') return <MessageCircle size={14} aria-hidden />
  if (status === 'review') return <AlertTriangle size={14} aria-hidden />
  return <CircleDashed size={14} aria-hidden />
}

const CREDIT = 'Uses 1 credit or your own API key.'
const field = 'w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] text-slate-800 outline-none focus:border-[#49C8FF] disabled:opacity-50'
const toggle = 'ws-command w-full min-w-0 justify-center whitespace-normal text-left'

export default function WorksheetQuestionPanel({
  item,
  disabled,
  onPatch,
  onAccept,
  onRemove,
  onReplace,
}: {
  item: WorksheetItem
  disabled: boolean
  onPatch: (patch: WorksheetItemPatch) => void
  onAccept: () => void
  onRemove: () => void
  onReplace: () => void
}) {
  const answer = item.answer ?? ''
  const [keyDraft, setKeyDraft] = useState(answer)
  const [seenAnswer, setSeenAnswer] = useState(answer)
  if (seenAnswer !== answer) {
    setSeenAnswer(answer)
    setKeyDraft(answer)
  }
  const shown = seenAnswer === answer ? keyDraft : answer
  const [lineDraft, setLineDraft] = useState(item.line)
  const [seenLine, setSeenLine] = useState(item.line)
  if (seenLine !== item.line) {
    setSeenLine(item.line)
    setLineDraft(item.line)
  }
  const choiceKey = item.choices.join('\u0001')
  const [choiceDraft, setChoiceDraft] = useState(item.choices)
  const [seenChoices, setSeenChoices] = useState(choiceKey)
  if (seenChoices !== choiceKey) {
    setSeenChoices(choiceKey)
    setChoiceDraft(item.choices)
  }
  const lineRef = useRef(seenLine === item.line ? lineDraft : item.line)
  const choiceRef = useRef(seenChoices === choiceKey ? choiceDraft : item.choices)
  lineRef.current = seenLine === item.line ? lineDraft : item.line
  choiceRef.current = seenChoices === choiceKey ? choiceDraft : item.choices
  const keyDraftRef = useRef(shown)
  const answerRef = useRef(answer)
  const skipCommit = useRef(false)
  const pendingAccept = useRef(false)
  const onAcceptRef = useRef(onAccept)
  keyDraftRef.current = shown
  answerRef.current = answer
  onAcceptRef.current = onAccept

  const creditId = useId()
  const keyId = useId()
  const editor = rowEditorState(item, disabled)
  const accepted = item.accepted === true
  const held = item.held === true
  const example = item.example === true
  const showExample = editor.status !== 'open' || example
  const choice = item.choices.length > 0

  useEffect(() => {
    if (!pendingAccept.current) return
    const answerReady = (item.answer ?? '') === keyDraftRef.current.trim()
      || keyDraftRef.current.trim() === (item.answer ?? '').trim()
    const lineReady = !lineRef.current.trim() || item.line === lineRef.current.trim()
    if (!answerReady || !lineReady) return
    pendingAccept.current = false
    onAcceptRef.current()
  }, [item.answer, item.line, choiceKey])

  function draftPatch(): WorksheetItemPatch | null {
    const patch: WorksheetItemPatch = {}
    const line = lineRef.current.trim()
    if (line && line !== item.line) patch.line = line
    else if (!line) setLineDraft(item.line)
    if (choice) {
      const next = choiceRef.current.map((value) => value.trim()).filter(Boolean).slice(0, 4)
      if (next.length >= 2 && next.join('\u0001') !== item.choices.join('\u0001')) {
        patch.choices = next
        const answerIndex = item.choices.indexOf(answerRef.current)
        const keyChanged = keyDraftRef.current.trim() !== answerRef.current.trim()
        if (!keyChanged && answerIndex >= 0 && next[answerIndex]) patch.answer = next[answerIndex]
      } else if (next.length < 2) {
        setChoiceDraft(item.choices)
      }
    }
    const raw = keyDraftRef.current
    if (raw.trim() !== answerRef.current.trim()) patch.answer = raw
    return patch.line || patch.choices || patch.answer !== undefined ? patch : null
  }

  function typeKey(value: string) {
    keyDraftRef.current = value
    setKeyDraft(value)
  }

  function commitKey() {
    if (skipCommit.current || disabled) return
    const patch = draftPatch()
    if (!patch) {
      if (keyDraftRef.current !== answerRef.current) typeKey(answerRef.current)
      return
    }
    onPatch(patch)
  }

  function merge(extra: WorksheetItemPatch): WorksheetItemPatch {
    return { ...(draftPatch() ?? {}), ...extra }
  }

  function leave(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget
    if (next instanceof Node && event.currentTarget.contains(next)) return
    commitKey()
  }

  function choose(value: string) {
    typeKey(value)
    if (disabled || value.trim() === answerRef.current.trim()) return
    onPatch({ answer: value })
  }

  function accept() {
    if (disabled) return
    const patch = draftPatch()
    if (patch) {
      pendingAccept.current = true
      onPatch(patch)
      return
    }
    onAccept()
  }

  function remove() {
    if (disabled) return
    skipCommit.current = true
    onRemove()
  }

  function replace() {
    if (disabled) return
    onReplace()
  }

  return (
    <section
      aria-label="Question controls"
      onBlur={leave}
      className="flex min-w-0 flex-col gap-3 text-[13px] leading-5 text-slate-800"
    >
      <div className="ws-band ws-band-content">
      <h3 className="ws-band-title"><PenLine size={14} aria-hidden /> Content</h3>
      <div className="min-w-0">
        <label htmlFor={`${keyId}-line`} className="mb-1 block text-xs font-semibold text-slate-600">Question</label>
        <textarea
          id={`${keyId}-line`}
          value={lineRef.current}
          maxLength={500}
          rows={3}
          disabled={disabled}
          className={`${field} resize-y`}
          onChange={(event) => {
            lineRef.current = event.target.value
            setLineDraft(event.target.value)
          }}
        />
      </div>
      <p role="status" className={`flex items-center gap-2 rounded-md border px-2 py-1.5 text-xs font-semibold ${statusTone(accepted ? 'checked' : editor.status)}`}>
        <StatusIcon status={accepted ? 'checked' : editor.status} />
        <span>{accepted ? 'Accepted by teacher' : editor.statusLabel || 'No check stored yet'}</span>
      </p>
      {item.warning?.trim() ? (
        <p role={accepted ? 'note' : 'alert'} className={`flex gap-2 rounded-md border px-2 py-1.5 text-xs font-medium ${accepted ? 'border-slate-200 bg-slate-50 text-slate-600' : 'border-amber-800 bg-amber-50 text-amber-950'}`}>
          <AlertTriangle className="mt-0.5 shrink-0" size={14} aria-hidden />
          <span className="min-w-0 break-words">{accepted && 'Original check — '}{item.warning}</span>
        </p>
      ) : null}
      <fieldset disabled={disabled} className="flex min-w-0 flex-col gap-3 border-0 p-0">
        {choice ? (
          <fieldset className="min-w-0 border-0 p-0">
            <legend className="mb-1 text-xs font-semibold text-slate-600">Answers</legend>
            <div className="flex flex-col gap-1.5">
              {choiceRef.current.map((option, index) => (
                <div key={index} className="flex min-w-0 gap-1">
                  <input
                    aria-label={`Answer ${index + 1}`}
                    value={option}
                    maxLength={200}
                    disabled={disabled}
                    className={field}
                    onChange={(event) => {
                      const next = choiceRef.current.map((value, valueIndex) => (valueIndex === index ? event.target.value : value))
                      choiceRef.current = next
                      setChoiceDraft(next)
                    }}
                  />
                  {choiceRef.current.length > 2 ? (
                    <button
                      type="button"
                      disabled={disabled}
                      aria-label={`Remove answer ${index + 1}`}
                      className="shrink-0 rounded-md border border-slate-200 px-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                      onClick={() => {
                        const next = choiceRef.current.filter((_, valueIndex) => valueIndex !== index)
                        choiceRef.current = next
                        setChoiceDraft(next)
                      }}
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              ))}
              {choiceRef.current.length < 4 ? (
                <button
                  type="button"
                  disabled={disabled}
                  className="self-start text-xs font-semibold text-[#114257] underline underline-offset-2"
                  onClick={() => {
                    const next = [...choiceRef.current, '']
                    choiceRef.current = next
                    setChoiceDraft(next)
                  }}
                >
                  Add an answer
                </button>
              ) : null}
            </div>
          </fieldset>
        ) : null}
        <div className="min-w-0">
          <label htmlFor={keyId} className="mb-1 block text-xs font-semibold text-slate-600">Answer key</label>
          {choice ? (
            <select id={keyId} className={field} disabled={disabled} value={shown} onChange={(event) => choose(event.target.value)}>
              {!item.choices.includes(shown) ? <option value={shown}>{shown || 'Select an answer'}</option> : null}
              {(choice ? choiceRef.current : item.choices).map((option, index) => (
                <option key={index} value={option}>{option || `Answer ${index + 1}`}</option>
              ))}
            </select>
          ) : (
            <input
              id={keyId}
              value={shown}
              maxLength={500}
              disabled={disabled}
              data-ws-answer
              placeholder="Add the answer key"
              onChange={(event) => typeKey(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                commitKey()
              }}
              className={field}
            />
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <button
            type="button"
            className={toggle}
            disabled={disabled}
            aria-pressed={held}
            onClick={() => onPatch(merge({ held: !held }))}
          >
            {held ? 'Put back' : 'Leave off the page'}
          </button>
          {showExample ? (
            <button
              type="button"
              className={toggle}
              aria-pressed={example}
              disabled={disabled}
              onClick={() => onPatch(merge({ example: !example }))}
            >
              {example ? 'Worked example' : 'Mark as worked example'}
            </button>
          ) : null}
          {showExample ? (
            <p className="text-xs text-slate-600">A worked example prints its answer on the student page.</p>
          ) : null}
        </div>
      </fieldset>
      </div>
      {item.activity === 'choice' ? (
        <div className="ws-band ws-band-layout">
          <h3 className="ws-band-title"><SlidersHorizontal size={14} aria-hidden /> Picture</h3>
          <WorksheetImagePicker
            query={editor.picker.query}
            imageUrl={editor.picker.imageUrl}
            disabled={editor.picker.disabled}
            onSelect={(url) => { if (!disabled) onPatch(merge({ imageUrl: url })) }}
          />
        </div>
      ) : null}
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={accepted}
          onClick={accept}
          className={`inline-flex min-h-7 items-center justify-center gap-1 rounded-md px-1 py-1 text-[11px] font-semibold disabled:opacity-50 ${accepted ? 'bg-teal-700 text-white' : 'border border-teal-700 bg-white text-teal-800 hover:bg-teal-700 hover:text-white'}`}
        >
          <Check size={13} strokeWidth={3} aria-hidden />
          {accepted ? 'Accepted' : 'Accept'}
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={remove}
          className="inline-flex min-h-7 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-1 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
        >
          <Trash2 size={13} aria-hidden />
          Remove
        </button>
        <button
          type="button"
          disabled={disabled}
          aria-describedby={creditId}
          onClick={replace}
          className="inline-flex min-h-7 items-center justify-center gap-1 rounded-md bg-violet-700 px-1 py-1 text-[11px] font-semibold text-white hover:bg-violet-800 disabled:opacity-50"
        >
          <Sparkles size={13} aria-hidden />
          Regenerate
        </button>
      </div>
      <p id={creditId} className="text-[11px] font-semibold text-violet-700">{CREDIT}</p>
    </section>
  )
}

const RATIOS = [
  { size: 'half', side: 'left', label: 'Half page, picture on the left' },
  { size: 'half', side: 'right', label: 'Half page, picture on the right' },
  { size: 'third', side: 'left', label: 'One third, picture on the left' },
  { size: 'third', side: 'right', label: 'One third, picture on the right' },
] as const

/** One picture for the whole section. Questions share it, so it lives on the section, not a single row. */
export function SectionPictureEditor({
  query,
  style,
  disabled,
  onChange,
}: {
  query: string
  style: WorksheetSectionStyle | undefined
  disabled: boolean
  onChange: (patch: WorksheetSectionStyle) => void
}) {
  const picture = sectionPicture(style)
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <p className="text-xs leading-5 text-slate-600">One picture beside every question in this section.</p>
      <WorksheetImagePicker
        query={query}
        imageUrl={picture?.url ?? null}
        disabled={disabled}
        onSelect={(url) => onChange({ pictureUrl: url ?? '' })}
      />
      <div className="flex gap-1" role="group" aria-label="Picture size and side">
        {RATIOS.map((ratio) => {
          const pressed = picture?.size === ratio.size && picture.side === ratio.side
          return (
            <button
              key={`${ratio.size}-${ratio.side}`}
              type="button"
              disabled={disabled || !picture}
              aria-pressed={pressed}
              aria-label={ratio.label}
              title={ratio.label}
              className={`grid h-8 w-8 place-items-center rounded-md border bg-white disabled:opacity-40 ${pressed ? 'border-[#49C8FF] bg-[#e6f6ff]' : 'border-[#b9e6ff]'}`}
              onClick={() => onChange({ pictureSize: ratio.size, pictureSide: ratio.side })}
            >
              <span className={`ws-ratio is-${ratio.size} is-${ratio.side}`} aria-hidden>
                <i className={ratio.side === 'left' ? 'is-photo' : undefined} />
                <i className={ratio.side === 'right' ? 'is-photo' : undefined} />
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
