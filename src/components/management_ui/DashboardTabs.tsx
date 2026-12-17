'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { Bookmark, ClipboardList, FileCheck2, FilePenLine, Heart, House } from 'lucide-react'
import { dashboardHref, type DashboardView } from '@/components/management_ui/dashboard-home'

const sections = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'published', label: 'Published', icon: FileCheck2 },
  { id: 'drafts', label: 'Drafts', icon: FilePenLine },
  { id: 'liked', label: 'Liked', icon: Heart },
  { id: 'favorites', label: 'Favorites', icon: Bookmark },
  { id: 'assignments', label: 'Assignments', icon: ClipboardList },
] as const

type Counts = Record<'published' | 'drafts' | 'liked' | 'favorites', number | undefined>

export default function DashboardTabs({
  counts,
  loading = false,
  active = 'home',
  onSelect,
}: {
  counts?: Counts
  loading?: boolean
  active?: DashboardView
  onSelect?: (view: DashboardView) => void
}) {
  const activeRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const link = activeRef.current
    const scroller = link?.closest('nav')
    if (!link || !scroller) return
    const scrollerRect = scroller.getBoundingClientRect()
    const linkRect = link.getBoundingClientRect()
    if (linkRect.left < scrollerRect.left || linkRect.right > scrollerRect.right) {
      scroller.scrollLeft += linkRect.left - scrollerRect.left - 8
    }
  }, [active])

  return (
    <nav aria-label="Teacher dashboard sections" className="mb-5 overflow-x-auto">
      <div className="flex w-max min-w-full gap-1 rounded-xl border border-slate-200 bg-white p-1">
        {sections.map(({ id, label, icon: Icon }) => {
          const hasCount = id === 'published' || id === 'drafts' || id === 'liked' || id === 'favorites'
          const count = hasCount ? counts?.[id] : undefined
          const selected = active === id
          return (
            <Link
              key={id}
              href={dashboardHref(id)}
              ref={selected ? activeRef : undefined}
              scroll={false}
              aria-current={selected ? 'page' : undefined}
              aria-disabled={loading || undefined}
              tabIndex={loading ? -1 : undefined}
              onClick={(event) => {
                if (loading) {
                  event.preventDefault()
                  return
                }
                if (!onSelect) return
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
                event.preventDefault()
                onSelect(id)
              }}
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#49C8FF] ${
                loading ? 'pointer-events-none' : ''
              } ${selected ? 'bg-[#114257] text-white' : 'text-[#114257] hover:bg-[#e6f6ff]'}`}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{label}</span>
              {hasCount && (
                <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] tabular-nums ${selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'}`}>
                  {count ?? '–'}
                </span>
              )}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
