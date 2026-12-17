'use client'

import { generateWithBilling } from '@/lib/billing/client'
import { use, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import { Button } from '@/components/ui/button'
import WorksheetStudio from '@/components/lesson/WorksheetStudio'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { levelFromTags, resolveGrammarTags } from '@/lib/taxonomy/quiz-taxonomy'
import { printWorksheet } from '@/lib/lesson/print-worksheet'
import { applyReplacement, itemRetryBody, unresolvedCount } from '@/lib/lesson/worksheet-editor'
import { useWorksheetHistory } from '@/components/lesson/useWorksheetHistory'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { useWorksheetStyle } from '@/components/lesson/useWorksheetStyle'

function storable(item: WorksheetItem) {
  return {
    questionId: item.questionId,
    line: item.line,
    imageUrl: item.imageUrl ?? null,
    choices: item.choices,
    activity: item.activity,
    exercise: item.exercise,
    instruction: item.instruction,
    bank: item.bank,
    example: item.example,
    warning: item.warning,
    verification: item.verification,
    task: item.task,
    held: item.held,
    accepted: item.accepted,
    sectionId: item.sectionId,
    sectionStyle: item.sectionStyle,
    answer: item.answer,
  }
}

interface PrintPayload {
  quiz: { id: string; title: string; description?: string | null; tags: string[] }
  lesson: { worksheetItems: WorksheetItem[] }
}

export default function QuizWorksheetPrintPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = use(params)
  return <QuizWorksheetEditor key={id} id={id} />
}

function QuizWorksheetEditor({ id }: { id: string }) {
  const preferences = useWorksheetStyle()
  const [preview, setPreview] = useState(false)
  const [regenerating, setRegenerating] = useState<number | null>(null)
  const [payload, setPayload] = useState<PrintPayload | null>(null)
  const [items, setItems] = useState<WorksheetItem[]>([])
  const [error, setError] = useState('')
  const [withKey, setWithKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [unsaved, setUnsaved] = useState(false)
  const { reset, record, step, canUndo, canRedo } = useWorksheetHistory()
  const pending = useRef(Promise.resolve())

  useEffect(() => {
    let cancelled = false
    fetch(`/api/quizzes/${id}/lesson`, { cache: 'no-store' })
      .then(async (response) => {
        const body = (await response.json()) as { error?: string; data?: PrintPayload }
        if (!response.ok || !body.data) throw new Error(body.error || 'Could not open the worksheet.')
        return body.data
      })
      .then((data) => {
        if (!cancelled) {
          reset(data.lesson.worksheetItems)
          setPayload(data)
          setItems(data.lesson.worksheetItems)
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : 'Could not open the worksheet.')
      })
    return () => {
      cancelled = true
    }
  }, [id, reset])

  if (!payload && !error) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-[--primary-accent]" />
      </div>
    )
  }

  const save = (next: WorksheetItem[], remember = true) => {
    if (remember && next !== items) record(next)
    setItems(next)
    setSaving(true)
    setUnsaved(true)
    setError('')
    const request = pending.current.then(async () => {
      const response = await fetch(`/api/quizzes/${id}/lesson`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: 'worksheet', items: next.map(storable) }),
      })
      if (!response.ok) throw new Error('Could not save your edits. Retry before leaving this page.')
    })
    const settled = request.then(() => {
      if (pending.current === settled) setUnsaved(false)
    }, () => {
      if (pending.current === settled) setError('Could not save your edits. Retry before leaving this page.')
    }).finally(() => {
      if (pending.current === settled) setSaving(false)
    })
    pending.current = settled
    return settled
  }

  const print = async (includeKey: boolean) => {
    if (busy || saving || unsaved) return
    const unresolved = unresolvedCount(items.filter(row => !row.held))
    if (unresolved && !window.confirm(`${unresolved} items need a teacher check. Have you reviewed their answers and pictures?`)) return
    setBusy(true)
    setError('')
    try {
      await printWorksheet(includeKey, setWithKey)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not print.')
    } finally {
      setBusy(false)
    }
  }

  const regenerate = async (index: number) => {
    const item = items[index]
    if (!item || !payload) return
    setRegenerating(index)
    setBusy(true)
    setError('')
    try {
      const response = await generateWithBilling('/api/ai/assess-lesson', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...itemRetryBody({ item, level: levelFromTags(payload.quiz.tags) ?? 'A1', title: payload.quiz.title }),
          grammar: resolveGrammarTags(payload.quiz.tags),
          description: payload.quiz.description?.slice(0, 500) ?? '',
          quizId: payload.quiz.id,
        }),
      })
      const body = (await response.json()) as { error?: string; items?: (WorksheetItem & { correctAnswer: string })[] }
      const fresh = body.items?.[0]
      if (!response.ok || !fresh) throw new Error(body.error || 'Could not replace that line.')
      const next = items.map((row, rowIndex) =>
        rowIndex === index
          ? applyReplacement(row, fresh)
          : row
      )
      await save(next)
    } catch (regenError) {
      setError(regenError instanceof Error ? regenError.message : 'Could not replace that line.')
    } finally {
      setBusy(false)
      setRegenerating(null)
    }
  }

  return (
    <ProtectedRoute>
      <WorksheetStudio title={payload?.quiz.title || 'Worksheet'} items={items}
          withKey={withKey} regenerating={regenerating} onReplace={index => void regenerate(index)} error={error} preferences={preferences} preview={preview} onPreview={setPreview}
          canUndo={canUndo} canRedo={canRedo} onHistory={direction => {
            const next = step(direction)
            if (next) void save(next, false)
          }}
          onChange={next => void save(next)} disabled={busy}
          printDisabled={!items.some(item => !item.held) || busy || saving || unsaved || preferences.loading}
          onPrint={key => void print(key)}>
          <Link href={`/quizzes/${id}/lesson`} className="inline-flex items-center gap-1 px-2 text-sm font-semibold hover:underline">
            <ArrowLeft size={16} /> Back to pieces
          </Link>
          <Link href={`/quizzes/${id}/lesson?check=worksheet`} className="px-2 text-sm font-semibold text-slate-600 hover:underline">
            Check again
          </Link>
          <span role="status" className="min-w-14 text-xs text-slate-500">{saving ? 'Saving…' : unsaved ? 'Not saved' : payload ? 'Saved' : ''}</span>
          {unsaved && !saving && <Button onClick={() => void save(items)}>Retry save</Button>}
      </WorksheetStudio>
    </ProtectedRoute>
  )
}
