'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { formatDue } from '@/lib/assignments/due'

interface AssignmentRow {
  id: string
  kind: 'quiz' | 'thoughts' | 'story'
  title: string
  assignedAt: string
  dueAt: string | null
  submissions: number
  href: string
}

const KIND_STYLE = {
  quiz: { label: 'Quiz', className: 'bg-sky-100 text-sky-900' },
  thoughts: { label: 'Thoughts', className: 'bg-violet-100 text-violet-900' },
  story: { label: 'Story', className: 'bg-emerald-100 text-emerald-900' },
} as const

const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

function AssignmentTime({ value }: { value: string | null }) {
  const date = value ? new Date(value) : null
  if (!value || !date || Number.isNaN(date.getTime())) {
    return <span className="text-slate-500" aria-label="No date set">—</span>
  }

  return (
    <time dateTime={value} title={formatDue(value)} className="block leading-tight">
      <span className="block font-medium text-[#114257]">{dateFormat.format(date)}</span>
      <span className="mt-0.5 block text-[11px] text-slate-600 sm:text-xs">{timeFormat.format(date)}</span>
    </time>
  )
}

export default function AssignmentsPanel() {
  const [rows, setRows] = useState<AssignmentRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch('/api/assignments', { cache: 'no-store' })
        const payload = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(payload?.error || 'Could not load assignments.')
        setRows(Array.isArray(payload.data) ? payload.data : [])
      } catch (reason: unknown) {
        setError(reason instanceof Error ? reason.message : 'Could not load assignments.')
        setRows([])
      }
    })()
  }, [])

  if (!rows) {
    return <p className="text-sm text-slate-500">Loading assignments…</p>
  }
  if (error) {
    return <p className="text-sm text-red-700">{error}</p>
  }
  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-[#1E5167] py-10 text-center">
        <p className="grandstander text-xl text-slate-500">No assignments yet.</p>
        <p className="mt-2 text-sm text-slate-500">
          Assign a multiple-choice quiz, or create a Thought or a story. They all show up here.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-sky-200 bg-white shadow-sm">
      <table aria-label="Assignments" className="w-full table-fixed text-left">
        <thead className="border-b border-sky-100 bg-sky-50 text-xs text-[#114257]">
          <tr>
            <th scope="col" className="px-3 py-3 font-semibold sm:px-4">Assignment</th>
            <th scope="col" className="w-[4.75rem] px-1 py-3 text-center font-semibold sm:w-28">
              <span className="sm:hidden">Submitted</span>
              <span className="hidden sm:inline">Submissions</span>
            </th>
            <th scope="col" className="w-24 px-2 py-3 font-semibold sm:w-32 sm:px-4 lg:w-40">Assigned</th>
            <th scope="col" className="hidden w-32 px-4 py-3 font-semibold sm:table-cell lg:w-40">Due</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((row) => {
            const kind = KIND_STYLE[row.kind]
            return (
              <tr key={`${row.kind}-${row.id}`} className="hover:bg-sky-50/60 focus-within:bg-sky-50/60">
                <th scope="row" className="p-0 font-normal">
                  <Link href={row.href} className="group flex min-h-14 flex-col items-start justify-center gap-1.5 rounded-lg px-3 py-3 text-[#114257] focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-sky-600 sm:px-4">
                    <span className="text-sm font-semibold leading-snug underline-offset-2 [overflow-wrap:anywhere] group-hover:underline">{row.title}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold leading-none ${kind.className}`}>
                      {kind.label}
                    </span>
                  </Link>
                </th>
                <td className="px-1 py-3 text-center">
                  <span className={`inline-flex min-w-6 justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${row.submissions > 0 ? 'bg-emerald-100 text-emerald-900' : 'bg-slate-100 text-slate-600'}`}>
                    {row.submissions}
                  </span>
                </td>
                <td className="px-2 py-3 text-xs sm:px-4 sm:text-sm">
                  <AssignmentTime value={row.assignedAt} />
                  {row.dueAt && (
                    <div className="mt-2 sm:hidden">
                      <span className="mb-0.5 block text-[10px] font-semibold text-slate-600">Due</span>
                      <AssignmentTime value={row.dueAt} />
                    </div>
                  )}
                </td>
                <td className="hidden px-4 py-3 text-sm sm:table-cell"><AssignmentTime value={row.dueAt} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
