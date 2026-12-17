'use client'

import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Loader2, Minus, Plus, Sparkles, X } from 'lucide-react'
import { generateWithBilling } from '@/lib/billing/client'
import type { WorksheetItem } from '@/lib/lesson/assess'
import {
  AI_SECTIONS,
  BRIEF_LIMIT,
  aiCountCeiling,
  aiSectionBody,
  buildManualSection,
  isPersonalQuestion,
  readGeneratedItems,
  roomForLines,
  type AiSection,
  type TrueFalseMark,
} from '@/lib/lesson/worksheet-manual'

const AI_LABEL: Record<AiSection, string> = {
  choice: 'Multiple choice',
  gap: 'Fill the gaps',
  circle: 'Circle the word',
  rewrite: 'Rewrite',
  unjumble: 'Word order',
  write: 'Sentence cues',
  long: 'Full answers',
}

type Mode = 'ai' | 'manual'
type ManualKind = 'true-false' | 'questions' | 'custom'

interface StatementRow {
  id: string
  statement: string
  answer: TrueFalseMark
}

interface QuestionRow {
  id: string
  question: string
  answer: string
}

interface CustomRow {
  id: string
  line: string
  answer: string
}

function rowId(): string {
  return crypto.randomUUID()
}

function blankStatement(): StatementRow {
  return { id: rowId(), statement: '', answer: '' }
}

function blankQuestion(): QuestionRow {
  return { id: rowId(), question: '', answer: '' }
}

function blankCustom(): CustomRow {
  return { id: rowId(), line: '', answer: '' }
}

function Chip({
  name,
  checked,
  disabled,
  tone,
  onSelect,
  children,
}: {
  name: string
  checked: boolean
  disabled: boolean
  tone: 'violet' | 'teal'
  onSelect: () => void
  children: string
}) {
  const on = tone === 'violet' ? 'border-violet-700 bg-violet-700 text-white' : 'border-[#114257] bg-[#114257] text-white'
  const ring = tone === 'violet' ? 'has-[:focus-visible]:outline-violet-700' : 'has-[:focus-visible]:outline-[#49C8FF]'
  return (
    <label className={`inline-flex max-w-full cursor-pointer items-center rounded-full border px-2.5 py-1 text-xs font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 ${ring} ${disabled ? 'cursor-not-allowed opacity-50' : ''} ${checked ? on : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300'}`}>
      <input type="radio" name={name} checked={checked} disabled={disabled} onChange={onSelect} className="sr-only" />
      {children}
    </label>
  )
}

