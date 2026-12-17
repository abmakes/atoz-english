'use client'

import { use, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import WorksheetStudio from '@/components/lesson/WorksheetStudio'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { printWorksheet } from '@/lib/lesson/print-worksheet'
import { generateWithBilling } from '@/lib/billing/client'
import {
  acceptSave,
  applyReplacement,
  canPrint,
  changeDraft,
  itemRetryBody,
  loadSheet,
  normalizeStoredItems,
  rejectFailed,
  rejectStale,
  savePhase,
  takeSave,
  unresolvedCount,
  type SaveClock,
} from '@/lib/lesson/worksheet-editor'
import { useWorksheetHistory } from '@/components/lesson/useWorksheetHistory'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { useWorksheetStyle } from '@/components/lesson/useWorksheetStyle'

interface SheetPayload {
  title?: string
  level?: string
  grammar?: string
  source?: string
  items?: unknown
  updatedAt?: string
}

interface FreshItem {
  line: string
  choices?: string[]
  correctAnswer?: string
  warning?: string
  verification?: WorksheetItem['verification']
  imageUrl?: string | null
  activity?: WorksheetItem['activity']
  exercise?: string
  instruction?: string
  bank?: string
  task?: 'jumbled' | 'cues'
}

function phaseLabel(phase: ReturnType<typeof savePhase> | 'loading'): string {
  if (phase === 'saving') return 'Saving…'
  if (phase === 'pending') return 'Waiting to save…'
  if (phase === 'conflict') return 'Not saved. This worksheet changed somewhere else.'
  if (phase === 'error') return 'Not saved.'
  if (phase === 'saved') return 'Saved'
  return ''
}

export default function WorksheetSheetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <WorksheetEditor key={id} id={id} />
}

