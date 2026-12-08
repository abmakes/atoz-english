'use client'

import { Fragment, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Check, ChevronDown, Copy, Download, QrCode, Trash2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { dueInputToIso, dueInputValue, formatDue, isBeforeDue } from '@/lib/assignments/due'

interface Miss {
  questionId: string
  questionText: string
  selectedAnswer: string
  correctAnswer: string
}

interface TryRow {
  id: string
  createdAt: string
  percentage: number
  durationMs: number
  misses: Miss[]
}

interface StudentRow {
  studentName: string
  attemptCount: number
  bestPercentage: number
  bestDurationMs: number
  strip: boolean[]
  tries: TryRow[]
}

interface QuestionRow {
  questionId: string
  questionText: string
  answered: number
  wrong: number
  incorrectPercent: number
  commonWrong: string | null
}

interface ChallengeRow {
  rank: number
  studentName: string
  correctCount: number
  reachedHundred: boolean
  timeToHundredMs: number | null
}

interface Report {
  id: string
  title: string
  quizId: string
  quizTitle: string
  shareToken: string
  dueAt: string
  acceptingResponses: boolean
  showLeaderboard: boolean
  createdAt: string
  overview: {
    finishedStudents: number
    classAccuracy: number | null
    totalAnswers: number
    totalWrong: number
  }
  students: StudentRow[]
  questions: QuestionRow[]
  challenge: ChallengeRow[]
}

function formatClock(ms: number | null): string {
  if (ms === null) return '—'
  const seconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

const shortDateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
const surfaceClass = 'rounded-2xl border border-sky-200 bg-white shadow-sm'
const sectionTitleClass = 'grandstander text-xl font-bold text-[#114257] sm:text-2xl'
const iconButtonClass = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-white px-3 text-sm font-semibold text-[#114257] hover:border-sky-400 hover:bg-sky-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 disabled:opacity-60'

function ShortDate({ value }: { value: string }) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return <span>—</span>
  return <time dateTime={value} title={formatDue(value)}>{shortDateFormat.format(date)}</time>
}

export default function HomeworkReport({ assignmentId }: { assignmentId: string }) {
  const router = useRouter()
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [pendingLeaderboard, setPendingLeaderboard] = useState<boolean | null>(null)
  const [openStudent, setOpenStudent] = useState<string | null>(null)
  const [sort, setSort] = useState<'accuracy' | 'name'>('accuracy')
  const [copied, setCopied] = useState(false)
  const [qr, setQr] = useState<string | null>(null)
  const [qrOpen, setQrOpen] = useState(false)
  const [qrFailed, setQrFailed] = useState(false)
  const [manualCopy, setManualCopy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void fetch(`/api/homework/${assignmentId}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}))
        if (!response.ok || !payload.data) throw new Error(payload.error || 'Assignment not found.')
        if (!controller.signal.aborted) setReport(payload.data as Report)
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load the assignment.')
      })
    return () => controller.abort()
  }, [assignmentId])

  const link = report && typeof window !== 'undefined'
    ? `${window.location.origin}/homework/${report.shareToken}`
    : ''

  useEffect(() => {
    if (!link || !qrOpen || qr) return
    let cancelled = false
    setQrFailed(false)
    void import('qrcode')
      .then((qrcode) => qrcode.toDataURL(link, { margin: 4, width: 320 }))
      .then((url) => {
        if (!cancelled) setQr(url)
      })
      .catch(() => {
        if (!cancelled) setQrFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [link, qr, qrOpen])

  useEffect(() => {
    if (!copied) return
    const timeout = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timeout)
  }, [copied])

  const students = useMemo(() => {
    if (!report) return []
    const copy = [...report.students]
    if (sort === 'name') copy.sort((left, right) => left.studentName.localeCompare(right.studentName))
    return copy
  }, [report, sort])

  async function save(patch: { dueAt?: string; acceptingResponses?: boolean; showLeaderboard?: boolean }) {
    setSaving(true)
    setActionError(null)
    try {
      const response = await fetch(`/api/homework/${assignmentId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Could not save the assignment.')
      setReport((current) => (current ? { ...current, ...payload.data } : current))
      return true
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Could not save the assignment.')
      return false
    } finally {
      setSaving(false)
    }
  }

  async function copyStudentLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setManualCopy(false)
    } catch {
      setManualCopy(true)
      setQrOpen(true)
    }
  }

  async function deleteAssignment() {
    if (!window.confirm('Delete this assignment and its results?')) return
    setDeleting(true)
    setActionError(null)
    try {
      const response = await fetch(`/api/homework/${assignmentId}`, { method: 'DELETE' })
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Could not delete the assignment.')
      }
      router.push('/quizzes?tab=assignments')
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'Could not delete the assignment.')
      setDeleting(false)
    }
  }

  if (error) return <p className="text-red-700">{error}</p>
  if (!report) return <p className="text-slate-500">Loading assignment…</p>
  const acceptingTries = report.acceptingResponses && isBeforeDue(new Date(report.dueAt))

  return (
    <div className="space-y-5 text-[#114257] sm:space-y-7">
      <header>
        <Link href="/quizzes?tab=assignments" className="inline-flex min-h-8 items-center gap-1.5 text-sm font-semibold text-sky-800 hover:underline">
          <ArrowLeft size={16} aria-hidden="true" /> Assignments
        </Link>
        <div className="mt-1 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="grandstander break-words text-3xl font-bold leading-tight sm:text-4xl">{report.title}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 sm:text-sm">
              <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-900">Quiz</span>
              <span>Assigned <ShortDate value={report.createdAt} /></span>
              <span>Due <ShortDate value={report.dueAt} /></span>
              <Link href={`/quizzes/${report.quizId}/edit`} className="font-semibold text-sky-800 underline underline-offset-2" title={`Edit ${report.quizTitle}`}>Edit quiz</Link>
            </div>
          </div>
          <div className="flex gap-2">
            <a href={`/api/homework/${report.id}/export`} className={iconButtonClass} aria-label="Download CSV">
              <Download size={16} aria-hidden="true" /> CSV
            </a>
            <button type="button" className={`${iconButtonClass} text-red-700 hover:border-red-300 hover:bg-red-50`} onClick={() => void deleteAssignment()} disabled={deleting || saving}>
              <Trash2 size={15} aria-hidden="true" /> {deleting ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </div>
      </header>

      <section className={`${surfaceClass} divide-y divide-sky-100`} aria-label="Sharing and assignment settings">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 sm:px-4">
          <div className="min-w-0">
            <h2 className="text-sm font-bold">Student link</h2>
            <p role="status" className="text-xs text-slate-600">
              {copied ? 'Link copied' : acceptingTries ? 'Accepting tries' : 'Closed to new tries'}
            </p>
          </div>
          <div className="flex shrink-0 gap-2">
            <button type="button" className={iconButtonClass} aria-label="Copy student link" title="Copy student link" onClick={() => void copyStudentLink()} disabled={!link}>
              {copied ? <Check size={18} className="text-emerald-700" aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
            </button>
            <Dialog open={qrOpen} onOpenChange={(open) => {
              setQrOpen(open)
              if (!open) setManualCopy(false)
            }}>
              <DialogTrigger asChild>
                <button type="button" className={iconButtonClass} aria-label="Show QR code" title="Show QR code" disabled={!link}>
                  <QrCode size={20} aria-hidden="true" />
                </button>
              </DialogTrigger>
              <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl border-sky-200">
                <DialogTitle className="grandstander text-xl text-[#114257]">Student link</DialogTitle>
                <DialogDescription>Scan the QR code to open the assignment.</DialogDescription>
                {qr ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="QR code for the student link" className="mx-auto aspect-square w-full max-w-64" />
                ) : (
                  <p role="status" className="py-4 text-sm text-slate-700">{qrFailed ? 'Could not generate the QR code.' : 'Loading QR code…'}</p>
                )}
                {(manualCopy || qrFailed) && (
                  <label className="grid gap-1 text-sm font-semibold text-[#114257]">
                    Copy the link manually
                    <input readOnly value={link} onFocus={(event) => event.currentTarget.select()} className="min-w-0 rounded-lg border border-sky-200 p-2 font-normal" />
                  </label>
                )}
              </DialogContent>
            </Dialog>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-2 px-3 py-2.5 sm:items-center sm:px-4">
          <label className="grid min-w-0 gap-1 text-xs font-semibold">
            Due date
            <input
              type="datetime-local"
              defaultValue={dueInputValue(report.dueAt)}
              key={report.dueAt}
              disabled={saving || deleting}
              onBlur={(event) => {
                const field = event.currentTarget
                const previous = dueInputValue(report.dueAt)
                if (field.value === previous) return
                const next = dueInputToIso(field.value)
                if (next) {
                  void save({ dueAt: next, acceptingResponses: true }).then((saved) => {
                    if (!saved) field.value = previous
                  })
                } else {
                  field.value = previous
                }
              }}
              className="min-h-10 w-full min-w-0 rounded-lg border border-sky-200 bg-white px-2 text-sm font-normal text-slate-800"
            />
          </label>
          <label className="flex min-h-10 items-center gap-2 text-xs font-semibold sm:pt-4 sm:text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-[#114257]"
              checked={pendingLeaderboard ?? report.showLeaderboard}
              disabled={saving || deleting}
              onChange={(event) => {
                const showLeaderboard = event.target.checked
                setPendingLeaderboard(showLeaderboard)
                void save({ showLeaderboard }).finally(() => setPendingLeaderboard(null))
              }}
            />
            Show challenge leaderboard to students
          </label>
        </div>
        {actionError && <p role="alert" className="px-3 py-2 text-sm text-red-700">{actionError}</p>}
      </section>

      <dl aria-label="Assignment overview" className={`${surfaceClass} grid grid-cols-4 divide-x divide-sky-100`}>
        <Stat label="Students finished" value={String(report.overview.finishedStudents)} />
        <Stat label="Class accuracy" value={report.overview.classAccuracy === null ? '—' : `${report.overview.classAccuracy}%`} />
        <Stat label="Answers" value={String(report.overview.totalAnswers)} />
        <Stat label="Wrong answers" value={String(report.overview.totalWrong)} />
      </dl>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className={sectionTitleClass}>Students</h2>
          <button type="button" className="rounded-lg px-2 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-50 hover:underline sm:text-sm" onClick={() => setSort(sort === 'accuracy' ? 'name' : 'accuracy')}>
            Sort by {sort === 'accuracy' ? 'name' : 'accuracy'}
          </button>
        </div>
        <div className={`${surfaceClass} overflow-hidden`}>
          <table aria-label="Student results" className="w-full table-fixed text-left text-xs sm:text-sm">
            <thead className="border-b border-sky-100 bg-sky-50 text-[11px] sm:text-xs">
              <tr>
                <th scope="col" className="px-3 py-2">Name</th>
                <th scope="col" className="w-[3.5rem] px-1 py-2 text-center sm:w-20">Best</th>
                <th scope="col" className="w-9 px-1 py-2 text-center sm:w-16">Tries</th>
                <th scope="col" className="w-12 px-1 py-2 text-center sm:w-20">Time</th>
                <th scope="col" className="w-10 px-1 py-2 text-center sm:w-20">
                  <span className="sm:hidden">Done</span><span className="hidden sm:inline">Finished</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {students.length === 0 && <tr><td colSpan={5} className="p-3 text-slate-600">No students have finished yet.</td></tr>}
              {students.map((student) => {
                const expanded = openStudent === student.studentName
                return (
                  <Fragment key={student.studentName}>
                    <tr className="hover:bg-sky-50/60 focus-within:bg-sky-50/60">
                      <th scope="row" className="p-0">
                        <button
                          type="button"
                          aria-expanded={expanded}
                          className="flex min-h-11 w-full items-center gap-1.5 rounded-md px-2 py-2 text-left font-semibold focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-sky-600 sm:px-3"
                          onClick={() => setOpenStudent(expanded ? null : student.studentName)}
                        >
                          <ChevronDown size={13} aria-hidden="true" className={`shrink-0 text-sky-700 ${expanded ? 'rotate-180' : ''}`} />
                          <span className="[overflow-wrap:anywhere]">{student.studentName}</span>
                        </button>
                      </th>
                      <td className="px-1 py-2 text-center"><ScorePill percent={student.bestPercentage} /></td>
                      <td className="px-1 py-2 text-center tabular-nums">{student.attemptCount}</td>
                      <td className="px-1 py-2 text-center tabular-nums">{formatClock(student.bestDurationMs)}</td>
                      <td className="px-1 py-2 text-center">
                        <Check size={16} aria-hidden="true" className="mx-auto text-emerald-700" />
                        <span className="sr-only">Finished</span>
                      </td>
                    </tr>
                    {expanded && (
                      <tr className="bg-sky-50/60">
                        <td colSpan={5} className="space-y-3 px-3 py-3 [overflow-wrap:anywhere]">
                          <div>
                            <p className="mb-1 font-semibold">Best try</p>
                            <ol className="flex list-none flex-wrap gap-1" aria-label="Answers in the best try">
                              {student.strip.map((right, index) => (
                                <li key={index} title={`Question ${index + 1}: ${right ? 'correct' : 'incorrect'}`} className={`grid h-5 w-5 place-items-center rounded-md ${right ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                                  {right ? <Check size={13} aria-hidden="true" /> : <X size={13} aria-hidden="true" />}
                                  <span className="sr-only">Question {index + 1}: {right ? 'correct' : 'incorrect'}</span>
                                </li>
                              ))}
                            </ol>
                          </div>
                          {student.tries.map((attempt) => (
                            <div key={attempt.id} className="border-t border-sky-100 pt-2">
                              <p className="flex flex-wrap items-center gap-2 font-semibold">
                                <ShortDate value={attempt.createdAt} /> <ScorePill percent={attempt.percentage} /> <span className="tabular-nums">{formatClock(attempt.durationMs)}</span>
                              </p>
                              {attempt.misses.length === 0 ? (
                                <p className="mt-1 text-slate-600">No misses.</p>
                              ) : (
                                <ul className="mt-1 space-y-1 text-slate-700">
                                  {attempt.misses.map((miss) => (
                                    <li key={`${attempt.id}-${miss.questionId}`}>
                                      {miss.questionText} — chose {miss.selectedAnswer || '—'}, right answer {miss.correctAnswer}
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ))}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className={`${sectionTitleClass} mb-2`}>Hardest questions</h2>
        <div className={`${surfaceClass} overflow-hidden`}>
          <table aria-label="Hardest questions" className="w-full table-fixed text-left text-xs sm:text-sm">
            <thead className="border-b border-sky-100 bg-sky-50 text-[11px] sm:text-xs">
              <tr>
                <th scope="col" className="px-3 py-2">Question</th>
                <th scope="col" className="w-14 px-1 py-2 text-center sm:w-24">Answered</th>
                <th scope="col" className="w-11 px-1 py-2 text-center sm:w-20">Wrong</th>
                <th scope="col" className="w-[3.75rem] px-1 py-2 text-center sm:w-24">Missed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.questions.length === 0 && <tr><td colSpan={4} className="p-3 text-slate-600">No answers to report yet.</td></tr>}
              {report.questions.map((question) => (
                <tr key={question.questionId}>
                  <th scope="row" className="px-3 py-2.5 font-medium [overflow-wrap:anywhere]">
                    {question.questionText}
                    {question.commonWrong && <span className="mt-0.5 block text-[11px] font-normal text-slate-600 sm:text-xs">Common miss: {question.commonWrong}</span>}
                  </th>
                  <td className="px-1 py-2.5 text-center tabular-nums">{question.answered}</td>
                  <td className="px-1 py-2.5 text-center tabular-nums">{question.wrong}</td>
                  <td className="px-1 py-2.5 text-center">
                    <ScorePill percent={100 - question.incorrectPercent} label={`${question.incorrectPercent}%`} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className={`${sectionTitleClass} mb-2`}>Challenge leaderboard</h2>
        {report.challenge.length === 0 ? (
          <p className="text-sm text-slate-500">No challenge runs yet.</p>
        ) : (
          <ol className={`${surfaceClass} divide-y divide-slate-100 px-3 text-sm`}>
            {report.challenge.map((row) => (
              <li key={`${row.rank}-${row.studentName}`} className="flex justify-between gap-2 py-2 [overflow-wrap:anywhere]">
                <span className="min-w-0">
                  {row.rank}. {row.studentName}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">
                  {row.reachedHundred ? `Mega Chad ${formatClock(row.timeToHundredMs)}` : `${row.correctCount} correct`}
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

function scoreTone(percent: number): 'good' | 'mid' | 'low' {
  if (percent >= 80) return 'good'
  if (percent >= 50) return 'mid'
  return 'low'
}

const TONE_CLASS = {
  good: 'border-emerald-300 bg-emerald-100 text-emerald-900',
  mid: 'border-amber-300 bg-amber-100 text-amber-900',
  low: 'border-rose-300 bg-rose-100 text-rose-900',
} as const

function ScorePill({ percent, label }: { percent: number; label?: string }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[11px] font-semibold leading-tight tabular-nums sm:px-2 sm:text-xs ${TONE_CLASS[scoreTone(percent)]}`}>
      {label ?? `${percent}%`}
    </span>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse justify-end gap-1 px-2 py-2.5 sm:px-4">
      <dt className="text-[11px] font-semibold leading-tight text-slate-600 sm:text-xs">{label}</dt>
      <dd className="grandstander break-words text-lg font-bold leading-none tabular-nums sm:text-2xl">{value}</dd>
    </div>
  )
}
