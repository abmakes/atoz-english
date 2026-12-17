'use client'

import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import QuizList from '@/components/management_ui/QuizList'
import ProfileQuizListSkeleton from '@/components/management_ui/ProfileQuizListSkeleton'
import type { Quiz } from '@/types'
import { getQuizStatistics } from '@/lib/quiz-statistics'
import {
  emptyProfileQuizLists,
  type ProfileQuizLists,
} from '@/lib/profile-quiz-card'
import {
  deleteQuizDraft,
  draftHasContent,
  listQuizDrafts,
  type QuizDraftSnapshot,
} from '@/lib/quiz-draft-storage'
import { FileEdit, Heart, Trash2 } from 'lucide-react'
import AssignmentsPanel from '@/components/management_ui/AssignmentsPanel'
import TeacherDashboardActions from '@/components/management_ui/TeacherDashboardActions'
import DashboardTabs from '@/components/management_ui/DashboardTabs'
import { WorkspaceTitle } from '@/components/workspace'
import DashboardContinue from '@/components/management_ui/DashboardContinue'
import {
  dashboardHref,
  dashboardViewFromTab,
  quizDraftHref,
  type ContinueDraft,
  type DashboardView,
} from '@/components/management_ui/dashboard-home'

const titles: Record<DashboardView, string> = {
  home: 'Teacher dashboard',
  published: 'Published quizzes',
  drafts: 'Drafts',
  liked: 'Liked quizzes',
  favorites: 'Favorites',
  assignments: 'Assignments',
}

const primaryLink =
  'inline-flex h-10 items-center rounded-lg bg-[#114257] px-4 text-sm font-semibold text-white hover:bg-[#0c3344] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#49C8FF]'
const quietLink =
  'inline-flex h-10 items-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-semibold text-[#114257] hover:border-[#49C8FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#49C8FF]'

