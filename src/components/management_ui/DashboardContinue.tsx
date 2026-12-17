import Link from 'next/link'
import { FilePenLine, FileText } from 'lucide-react'
import {
  recentWorkItems,
  type ContinueDraft,
} from '@/components/management_ui/dashboard-home'

function formatUpdated(value: number): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}

export default function DashboardContinue({
  drafts,
  sheets,
  status,
  onOpenDrafts,
}: {
  drafts: ContinueDraft[]
  sheets: unknown
  status: 'loading' | 'ready' | 'error'
  onOpenDrafts: () => void
}) {
  const items = recentWorkItems(status === 'ready' ? sheets : [], drafts, 6)
  const showEmpty = items.length === 0 && status === 'ready'

  return (
    <section aria-labelledby="continue-working" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 id="continue-working" className="text-base font-semibold text-slate-900">Continue working</h2>
      <p className="mt-1 text-sm text-slate-600">Saved worksheets, plus quiz drafts kept on this device.</p>

      {status === 'loading' && (
        <p className="mt-3 text-sm text-slate-600" role="status">Loading saved worksheets…</p>
      )}
      {status === 'error' && (
        <p className="mt-3 text-sm text-rose-700" role="status">Saved worksheets could not be loaded.</p>
      )}

      {showEmpty && (
        <p className="mt-4 rounded-lg border border-dashed border-slate-200 px-3 py-6 text-center text-sm text-slate-600">
          Nothing to continue yet. A saved worksheet or a quiz draft will show up here.
        </p>
      )}

      {items.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {items.map((item) => {
            const updated = formatUpdated(item.updatedAt)
            const Icon = item.kind === 'worksheet' ? FileText : FilePenLine
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  className="flex min-h-11 items-center gap-3 rounded-[10px] border border-slate-200 px-3 py-2 hover:border-[#49C8FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#49C8FF]"
                >
                  <Icon size={16} className={`shrink-0 ${item.kind === 'worksheet' ? 'text-violet-700' : 'text-[#114257]'}`} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-slate-900">{item.title}</span>
                    <span className="block truncate text-xs text-slate-500">{item.detail}</span>
                  </span>
                  {updated && (
                    <time dateTime={new Date(item.updatedAt).toISOString()} className="shrink-0 text-xs text-slate-500">
                      {updated}
                    </time>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200 pt-3 text-sm font-medium">
        <Link
          href="/quizzes?tab=drafts"
          scroll={false}
          className="text-slate-900 hover:text-[#2DA4D8]"
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
            event.preventDefault()
            onOpenDrafts()
          }}
        >
          All drafts
        </Link>
        <Link href="/tools/worksheet#saved-worksheets" className="text-slate-900 hover:text-[#2DA4D8]">
          Saved worksheets
        </Link>
      </div>
    </section>
  )
}
