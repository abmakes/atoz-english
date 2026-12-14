'use client'

import { generateWithBilling } from '@/lib/billing/client'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Question, QuizSetupData } from '@/components/management_ui/QuizEditor'
import { CEFR_LEVELS, levelFromTags, type CefrLevelId } from '@/lib/taxonomy/quiz-taxonomy'
import { QuestionType } from '@/types/question_types'

export default function SortingGenerationForm({ setup, onGenerate }: {
  setup: QuizSetupData
  onGenerate: (questions: Question[], level: CefrLevelId) => void
}) {
  const [level, setLevel] = useState<CefrLevelId>(() => levelFromTags(setup.tags) ?? 'A1')
  const [teacherNotes, setTeacherNotes] = useState('')
  const [modelSentence, setModelSentence] = useState('')
  const [numberOfQuestions, setNumberOfQuestions] = useState(6)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const activeRequest = useRef<AbortController | null>(null)
  const field = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal'

  useEffect(() => () => activeRequest.current?.abort(), [])

  const generate = async () => {
    if (activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    setBusy(true)
    setError('')
    try {
      const response = await generateWithBilling('/api/ai/generate-questions', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionType: QuestionType.SORTING,
          level,
          teacherNotes,
          modelSentence,
          numberOfQuestions,
          quizTitle: setup.title,
          quizDescription: setup.description,
          tags: setup.tags.slice(0, 8),
        }),
      })
      const data = (await response.json()) as { questions?: Question[]; error?: string }
      if (!response.ok || !data.questions?.length) throw new Error(data.error || 'Could not generate word-order questions.')
      if (!controller.signal.aborted) onGenerate(data.questions, level)
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not generate word-order questions.')
    } finally {
      activeRequest.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <div className="grid gap-4 p-5">
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-sm font-semibold">
          Learner level
          <select className={field} value={level} onChange={(event) => setLevel(event.target.value as CefrLevelId)} disabled={busy}>
            {CEFR_LEVELS.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Questions
          <select className={field} value={numberOfQuestions} onChange={(event) => setNumberOfQuestions(Number(event.target.value))} disabled={busy}>
            {[4, 6, 8, 10, 12].map((count) => <option key={count}>{count}</option>)}
          </select>
        </label>
      </div>
      <label className="grid gap-1 text-sm font-semibold">
        Grammar notes or lesson text
        <textarea className={field} rows={4} value={teacherNotes} onChange={(event) => setTeacherNotes(event.target.value)} maxLength={1200} disabled={busy} />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        Model sentence
        <input className={field} value={modelSentence} onChange={(event) => setModelSentence(event.target.value)} maxLength={800} disabled={busy} placeholder="Where does Mia play after school?" />
      </label>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <Button type="button" className="justify-self-start" onClick={() => void generate()} disabled={busy || (!teacherNotes.trim() && !modelSentence.trim())}>
        {busy ? 'Writing word-order questions…' : 'Generate word-order questions'}
      </Button>
    </div>
  )
}
