'use client'

import { use, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import WorksheetPaper from '@/components/lesson/WorksheetPaper'
import { Button } from '@/components/ui/button'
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
  recordEdit,
  rejectFailed,
  rejectStale,
  savePhase,
  takeSave,
  undoEdit,
  unresolvedCount,
  type SaveClock,
  type UndoStack,
} from '@/lib/lesson/worksheet-editor'
import { Loader2, Printer } from 'lucide-react'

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
  const [title, setTitle] = useState('Worksheet')
  const [items, setItems] = useState<WorksheetItem[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [withKey, setWithKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [phase, setPhase] = useState<ReturnType<typeof savePhase> | 'loading'>('loading')
  const [canUndo, setCanUndo] = useState(false)
  const [pending, setPending] = useState<'sheet' | 'key' | null>(null)
  const [acknowledged, setAcknowledged] = useState(false)

  const meta = useRef({ level: 'A1', title: 'Worksheet', grammar: '', source: '' })
  const clock = useRef<SaveClock | null>(null)
  const history = useRef<UndoStack | null>(null)
  const flushing = useRef(false)
  const mounted = useRef(true)
  const sheetId = useRef(id)
  const flushRef = useRef<() => Promise<void>>(async () => undefined)
  sheetId.current = id

  const printable = items.filter(item => !item.held)
  const printDisabled = busy || printable.length === 0 || phase === 'saving' || phase === 'pending'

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
        history.current = { past: [], present: next }
        setTitle(meta.current.title)
        setItems(next)
        setCanUndo(false)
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
  }, [id])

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

  const commitItems = (next: WorksheetItem[]) => {
    if (!clock.current || !history.current) return
    setAcknowledged(false)
    setPending(null)
    history.current = recordEdit(history.current, next)
    clock.current = changeDraft(clock.current, history.current.present)
    setItems(history.current.present)
    setCanUndo(history.current.past.length > 0)
    setPhase(savePhase(clock.current))
    void flush()
  }

  const undo = () => {
    if (!clock.current || !history.current) return
    setAcknowledged(false)
    setPending(null)
    history.current = undoEdit(history.current)
    clock.current = changeDraft(clock.current, history.current.present)
    setItems(history.current.present)
    setCanUndo(history.current.past.length > 0)
    setPhase(savePhase(clock.current))
    void flush()
  }

  const replace = async (index: number) => {
    const item = clock.current?.draft[index]
    if (!item) return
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

  const openCount = unresolvedCount(printable)

  return (
    <ProtectedRoute>
      <div className="print-page mx-auto max-w-3xl px-6 py-8">
        <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
          <Link href="/tools/worksheet" className="text-sm font-semibold underline">← Worksheets</Link>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-slate-600">{phaseLabel(phase)}</span>
            <Button type="button" variant="outline" onClick={undo} disabled={!canUndo || busy}>Undo</Button>
            {phase === 'error' ? (
              <Button type="button" variant="outline" onClick={() => void flush()}>Try saving again</Button>
            ) : null}
            <Button type="button" variant="outline" onClick={() => requestPrint('key')} disabled={printDisabled}>Print with answer key</Button>
            <Button type="button" onClick={() => requestPrint('sheet')} disabled={printDisabled} className="bg-violet-700 text-white">
              <Printer className="mr-2 h-4 w-4" /> Print
            </Button>
          </div>
        </div>
        {error ? <p className="no-print mb-3 text-sm text-red-700">{error}</p> : null}
        {pending !== null ? (
          <div className="no-print mb-3 rounded border border-amber-300 bg-amber-50 p-3" role="dialog" aria-labelledby="worksheet-review-title">
            <p id="worksheet-review-title" className="text-sm text-amber-950">
              {openCount === 1 ? '1 line still needs a teacher check.' : `${openCount} lines still need a teacher check.`} Confirm you have reviewed {openCount === 1 ? 'it' : 'them'} before printing.
            </p>
            <div className="mt-2 flex gap-2">
              <Button type="button" onClick={confirmPrint} disabled={printDisabled}>I have reviewed them</Button>
              <Button type="button" variant="outline" onClick={() => setPending(null)}>Cancel</Button>
            </div>
          </div>
        ) : null}
        {items.length > 0 ? (
          <WorksheetPaper
            title={title}
            items={items}
            withKey={withKey}
            busy={busy}
            onReplace={(index) => void replace(index)}
            onChange={commitItems}
          />
        ) : null}
      </div>
    </ProtectedRoute>
  )
}