function EmptyState({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center">
      <p className="text-base font-medium text-slate-900">{title}</p>
      {body && <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

function ProfileShell({
  initialLists,
  ready,
  initialTab,
  worksheetsEnabled,
}: {
  initialLists: ProfileQuizLists
  ready: boolean
  initialTab: DashboardView
  worksheetsEnabled: boolean
}) {
  const router = useRouter()
  const [view, setView] = useState<DashboardView>(initialTab)
  const [owned, setOwned] = useState<Quiz[]>(initialLists.owned)
  const [favorites, setFavorites] = useState<Quiz[]>(initialLists.favorites)
  const [liked, setLiked] = useState<Quiz[]>(initialLists.liked)
  const [drafts, setDrafts] = useState<QuizDraftSnapshot[]>([])
  const [loadingRemote, setLoadingRemote] = useState(!ready)
  const [sheets, setSheets] = useState<unknown>([])
  const [worksheetStatus, setWorksheetStatus] = useState<'loading' | 'ready' | 'error'>(worksheetsEnabled ? 'loading' : 'ready')

  const refreshDrafts = useCallback(() => {
    setDrafts(listQuizDrafts().filter(draftHasContent))
  }, [])

  const openView = useCallback((next: DashboardView) => {
    const href = dashboardHref(next)
    const current = new URL(window.location.href)
    const target = new URL(href, window.location.origin)
    if (current.pathname !== target.pathname || current.search !== target.search) {
      window.history.pushState(null, '', href)
    }
    setView(next)
  }, [])

  useEffect(() => {
    refreshDrafts()
  }, [refreshDrafts])

  useEffect(() => {
    const read = () => dashboardViewFromTab(new URLSearchParams(window.location.search).get('tab'))
    setView((current) => {
      const next = read()
      return next === current ? current : next
    })
    const onPop = () => setView(read())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [initialTab])

  useEffect(() => {
    if (!worksheetsEnabled) {
      setSheets([])
      setWorksheetStatus('ready')
      return
    }
    const controller = new AbortController()
    void (async () => {
      try {
        const response = await fetch('/api/tools/worksheets', {
          signal: controller.signal,
          cache: 'no-store',
        })
        if (response.status === 401 || response.status === 403) {
          if (!controller.signal.aborted) {
            setSheets([])
            setWorksheetStatus('ready')
          }
          return
        }
        if (!response.ok) throw new Error('Could not load worksheets.')
        const body = await response.json() as { sheets?: unknown }
        if (controller.signal.aborted) return
        setSheets(Array.isArray(body.sheets) ? body.sheets : [])
        setWorksheetStatus('ready')
      } catch (error) {
        if (controller.signal.aborted) return
        console.error('Failed to load recent worksheets:', error)
        setWorksheetStatus('error')
      }
    })()
    return () => controller.abort()
  }, [worksheetsEnabled])

  useEffect(() => {
    if (ready) {
      setOwned(initialLists.owned)
      setFavorites(initialLists.favorites)
      setLiked(initialLists.liked)
      setLoadingRemote(false)
      return
    }
    let cancelled = false
    void (async () => {
      try {
        const response = await fetch('/api/profile/quizzes', { cache: 'no-store' })
        const payload = await response.json().catch(() => ({}))
        const lists = payload?.data ?? emptyProfileQuizLists()
        if (cancelled) return
        setOwned(Array.isArray(lists.owned) ? lists.owned : [])
        setFavorites(Array.isArray(lists.favorites) ? lists.favorites : [])
        setLiked(Array.isArray(lists.liked) ? lists.liked : [])
      } catch (error) {
        console.error('Failed to load profile quizzes:', error)
        if (!cancelled) {
          setOwned([])
          setFavorites([])
          setLiked([])
        }
      } finally {
        if (!cancelled) setLoadingRemote(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [ready, initialLists])

  const totalLikesReceived = useMemo(
    () => owned.reduce((sum, quiz) => sum + getQuizStatistics(quiz.statistics).likes, 0),
    [owned]
  )

  const continueDrafts = useMemo<ContinueDraft[]>(
    () => drafts.map((draft) => ({
      id: draft.id,
      mode: draft.mode,
      quizId: draft.quizId,
      updatedAt: draft.updatedAt,
      title: draft.quizSetup.title,
      questionCount: draft.questions.length,
    })),
    [drafts]
  )

  const resumeDraft = (draft: QuizDraftSnapshot) => {
    router.push(quizDraftHref(draft))
  }

  const removeDraft = (id: string) => {
    deleteQuizDraft(id)
    refreshDrafts()
  }

  return (
    <div className="text-[#114257]">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <WorkspaceTitle lede={view === 'home' ? 'Start a new activity or continue where you left off.' : undefined}>
            {titles[view]}
          </WorkspaceTitle>
          {view === 'published' && !loadingRemote && (
            <p className="inline-flex items-center gap-1.5 text-sm text-slate-600">
              <Heart size={15} className="text-rose-600" aria-hidden="true" />
              {totalLikesReceived} likes received
            </p>
          )}
        </header>

        <DashboardTabs
          active={view}
          onSelect={openView}
          counts={{
            published: loadingRemote ? undefined : owned.length,
            drafts: drafts.length,
            liked: loadingRemote ? undefined : liked.length,
            favorites: loadingRemote ? undefined : favorites.length,
          }}
        />

        {view === 'home' && (
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <TeacherDashboardActions />
            <DashboardContinue
              drafts={continueDrafts}
              sheets={sheets}
              status={worksheetStatus}
              onOpenDrafts={() => openView('drafts')}
            />
          </div>
        )}

        {view === 'assignments' && <AssignmentsPanel />}

        {view === 'published' && (
          loadingRemote ? (
            <ProfileQuizListSkeleton count={4} />
          ) : owned.length > 0 ? (
            <QuizList
              initialQuizzes={owned}
              mode="owned"
              onDelete={(id) => {
                setOwned((prev) => prev.filter((quiz) => quiz.id !== id))
                setLiked((prev) => prev.filter((quiz) => quiz.id !== id))
                setFavorites((prev) => prev.filter((quiz) => quiz.id !== id))
              }}
            />
          ) : (
            <EmptyState
              title="You haven't published any quizzes yet."
              action={<Link href="/create" className={primaryLink}>Create Your First Quiz</Link>}
            />
          )
        )}

        {view === 'drafts' && (
          drafts.length > 0 ? (
            <div className="grid gap-3">
              {drafts.map((draft) => {
                const title = draft.quizSetup.title?.trim() || 'Untitled draft'
                return (
                  <article key={draft.id} className="rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex gap-3">
                      <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                        <Image
                          src={draft.quizSetup.coverImageUrl || '/images/placeholder.webp'}
                          alt=""
                          fill
                          className="object-cover"
                          unoptimized
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-base font-semibold text-slate-900">{title}</h2>
                        <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                          {draft.quizSetup.description?.trim() || 'No description yet'}
                        </p>
                        <p className="mt-2 text-xs text-slate-600">
                          {draft.questions.length} question{draft.questions.length === 1 ? '' : 's'} · Step: {draft.creationStep} · Saved{' '}
                          {new Date(draft.updatedAt).toLocaleString()}
                        </p>
                        <p className="mt-1 text-xs text-amber-800">Stored on this device only (not synced to the cloud yet).</p>
                      </div>
                    </div>
                    <div className="mt-3 flex justify-end gap-4">
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-sm font-semibold text-[#114257]"
                        onClick={() => resumeDraft(draft)}
                      >
                        <FileEdit className="h-4 w-4" aria-hidden="true" />
                        Resume
                      </button>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 text-sm font-semibold text-rose-700"
                        onClick={() => removeDraft(draft.id)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        Delete
                      </button>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <EmptyState
              title="No drafts on this device."
              body="Start creating a quiz — progress autosaves here so a failed publish won't wipe your work."
              action={<Link href="/create" className={primaryLink}>Start a quiz</Link>}
            />
          )
        )}

        {view === 'liked' && (
          loadingRemote ? (
            <ProfileQuizListSkeleton count={4} />
          ) : liked.length > 0 ? (
            <QuizList
              initialQuizzes={liked}
              mode="liked"
              onUnlike={(id) => setLiked((prev) => prev.filter((quiz) => quiz.id !== id))}
            />
          ) : (
            <EmptyState
              title="No liked quizzes yet."
              action={<Link href="/games" className={quietLink}>Browse Games</Link>}
            />
          )
        )}

        {view === 'favorites' && (
          loadingRemote ? (
            <ProfileQuizListSkeleton count={4} />
          ) : favorites.length > 0 ? (
            <QuizList
              initialQuizzes={favorites}
              mode="favorited"
              onUnfavorite={(id) => setFavorites((prev) => prev.filter((quiz) => quiz.id !== id))}
            />
          ) : (
            <EmptyState
              title="No favorites yet."
              body="Browse the catalog and tap the bookmark icon to save quizzes here."
              action={<Link href="/games" className={quietLink}>Browse Games</Link>}
            />
          )
        )}
      </div>
    </div>
  )
}

export default function ProfilePage({
  initialLists,
  ready,
  initialTab,
  worksheetsEnabled,
}: {
  initialLists: ProfileQuizLists
  ready: boolean
  initialTab: DashboardView
  worksheetsEnabled: boolean
}) {
  return (
    <ProfileShell
      initialLists={initialLists}
      ready={ready}
      initialTab={initialTab}
      worksheetsEnabled={worksheetsEnabled}
    />
  )
}
