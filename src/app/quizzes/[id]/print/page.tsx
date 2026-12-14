'use client'

import { generateWithBilling } from '@/lib/billing/client'
import { use, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import { Button } from '@/components/ui/button'
import WorksheetPaper from '@/components/lesson/WorksheetPaper'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { levelFromTags, resolveGrammarTags } from '@/lib/taxonomy/quiz-taxonomy'
import { printWorksheet } from '@/lib/lesson/print-worksheet'
import { applyReplacement, itemRetryBody, unresolvedCount } from '@/lib/lesson/worksheet-editor'
import { Loader2, Printer } from 'lucide-react'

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
  const [payload, setPayload] = useState<PrintPayload | null>(null)
  const [items, setItems] = useState<WorksheetItem[]>([])
  const [error, setError] = useState('')
  const [withKey, setWithKey] = useState(false)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [unsaved, setUnsaved] = useState(false)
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
  }, [id])

  if (!payload && !error) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2 className="h-10 w-10 animate-spin text-[--primary-accent]" />
      </div>
    )
  }

  const save = (next: WorksheetItem[]) => {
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
    }
  }

  return (
    <ProtectedRoute>
      <div className="print-page mx-auto max-w-3xl px-6 py-8">
        <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4 shadow-sm">
          <Link href={`/quizzes/${id}/lesson`} className="text-sm font-semibold text-[--primary-accent] hover:underline">
            ← Back to pieces
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href={`/quizzes/${id}/lesson?check=worksheet`}
              className="text-sm font-semibold text-slate-600 underline"
            >
              Check again
            </Link>
            <Button
              variant="outline"
              onClick={() => void print(true)}
              disabled={!items.some(item => !item.held) || busy || saving || unsaved}
            >
              Print with answer key
            </Button>
            <Button
              onClick={() => void print(false)}
              className="bg-[--primary-accent] text-white hover:bg-[--primary-accent-hover]"
              disabled={!items.some(item => !item.held) || busy || saving || unsaved}
            >
              <Printer className="mr-2 h-4 w-4" />
              Print
            </Button>
          </div>
        </div>

        {saving && <p className="no-print" role="status">Saving…</p>}
        {unsaved && !saving && <Button className="no-print" onClick={() => void save(items)}>Retry save</Button>}
        {error && items.length > 0 && <p className="no-print mb-3 text-red-700" role="alert">{error}</p>}
        {items.length === 0 ? (
          <div className="rounded-lg border bg-white p-8 text-center grandstander">
            <p className="text-lg font-bold">{error || 'Approve worksheet lines before printing.'}</p>
            <Link href={`/quizzes/${id}/lesson`} className="mt-3 inline-block text-sm underline">
              Back to pieces
            </Link>
          </div>
        ) : (
          <WorksheetPaper
            title={payload?.quiz.title || 'Worksheet'}
            items={items}
            withKey={withKey}
            busy={busy || saving}
            onReplace={(index) => void regenerate(index)}
            onChange={(next) => void save(next)}
          />
        )}
      </div>
    </ProtectedRoute>
  )
}
