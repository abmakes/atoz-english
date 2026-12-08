'use client'

import { Bookmark, ClipboardList, FileCheck2, FilePenLine, Heart, Plus } from 'lucide-react'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'

const sections = [
  { id: 'create', label: 'Create', icon: Plus },
  { id: 'published', label: 'Published', icon: FileCheck2 },
  { id: 'drafts', label: 'Drafts', icon: FilePenLine },
  { id: 'liked', label: 'Liked', icon: Heart },
  { id: 'favorites', label: 'Favorites', icon: Bookmark },
  { id: 'assignments', label: 'Assignments', icon: ClipboardList },
] as const

type Counts = Record<'published' | 'drafts' | 'liked' | 'favorites', number | undefined>

export default function DashboardTabs({ counts, loading = false }: { counts?: Counts; loading?: boolean }) {
  return (
    <TabsList
      aria-label="Teacher dashboard sections"
      className="mb-5 grid h-auto w-full grid-cols-3 items-stretch gap-1.5 rounded-2xl border border-sky-200 bg-white/90 p-1.5 shadow-sm sm:grid-cols-6"
    >
      {sections.map(({ id, label, icon: Icon }) => {
        const hasCount = id !== 'create' && id !== 'assignments'
        const count = hasCount ? counts?.[id] : undefined
        return (
          <TabsTrigger
            key={id}
            value={id}
            disabled={loading}
            className="group min-h-14 flex-col gap-1 rounded-xl border border-slate-200 bg-white px-1 py-2 text-xs font-semibold text-[#114257] hover:border-sky-400 hover:bg-sky-50 focus-visible:ring-sky-600 disabled:opacity-100 data-[state=active]:border-[#114257] data-[state=active]:bg-[#114257] data-[state=active]:text-white sm:text-sm"
          >
            <span className="inline-flex min-h-5 items-center gap-1.5">
              <Icon size={16} aria-hidden="true" />
              {hasCount && (
                <span className="min-w-5 rounded-full bg-sky-100 px-1.5 py-0.5 text-center text-[11px] leading-none tabular-nums text-[#114257] group-data-[state=active]:bg-white/20 group-data-[state=active]:text-white">
                  {count ?? <span aria-hidden="true">–</span>}
                </span>
              )}
            </span>
            <span>{label}</span>
          </TabsTrigger>
        )
      })}
    </TabsList>
  )
}