export default function WorksheetAddSection({
  sheetId,
  remaining,
  disabled,
  onAdd,
  onCancel,
  onBusyChange,
}: {
  sheetId: string
  remaining: number
  disabled: boolean
  onAdd: (items: WorksheetItem[]) => void
  onCancel: () => void
  onBusyChange?: (pending: boolean) => void
}) {
  const formId = useId()
  const mounted = useRef(true)
  const sending = useRef(false)
  const parentBusy = useRef(false)
  const onBusyChangeRef = useRef(onBusyChange)
  onBusyChangeRef.current = onBusyChange
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<Mode>('ai')
  const [section, setSection] = useState<AiSection>('gap')
  const [brief, setBrief] = useState('')
  const [count, setCount] = useState(3)
  const [kind, setKind] = useState<ManualKind>('true-false')
  const [statements, setStatements] = useState<StatementRow[]>(() => [blankStatement()])
  const [questions, setQuestions] = useState<QuestionRow[]>(() => [blankQuestion()])
  const [customTitle, setCustomTitle] = useState('')
  const [customInstruction, setCustomInstruction] = useState('')
  const [customRows, setCustomRows] = useState<CustomRow[]>(() => [blankCustom()])

  const room = roomForLines(remaining)
  const ceiling = aiCountCeiling(remaining)
  const safeCount = ceiling < 1 ? 1 : Math.min(Math.max(1, count), ceiling)
  const full = room < 1

  function notify(pending: boolean) {
    if (parentBusy.current === pending) return
    parentBusy.current = pending
    onBusyChangeRef.current?.(pending)
  }

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      if (!parentBusy.current) return
      parentBusy.current = false
      onBusyChangeRef.current?.(false)
    }
  }, [])

  function fail(message: string) {
    if (mounted.current) setError(message)
  }

  function cancel() {
    if (busy || sending.current) return
    onCancel()
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending.current || disabled || busy) return
    sending.current = true
    setBusy(true)
    setError('')
    const track = mode === 'ai'
    if (track) notify(true)
    try {
      if (mode === 'manual') {
        const built = buildManualSection(
          kind === 'true-false'
            ? { kind, rows: statements, remaining }
            : kind === 'questions'
              ? { kind, rows: questions, remaining }
              : { kind, title: customTitle, instruction: customInstruction, rows: customRows, remaining },
        )
        if (!built.ok) {
          fail(built.error)
          return
        }
        if (!mounted.current) return
        onAdd(built.items)
        return
      }
      const prepared = aiSectionBody({ section, description: brief, count: safeCount, remaining })
      if (!prepared.ok) {
        fail(prepared.error)
        return
      }
      if (!sheetId.trim()) {
        fail('Save the worksheet before adding an AI section.')
        return
      }
      const response = await generateWithBilling(`/api/tools/worksheets/${encodeURIComponent(sheetId)}/sections`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prepared.body),
      })
      const payload: unknown = await response.json().catch(() => null)
      if (!mounted.current) return
      if (!response.ok) {
        const reported = payload && typeof payload === 'object' && typeof (payload as { error?: unknown }).error === 'string'
          ? (payload as { error: string }).error.trim()
          : ''
        throw new Error(reported || 'Could not add that section. Try again.')
      }
      const parsed = readGeneratedItems(payload)
      if (!parsed.ok) throw new Error(parsed.error)
      const id = parsed.items[0]?.sectionId
      if (!id || parsed.items.length !== safeCount || parsed.items.some(row => row.sectionId !== id)) {
        throw new Error('The section was incomplete. Please try again.')
      }
      onAdd(parsed.items)
    } catch (problem) {
      const message = problem instanceof Error ? problem.message.trim() : ''
      fail(message || 'Could not add that section. Try again.')
    } finally {
      sending.current = false
      if (mounted.current) setBusy(false)
      if (track) notify(false)
    }
  }

  const manualRows = kind === 'true-false' ? statements.length : kind === 'questions' ? questions.length : customRows.length
  const canAddRow = manualRows < room && !busy
  const countHint = room < 1
    ? 'This sheet is full.'
    : ceiling < room
      ? `Up to ${ceiling} lines.`
      : room === 1
        ? 'Room for 1 more line.'
        : `Room for ${room} more lines.`

  return (
    <form
      onSubmit={(event) => void submit(event)}
      aria-label="Add a section"
      aria-busy={busy || undefined}
      className="flex min-w-0 w-full flex-col gap-3 bg-white text-[13px] leading-5 text-slate-800"
    >
      <fieldset disabled={busy} className="min-w-0 border-0 p-0 disabled:opacity-60">
        <div role="group" aria-label="How to add the section" className="flex flex-wrap gap-1.5">
          <Chip name={`${formId}-mode`} tone="violet" checked={mode === 'ai'} disabled={busy} onSelect={() => { setMode('ai'); setError('') }}>Write with AI</Chip>
          <Chip name={`${formId}-mode`} tone="teal" checked={mode === 'manual'} disabled={busy} onSelect={() => { setMode('manual'); setError('') }}>Write my own</Chip>
        </div>
        {mode === 'ai' ? (
          <div className="mt-3 flex min-w-0 flex-col gap-3">
            <div>
              <p id={`${formId}-kind`} className="text-xs font-semibold text-slate-600">Exercise</p>
              <div role="group" aria-labelledby={`${formId}-kind`} className="mt-1.5 flex flex-wrap gap-1.5">
                {AI_SECTIONS.map((id) => (
                  <Chip key={id} name={`${formId}-section`} tone="violet" checked={section === id} disabled={busy} onSelect={() => { setSection(id); setError('') }}>
                    {AI_LABEL[id]}
                  </Chip>
                ))}
              </div>
            </div>
            <div className="min-w-0">
              <label htmlFor={`${formId}-brief`} className="text-xs font-semibold text-slate-600">What should students practise? <span className="font-normal">(optional)</span></label>
              <textarea
                id={`${formId}-brief`}
                value={brief}
                maxLength={BRIEF_LIMIT}
                rows={2}
                disabled={busy}
                placeholder="Past simple, about school."
                onChange={(event) => { setBrief(event.target.value); setError('') }}
                className="mt-1 w-full min-w-0 resize-none rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-violet-700"
              />
              {brief.length >= 240 ? <p className="text-right text-xs text-slate-500">{brief.length} / {BRIEF_LIMIT}</p> : null}
            </div>
            <div>
              <p id={`${formId}-count`} className="text-xs font-semibold text-slate-600">How many</p>
              <div className="mt-1.5 flex items-center gap-1.5" role="group" aria-labelledby={`${formId}-count`}>
                <button
                  type="button"
                  aria-label="Fewer lines"
                  disabled={busy || safeCount <= 1}
                  onClick={() => { setCount(safeCount - 1); setError('') }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-800 hover:border-violet-700 disabled:opacity-40"
                >
                  <Minus size={14} aria-hidden />
                </button>
                <input
                  aria-label="Number of lines"
                  inputMode="numeric"
                  value={String(safeCount)}
                  disabled={busy || ceiling < 1}
                  onChange={(event) => {
                    const digits = event.target.value.replace(/\D/g, '').slice(0, 2)
                    if (!digits) return
                    const next = Number(digits)
                    setCount(ceiling < 1 ? 1 : Math.min(Math.max(next, 1), ceiling))
                    setError('')
                  }}
                  className="h-8 w-12 rounded-md border border-slate-200 bg-white text-center text-[13px] font-semibold outline-none focus:border-violet-700"
                />
                <button
                  type="button"
                  aria-label="More lines"
                  disabled={busy || safeCount >= ceiling}
                  onClick={() => { setCount(safeCount + 1); setError('') }}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-800 hover:border-violet-700 disabled:opacity-40"
                >
                  <Plus size={14} aria-hidden />
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-600">{countHint}</p>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex min-w-0 flex-col gap-3">
            {full ? <p className="text-xs text-slate-600">This sheet is full.</p> : room < 40 ? (
              <p className="text-xs text-slate-600">Room for {room} more {room === 1 ? 'line' : 'lines'}.</p>
            ) : null}
            <div role="group" aria-label="Section you will type" className="flex flex-wrap gap-1.5">
              <Chip name={`${formId}-kind-manual`} tone="teal" checked={kind === 'true-false'} disabled={busy} onSelect={() => { setKind('true-false'); setError('') }}>True or false</Chip>
              <Chip name={`${formId}-kind-manual`} tone="teal" checked={kind === 'questions'} disabled={busy} onSelect={() => { setKind('questions'); setError('') }}>Questions</Chip>
              <Chip name={`${formId}-kind-manual`} tone="teal" checked={kind === 'custom'} disabled={busy} onSelect={() => { setKind('custom'); setError('') }}>Custom</Chip>
            </div>
            {kind === 'true-false' ? statements.map((row, index) => (
              <div key={row.id} className="flex min-w-0 flex-col gap-1.5">
                <label className="sr-only" htmlFor={`${formId}-statement-${row.id}`}>Sentence {index + 1}</label>
                <input
                  id={`${formId}-statement-${row.id}`}
                  value={row.statement}
                  maxLength={200}
                  disabled={busy}
                  placeholder={index === 0 ? 'A crocodile can fly.' : 'Another sentence'}
                  onChange={(event) => {
                    setStatements((current) => current.map((item) => item.id === row.id ? { ...item, statement: event.target.value } : item))
                    setError('')
                  }}
                  className="min-h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none focus:border-[#49C8FF]"
                />
                <div className="flex flex-wrap items-center gap-1">
                  <div className="flex flex-wrap gap-1" role="group" aria-label={`True or false for sentence ${index + 1}`}>
                    {(['true', 'false'] as const).map((mark) => (
                      <button
                        key={mark}
                        type="button"
                        aria-pressed={row.answer === mark}
                        disabled={busy}
                        onClick={() => {
                          setStatements((current) => current.map((item) => item.id === row.id ? { ...item, answer: mark } : item))
                          setError('')
                        }}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${row.answer === mark ? 'border-[#114257] bg-[#114257] text-white' : 'border-slate-200 bg-white text-slate-800 hover:border-[#49C8FF]'}`}
                      >
                        {mark === 'true' ? 'True' : 'False'}
                      </button>
                    ))}
                  </div>
                  {statements.length > 1 ? (
                    <button
                      type="button"
                      aria-label={`Remove sentence ${index + 1}`}
                      disabled={busy}
                      onClick={() => setStatements((current) => current.filter((item) => item.id !== row.id))}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                    >
                      <X size={14} aria-hidden />
                    </button>
                  ) : null}
                </div>
              </div>
            )) : null}
            {kind === 'questions' && questions.some((row) => isPersonalQuestion(row.question)) ? (
              <p className="text-xs text-slate-600">For a personal question, leave the answer blank to allow any response.</p>
            ) : null}
            {kind === 'questions' ? questions.map((row, index) => (
              <div key={row.id} className="flex min-w-0 flex-col gap-1.5">
                <input
                  aria-label={`Question ${index + 1}`}
                  value={row.question}
                  maxLength={200}
                  disabled={busy}
                  placeholder="Where is the cat?"
                  onChange={(event) => {
                    setQuestions((current) => current.map((item) => item.id === row.id ? { ...item, question: event.target.value } : item))
                    setError('')
                  }}
                  className="min-h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none focus:border-[#49C8FF]"
                />
                <input
                  aria-label={`Answer key ${index + 1}`}
                  value={row.answer}
                  maxLength={160}
                  disabled={busy}
                  placeholder={isPersonalQuestion(row.question) ? 'Optional answer' : 'It is on the chair.'}
                  onChange={(event) => {
                    setQuestions((current) => current.map((item) => item.id === row.id ? { ...item, answer: event.target.value } : item))
                    setError('')
                  }}
                  className="min-h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none focus:border-[#49C8FF]"
                />
                {questions.length > 1 ? (
                  <button type="button" aria-label={`Remove question ${index + 1}`} disabled={busy} onClick={() => setQuestions((current) => current.filter((item) => item.id !== row.id))} className="inline-flex h-7 w-7 items-center justify-center self-start rounded-full text-slate-500 hover:bg-slate-100">
                    <X size={14} aria-hidden />
                  </button>
                ) : null}
              </div>
            )) : null}
            {kind === 'custom' ? (
              <div className="flex min-w-0 flex-col gap-1.5">
                <input
                  aria-label="Section name"
                  value={customTitle}
                  maxLength={80}
                  disabled={busy}
                  placeholder="Section name, for example Correct the mistake"
                  onChange={(event) => { setCustomTitle(event.target.value); setError('') }}
                  className="min-h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] font-semibold outline-none focus:border-[#49C8FF]"
                />
                <input
                  aria-label="Instruction"
                  value={customInstruction}
                  maxLength={200}
                  disabled={busy}
                  placeholder="Instruction (optional)"
                  onChange={(event) => { setCustomInstruction(event.target.value); setError('') }}
                  className="min-h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none focus:border-[#49C8FF]"
                />
                {customRows.map((row, index) => (
                  <div key={row.id} className="flex min-w-0 flex-col gap-1.5">
                    <input
                      aria-label={`Line ${index + 1}`}
                      value={row.line}
                      maxLength={200}
                      disabled={busy}
                      placeholder="She go to school."
                      onChange={(event) => {
                        setCustomRows((current) => current.map((item) => item.id === row.id ? { ...item, line: event.target.value } : item))
                        setError('')
                      }}
                      className="min-h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none focus:border-[#49C8FF]"
                    />
                    <input
                      aria-label={`Answer for line ${index + 1}, optional`}
                      value={row.answer}
                      maxLength={160}
                      disabled={busy}
                      placeholder="Answer, if there is one"
                      onChange={(event) => {
                        setCustomRows((current) => current.map((item) => item.id === row.id ? { ...item, answer: event.target.value } : item))
                        setError('')
                      }}
                      className="min-h-8 w-full min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[13px] outline-none focus:border-[#49C8FF]"
                    />
                    {customRows.length > 1 ? (
                      <button type="button" aria-label={`Remove line ${index + 1}`} disabled={busy} onClick={() => setCustomRows((current) => current.filter((item) => item.id !== row.id))} className="inline-flex h-7 w-7 items-center justify-center self-start rounded-full text-slate-500 hover:bg-slate-100">
                        <X size={14} aria-hidden />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
            <button
              type="button"
              disabled={!canAddRow}
              onClick={() => {
                if (kind === 'true-false') setStatements((current) => [...current, blankStatement()])
                else if (kind === 'questions') setQuestions((current) => [...current, blankQuestion()])
                else setCustomRows((current) => [...current, blankCustom()])
              }}
              className="self-start text-xs font-semibold text-[#114257] underline underline-offset-4 disabled:no-underline disabled:opacity-40"
            >
              + Add another
            </button>
          </div>
        )}
      </fieldset>
      {error ? <p role="alert" className="text-[13px] text-red-700">{error}</p> : null}
      {busy ? (
        <p role="status" className="flex items-center gap-2 text-xs font-semibold text-violet-800">
          <Loader2 className="animate-spin" size={14} aria-hidden />
          {mode === 'ai' ? 'Writing this section…' : 'Adding…'}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 border-t border-slate-200 pt-3">
        <p className={`text-xs font-semibold ${mode === 'ai' ? 'text-violet-700' : 'text-[#114257]'}`}>{mode === 'ai' ? '1 credit or own key' : 'Free'}</p>
        <button
          type="submit"
          disabled={busy || disabled || (mode === 'ai' ? ceiling < 1 : room < 1)}
          className={`inline-flex min-h-8 w-full items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold text-white disabled:opacity-50 ${mode === 'ai' ? 'bg-violet-700 hover:bg-violet-800' : 'bg-[#114257] hover:bg-[#0c3344]'}`}
        >
          {busy ? <Loader2 className="animate-spin" size={14} aria-hidden /> : mode === 'ai' ? <Sparkles size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
          {busy ? (mode === 'ai' ? 'Writing…' : 'Adding…') : error ? 'Try again' : mode === 'ai' ? 'Add with AI' : 'Add to the sheet'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={cancel}
          className="min-h-8 w-full rounded-md border border-slate-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