function WorksheetEditor({ id }: { id: string }) {
  const preferences = useWorksheetStyle()
  const [preview, setPreview] = useState(false)
  const [regenerating, setRegenerating] = useState<number | null>(null)
  const [title, setTitle] = useState('Worksheet')
  const [items, setItems] = useState<WorksheetItem[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [withKey, setWithKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState<ReturnType<typeof savePhase> | 'loading'>('loading')
  const { reset, record, step, canUndo, canRedo } = useWorksheetHistory()
  const [pending, setPending] = useState<'sheet' | 'key' | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)

  const meta = useRef({ level: 'A1', title: 'Worksheet', grammar: '', source: '' })
  const clock = useRef<SaveClock | null>(null)
  const flushing = useRef(false)
  const mounted = useRef(true)
  const sheetId = useRef(id)
  const flushRef = useRef<() => Promise<void>>(async () => undefined)
  sheetId.current = id

  const printable = items.filter(item => !item.held)
  const printDisabled = busy || preferences.loading || printable.length === 0 || phase === 'saving' || phase === 'pending'

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    fetch(`/api/tools/worksheets/${id}`)
      .then((response) => response.json())
      .then((body: { sheet?: SheetPayload; error?: string }) => {
        if (cancelled) return
        if (!body.sheet) throw new Error(body.error || 'Could not open this worksheet.')
        const next = normalizeStoredItems(body.sheet.items)
        const version = typeof body.sheet.updatedAt === 'string' ? body.sheet.updatedAt : null
        meta.current = {
          level: body.sheet.level || 'A1',
          title: body.sheet.title || 'Worksheet',
          grammar: body.sheet.grammar || '',
          source: body.sheet.source || '',
        }
        clock.current = loadSheet(next, version)
        reset(next)
        setTitle(meta.current.title)
        setItems(next)
        setPhase('saved')
        setReady(true)
      })
      .catch((loadError: unknown) => {
        if (cancelled) return
        setError(loadError instanceof Error ? loadError.message : 'Could not open this worksheet.')
        setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [id, reset])

  const show = (update: () => void) => {
    if (mounted.current && sheetId.current === id) update()
  }

  const flush = async () => {
    if (flushing.current) return
    flushing.current = true
    const savingId = id
    try {
      while (sheetId.current === savingId && clock.current) {
        const step = takeSave(clock.current)
        clock.current = step.clock
        if (!step.body) break
        show(() => setPhase('saving'))
        const response = await fetch(`/api/tools/worksheets/${savingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: step.body.items,
            ...(step.body.updatedAt ? { updatedAt: step.body.updatedAt } : {}),
          }),
        })
        const body = (await response.json().catch(() => ({}))) as { error?: string; updatedAt?: string }
        if (sheetId.current !== savingId || !clock.current) break
        if (response.status === 409) {
          clock.current = rejectStale(clock.current)
          show(() => {
            setPhase('conflict')
            setError(body.error || 'This worksheet changed somewhere else. Your edits are still on this page. Reload before saving again.')
          })
          break
        }
        if (!response.ok || !body.updatedAt) {
          clock.current = rejectFailed(clock.current)
          show(() => {
            setPhase('error')
            setError(body.error || 'Could not save.')
          })
          break
        }
        const saved = acceptSave(clock.current, step.body.items, body.updatedAt)
        clock.current = saved
        show(() => {
          setPhase(savePhase(saved))
          setError('')
        })
      }
    } catch {
      if (sheetId.current === savingId && clock.current) {
        clock.current = rejectFailed(clock.current)
        show(() => {
          setPhase('error')
          setError('Could not save.')
        })
      }
    } finally {
      flushing.current = false
    }
    if (clock.current && savePhase(clock.current) === 'pending') void flushRef.current()
  }
  flushRef.current = flush

  const showDraft = (next?: WorksheetItem[]) => {
    if (!next || !mounted.current || !clock.current) return
    setAcknowledged(false)
    setPending(null)
    clock.current = changeDraft(clock.current, next)
    setItems(next)
    setPhase(savePhase(clock.current))
    void flush()
  }

  const commitItems = (next: WorksheetItem[]) => showDraft(record(next))

  const replace = async (index: number) => {
    const item = clock.current?.draft[index]
    if (!item || busy) return
    setRegenerating(index)
    setBusy(true)
    setError('')
    try {
      const response = await generateWithBilling('/api/ai/assess-lesson', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          itemRetryBody({
            item,
            level: meta.current.level,
            title: meta.current.title,
            grammar: meta.current.grammar,
            source: meta.current.source,
          })
        ),
      })
      const body = (await response.json()) as { error?: string; items?: FreshItem[] }
      const fresh = body.items?.[0]
      if (!response.ok || !fresh?.line) throw new Error(body.error || 'Could not replace that line.')
      const current = clock.current?.draft ?? []
      if (sheetId.current !== id || JSON.stringify(current[index]) !== JSON.stringify(item)) {
        throw new Error('This line changed while the replacement was being prepared. Your edit was kept.')
      }
      commitItems(current.map((row, rowIndex) => (rowIndex === index ? applyReplacement(row, fresh) : row)))
    } catch (replaceError) {
      setError(replaceError instanceof Error ? replaceError.message : 'Could not replace that line.')
    } finally {
      setRegenerating(null)
      setBusy(false)
    }
  }

  const printSheet = async (mode: 'sheet' | 'key') => {
    if (printDisabled) return
    setBusy(true)
    try {
      await printWorksheet(mode === 'key', setWithKey)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not print.')
    } finally {
      setBusy(false)
    }
  }

  const requestPrint = (mode: 'sheet' | 'key') => {
    if (!canPrint(printable, acknowledged)) {
      setPending(mode)
      return
    }
    printSheet(mode)
  }

  const confirmPrint = () => {
    const mode = pending
    setAcknowledged(true)
    setPending(null)
    if (mode) printSheet(mode)
  }

  if (!ready && !error) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    )
  }

  if (!clock.current) return (
    <ProtectedRoute>
      <div className="mx-auto max-w-xl p-8">
        <p role="alert" className="mb-3 text-red-700">{error || 'Could not open this worksheet.'}</p>
        <Link className="underline" href="/tools/worksheet">Back to worksheets</Link>
      </div>
    </ProtectedRoute>
  )

  const openCount = unresolvedCount(printable)
  const append = (additional: WorksheetItem[]) => {
    const draft = clock.current?.draft
    if (!draft || !additional.length || !mounted.current) return
    if (draft.length + additional.length > 40) throw new Error('This worksheet can hold up to 40 questions.')
    commitItems([...draft, ...additional])
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`[data-ws-index="${draft.length}"]`)?.scrollIntoView({ block: 'center' })
    })
  }

  return (
    <ProtectedRoute>
      <WorksheetStudio title={title} items={items} withKey={withKey} regenerating={regenerating}
          onReplace={index => void replace(index)} error={error}
          add={{ sheetId: id, onAdd: append, disabled: phase !== 'saved' }} preferences={preferences} preview={preview} onPreview={setPreview}
          canUndo={canUndo} canRedo={canRedo} onHistory={direction => showDraft(step(direction))}
          onChange={commitItems} disabled={busy} printDisabled={printDisabled}
          onPrint={key => requestPrint(key ? 'key' : 'sheet')}>
          <Link href="/tools/worksheet" className="inline-flex items-center gap-1 rounded-full px-2 py-2 text-sm font-semibold hover:bg-sky-50">
            <ArrowLeft size={16} /> Worksheets
          </Link>
          <span role="status" className="min-w-16 max-w-48 px-1 text-xs text-slate-600">{phaseLabel(phase)}</span>
          {phase === 'error' && <Button type="button" variant="outline" onClick={() => void flush()}>Try saving again</Button>}
      </WorksheetStudio>
      <Dialog open={pending !== null} onOpenChange={open => { if (!open) setPending(null) }}>
          <DialogContent className="no-print max-w-md">
            <DialogTitle>Ready to print?</DialogTitle>
            <DialogDescription>
              {openCount === 1 ? '1 question still needs a teacher check.' : `${openCount} questions still need a teacher check.`} Check the answers and pictures before printing.
            </DialogDescription>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPending(null)}>Cancel</Button>
              <Button type="button" onClick={confirmPrint} disabled={printDisabled}>I have reviewed {openCount === 1 ? 'it' : 'them'}</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
    </ProtectedRoute>
  )
}
