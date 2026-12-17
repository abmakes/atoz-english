'use client'

import { Suspense, useCallback, useEffect, useId, useLayoutEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import {
  ClipboardList,
  Clapperboard,
  Coins,
  FilePenLine,
  FileText,
  House,
  Images,
  LayoutGrid,
  ListChecks,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Smile,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import Navigation from './Navigation'
import PlaytozWaves from './PlaytozWaves'
import {
  TEACHER_NAV,
  TEACHER_NAV_STORAGE_KEY,
  resolveTeacherRoute,
  type TeacherNavId,
  type TeacherShellMode,
} from './teacher-routes'

const ICONS: Record<TeacherNavId, LucideIcon> = {
  home: House,
  create: Sparkles,
  tools: LayoutGrid,
  quizzes: ListChecks,
  drafts: FilePenLine,
  assignments: ClipboardList,
  worksheets: FileText,
  stories: Clapperboard,
  thoughts: Smile,
  images: Images,
  billing: Coins,
}

const PRINT_CSS = `
@media print {
  .teacher-shell-chrome { display: none !important; }
  html:has(.teacher-print-doc),
  body:has(.teacher-print-doc),
  .teacher-workspace.teacher-print-doc,
  .teacher-workspace.teacher-print-doc .teacher-shell-frame,
  .teacher-workspace.teacher-print-doc .teacher-shell-main {
    margin: 0 !important;
    padding: 0 !important;
    min-height: 0 !important;
    height: auto !important;
    max-height: none !important;
    overflow: visible !important;
    background: #fff !important;
  }
}
`

function TeacherSearch({ onSearch }: { onSearch: (search: string) => void }) {
  const params = useSearchParams()
  const search = params.toString()
  useLayoutEffect(() => {
    onSearch(search)
  }, [onSearch, search])
  return null
}

export default function TeacherWorkspace({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/'
  const [search, setSearch] = useState('')
  const onSearch = useCallback((value: string) => setSearch(value), [])
  const route = resolveTeacherRoute(pathname, search)
  const mode: TeacherShellMode = route.mode === 'public' ? 'workspace' : route.mode
  const railLocked = mode === 'editor'
  const [storedCollapsed, setStoredCollapsed] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const navId = useId()
  const rail = railLocked || storedCollapsed

  useEffect(() => {
    try {
      setStoredCollapsed(window.localStorage.getItem(TEACHER_NAV_STORAGE_KEY) === 'collapsed')
    } catch {
      /* Private mode can block storage; leave the sidebar expanded. */
    }
  }, [])

  useEffect(() => {
    setMenuOpen(false)
  }, [pathname, search])

  useEffect(() => {
    if (!menuOpen || window.matchMedia('(min-width: 1024px)').matches) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setMenuOpen(false)
    }
    const wide = window.matchMedia('(min-width: 1024px)')
    const closeOnDesktop = () => { if (wide.matches) setMenuOpen(false) }
    wide.addEventListener('change', closeOnDesktop)
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      wide.removeEventListener('change', closeOnDesktop)
      window.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const toggleCollapsed = useCallback(() => {
    setStoredCollapsed((current) => {
      const next = !current
      try {
        window.localStorage.setItem(TEACHER_NAV_STORAGE_KEY, next ? 'collapsed' : 'expanded')
      } catch {
        /* Keep the toggle usable when storage is blocked. */
      }
      return next
    })
  }, [])

  const groups = TEACHER_NAV.reduce<string[]>((names, item) => {
    if (!names.includes(item.group)) names.push(item.group)
    return names
  }, [])

  return (
    <div
      className={cn(
        'teacher-workspace relative min-h-screen text-slate-900 antialiased',
        route.printLayout && 'teacher-print-doc',
      )}
      data-shell={mode}
      data-print-layout={route.printLayout ? 'true' : 'false'}
      data-active={route.activeId ?? undefined}
    >
      <Suspense fallback={null}>
        <TeacherSearch onSearch={onSearch} />
      </Suspense>
      <style>{PRINT_CSS}</style>
      <div className="print:hidden">
        <PlaytozWaves />
      </div>
      <Navigation
        className="teacher-shell-chrome z-50 border-b border-slate-200"
        leading={(
          <button
            type="button"
            className="mr-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#114257] hover:bg-white/70 lg:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls={navId}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        )}
      />

      {menuOpen && (
        <button
          type="button"
          className="teacher-shell-chrome fixed inset-x-0 bottom-0 top-14 z-40 bg-slate-900/40 lg:hidden print:hidden"
          aria-label="Close menu"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <div className="teacher-shell-frame flex w-full items-start">
        <nav
          id={navId}
          aria-label="Teacher"
          className={cn(
            'teacher-shell-chrome fixed bottom-0 left-0 top-14 z-50 flex w-60 shrink-0 flex-col overflow-y-auto border-r border-slate-200 bg-white print:hidden',
            'lg:sticky lg:bottom-auto lg:top-14 lg:z-30 lg:h-[calc(100vh-3.5rem)]',
            !menuOpen && 'max-lg:hidden',
            rail ? 'lg:w-14' : 'lg:w-60',
          )}
        >
          <div className="flex flex-col gap-0.5 px-2 py-2">
            {groups.map((group) => (
              <div key={group}>
                <p className={cn('teacher-nav-group grandstander px-2 pb-1 pt-4 text-sm font-bold text-[#114257]', rail && 'lg:sr-only')}>
                  {group}
                </p>
                {TEACHER_NAV.filter((item) => item.group === group).map((item) => {
                  const Icon = ICONS[item.id]
                  const active = route.activeId === item.id
                  return (
                    <Link
                      key={item.id}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      title={item.label}
                      onClick={() => setMenuOpen(false)}
                      className={cn(
                        'teacher-nav-link flex items-center gap-3 rounded-lg px-2 py-2 text-sm font-semibold text-[#114257] hover:bg-[#e6f6ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#49C8FF]',
                        active && 'is-active bg-[#e0f2fe] text-[#114257]',
                        item.ai && 'is-ai',
                        rail && 'lg:justify-center lg:px-0',
                      )}
                    >
                      <Icon className={cn('h-5 w-5 shrink-0', item.ai && !active && 'text-violet-700')} aria-hidden="true" />
                      <span className={cn('truncate', rail && 'lg:sr-only')}>{item.label}</span>
                    </Link>
                  )
                })}
              </div>
            ))}
          </div>
          {!railLocked && (
            <div className="mt-auto hidden border-t border-slate-200 p-2 lg:block">
              <button
                type="button"
                className={cn(
                  'teacher-nav-collapse flex w-full items-center gap-3 rounded-lg px-2 py-2 text-sm font-semibold text-[#114257] hover:bg-[#e6f6ff]',
                  rail && 'justify-center px-0',
                )}
                aria-pressed={storedCollapsed}
                onClick={toggleCollapsed}
              >
                {storedCollapsed ? <PanelLeftOpen className="h-5 w-5 shrink-0" /> : <PanelLeftClose className="h-5 w-5 shrink-0" />}
                <span className={cn(rail && 'sr-only')}>{storedCollapsed ? 'Expand navigation' : 'Collapse navigation'}</span>
              </button>
            </div>
          )}
        </nav>
        <main inert={menuOpen} className="teacher-shell-main relative z-10 min-w-0 flex-1 p-0">{children}</main>
      </div>
    </div>
  )
}
