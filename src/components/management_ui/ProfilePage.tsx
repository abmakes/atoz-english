'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import QuizList from '@/components/management_ui/QuizList'
import ProfileQuizListSkeleton from '@/components/management_ui/ProfileQuizListSkeleton'
import type { Quiz } from '@/types'
import { getQuizStatistics } from '@/lib/quiz-statistics'
import { useIsClerkActive } from '@/components/auth/ClerkActiveProvider'
import { useUser } from '@clerk/nextjs'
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

type InitialTab = 'create' | 'published' | 'assignments'

/**
 * Profile shell — Published, Drafts, Liked, Favorites.
 * Quiz cards arrive with the page. Drafts stay on this device.
 */
function ProfileShell({
  displayName,
  imageUrl,
  initialLists,
  ready,
  initialTab,
}: {
  displayName: string
  imageUrl?: string
  initialLists: ProfileQuizLists
  ready: boolean
  initialTab: InitialTab
}) {
  const router = useRouter()
  const [owned, setOwned] = useState<Quiz[]>(initialLists.owned)
  const [favorites, setFavorites] = useState<Quiz[]>(initialLists.favorites)
  const [liked, setLiked] = useState<Quiz[]>(initialLists.liked)
  const [drafts, setDrafts] = useState<QuizDraftSnapshot[]>([])
  const [loadingRemote, setLoadingRemote] = useState(!ready)

  const refreshDrafts = useCallback(() => {
    setDrafts(listQuizDrafts().filter(draftHasContent))
  }, [])

  useEffect(() => {
    refreshDrafts()
  }, [refreshDrafts])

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

  const resumeDraft = (draft: QuizDraftSnapshot) => {
    if (draft.mode === 'edit' && draft.quizId) {
      router.push(`/quizzes/${draft.quizId}/edit`)
      return
    }
    router.push(`/create?draft=${encodeURIComponent(draft.id)}`)
  }

  const removeDraft = (id: string) => {
    deleteQuizDraft(id)
    refreshDrafts()
  }

  return (
    <div className="mx-auto w-full max-w-7xl px-2 pb-12 pt-6 sm:px-6">
      <header className="mb-7 flex items-start gap-4 sm:items-center">
        <div className="relative h-12 w-12 rounded-full overflow-hidden border-2 border-[#1E5167] bg-white shrink-0 sm:h-16 sm:w-16">
          {imageUrl ? (
            <Image src={imageUrl} alt="" fill className="object-cover" unoptimized />
          ) : (
            <div className="h-full w-full flex items-center justify-center text-2xl font-bold grandstander text-[#114257]">
              {displayName.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="grandstander text-3xl font-bold text-[#114257] sm:text-4xl">Teacher dashboard</h1>
          <p className="mt-1 truncate text-sm font-semibold text-slate-700">{displayName}</p>
        </div>
      </header>

      <Tabs key={initialTab} defaultValue={initialTab} className="w-full">
        <DashboardTabs counts={{
          published: loadingRemote ? undefined : owned.length,
          drafts: drafts.length,
          liked: loadingRemote ? undefined : liked.length,
          favorites: loadingRemote ? undefined : favorites.length,
        }} />

        <TabsContent value="create">
          <TeacherDashboardActions />
        </TabsContent>

        <TabsContent value="assignments">
          <h2 className="grandstander mb-3 text-2xl font-bold text-[#114257]">Assignments</h2>
          <AssignmentsPanel />
        </TabsContent>

        <TabsContent value="published">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="grandstander text-2xl font-bold text-[#114257]">Published quizzes</h2>
            {!loadingRemote && (
              <p className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700">
                <Heart size={15} className="text-rose-600" aria-hidden="true" />
                {totalLikesReceived} likes received
              </p>
            )}
          </div>
          {loadingRemote ? (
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
            <div className="text-center py-10 border-2 border-dashed border-[#1E5167] rounded-2xl">
              <p className="text-xl text-gray-500 mb-4 grandstander">
                You haven&apos;t published any quizzes yet.
              </p>
              <Link href="/create" passHref>
                <Button size="lg" className="grandstander">
                  Create Your First Quiz
                </Button>
              </Link>
            </div>
          )}
        </TabsContent>

        <TabsContent value="drafts">
          <h2 className="grandstander mb-3 text-2xl font-bold text-[#114257]">Drafts</h2>
          {drafts.length > 0 ? (
            <div className="grid gap-4">
              {drafts.map((draft) => (
                <div
                  key={draft.id}
                  className="bg-white border-2 border-[#1E5167] shadow-[4px_4px_0px_0px_#1E5167] rounded-xl p-4 flex flex-col gap-3"
                >
                  <div className="flex gap-3">
                    <div className="relative h-20 w-28 shrink-0 overflow-hidden rounded-lg border border-[#1E5167] bg-slate-100">
                      <Image
                        src={draft.quizSetup.coverImageUrl || '/images/placeholder.webp'}
                        alt=""
                        fill
                        className="object-cover"
                        unoptimized
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold grandstander text-[#114257] truncate">
                        {draft.quizSetup.title?.trim() || 'Untitled draft'}
                      </h3>
                      <p className="text-xs text-muted-foreground line-clamp-2 inclusive-sans mt-1">
                        {draft.quizSetup.description?.trim() || 'No description yet'}
                      </p>
                      <p className="text-xs text-[#114257] mt-2 font-semibold">
                        {draft.questions.length} question{draft.questions.length === 1 ? '' : 's'} ·{' '}
                        Step: {draft.creationStep} · Saved{' '}
                        {new Date(draft.updatedAt).toLocaleString()}
                      </p>
                      <p className="text-[11px] text-amber-700 mt-1">
                        Stored on this device only (not synced to the cloud yet).
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      className="text-sm grandstander flex items-center gap-1 font-semibold text-blue-700"
                      onClick={() => resumeDraft(draft)}
                    >
                      <FileEdit className="h-4 w-4" />
                      Resume
                    </button>
                    <button
                      type="button"
                      className="text-sm grandstander flex items-center gap-1 font-semibold text-red-700"
                      onClick={() => removeDraft(draft.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 border-2 border-dashed border-[#1E5167] rounded-2xl">
              <p className="text-xl text-gray-500 mb-2 grandstander">No drafts on this device.</p>
              <p className="text-sm text-muted-foreground mb-4 inclusive-sans px-4">
                Start creating a quiz — progress autosaves here so a failed publish won&apos;t wipe
                your work.
              </p>
              <Link href="/create" passHref>
                <Button size="lg" className="grandstander">
                  Start a quiz
                </Button>
              </Link>
            </div>
          )}
        </TabsContent>

        <TabsContent value="liked">
          <h2 className="grandstander mb-3 text-2xl font-bold text-[#114257]">Liked quizzes</h2>
          {loadingRemote ? (
            <ProfileQuizListSkeleton count={4} />
          ) : liked.length > 0 ? (
            <QuizList
              initialQuizzes={liked}
              mode="liked"
              onUnlike={(id) => setLiked((prev) => prev.filter((quiz) => quiz.id !== id))}
            />
          ) : (
            <div className="text-center py-10 border-2 border-dashed border-[#1E5167] rounded-2xl">
              <p className="text-xl text-gray-500 mb-4 grandstander">No liked quizzes yet.</p>
              <Link href="/games" passHref>
                <Button size="lg" variant="outline" className="grandstander border-2 border-[#1E5167]">
                  Browse Games
                </Button>
              </Link>
            </div>
          )}
        </TabsContent>

        <TabsContent value="favorites">
          <h2 className="grandstander mb-3 text-2xl font-bold text-[#114257]">Favorites</h2>
          {loadingRemote ? (
            <ProfileQuizListSkeleton count={4} />
          ) : favorites.length > 0 ? (
            <QuizList
              initialQuizzes={favorites}
              mode="favorited"
              onUnfavorite={(id) => setFavorites((prev) => prev.filter((quiz) => quiz.id !== id))}
            />
          ) : (
            <div className="text-center py-10 border-2 border-dashed border-[#1E5167] rounded-2xl">
              <p className="text-xl text-gray-500 mb-4 grandstander">No favorites yet.</p>
              <p className="text-sm text-muted-foreground mb-4">
                Browse the catalog and tap the bookmark icon to save quizzes here.
              </p>
              <Link href="/games" passHref>
                <Button size="lg" variant="outline" className="grandstander border-2 border-[#1E5167]">
                  Browse Games
                </Button>
              </Link>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

function ProfileWithClerk({
  initialLists,
  ready,
  initialTab,
}: {
  initialLists: ProfileQuizLists
  ready: boolean
  initialTab: InitialTab
}) {
  const { user } = useUser()
  const displayName =
    user?.fullName ||
    user?.username ||
    user?.primaryEmailAddress?.emailAddress ||
    'Your profile'
  return (
    <ProfileShell
      displayName={displayName}
      imageUrl={user?.imageUrl}
      initialLists={initialLists}
      ready={ready}
      initialTab={initialTab}
    />
  )
}

export default function ProfilePage({
  initialLists,
  ready,
  initialTab,
}: {
  initialLists: ProfileQuizLists
  ready: boolean
  initialTab: InitialTab
}) {
  const clerkActive = useIsClerkActive()

  if (clerkActive) {
    return <ProfileWithClerk initialLists={initialLists} ready={ready} initialTab={initialTab} />
  }

  return <ProfileShell displayName="Your profile" initialLists={initialLists} ready={ready} initialTab={initialTab} />
}
