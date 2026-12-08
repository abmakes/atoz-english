'use client';

import Link from 'next/link';
import Image from 'next/image';
import { Heart, Play, Bookmark, SlidersHorizontal, X as XIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { QuizListItem } from '@/types/gameTypes';
import type { QuizSort } from '@/lib/schemas';
import { useState, useEffect, useMemo, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { useGameStore } from '@/stores/useGameStore';
import { TagDrawer } from '@/components/management_ui/TagDrawer';
import { ALL_TAG_CATEGORIES } from '@/lib/tags';
import { discoveryTagMatches } from '@/lib/taxonomy/quiz-taxonomy';
import QuizCatalogSkeleton from '@/components/management_ui/QuizCatalogSkeleton';
import { toast } from 'sonner';
import { useIsClerkActive } from '@/components/auth/ClerkActiveProvider';
import { useAuth } from '@clerk/nextjs';
import { CATALOG_PLACEHOLDER_IMAGE } from '@/lib/quiz-catalog-card';
import { sortByStatistics } from '@/lib/quiz-statistics';

async function fetchCatalogData<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`Catalog request failed (${response.status})`);
  return (await response.json()).data;
}

function quizQuestionCount(quiz: QuizListItem): number {
  if (typeof quiz.questionCount === 'number') return quiz.questionCount;
  return quiz.questions?.length ?? 0;
}

const HOVER_FLIP_MEDIA = '(hover: hover) and (pointer: fine)';

function useFinePointerHover() {
  const [fineHover, setFineHover] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(HOVER_FLIP_MEDIA);
    const sync = () => setFineHover(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  return fineHover;
}

export default function GamesCatalog({
  initialQuizzes,
}: {
  initialQuizzes: QuizListItem[] | null;
}) {
  const clerkActive = useIsClerkActive();
  if (clerkActive) {
    return <GamesPageWithAuth initialQuizzes={initialQuizzes} />;
  }
  return (
    <GamesPageContent
      initialQuizzes={initialQuizzes}
      authLoaded
    />
  );
}

function GamesPageWithAuth({ initialQuizzes }: { initialQuizzes: QuizListItem[] | null }) {
  const { userId, isLoaded } = useAuth();
  return (
    <GamesPageContent
      initialQuizzes={initialQuizzes}
      userId={userId}
      authLoaded={isLoaded}
    />
  );
}

function GamesPageContent({
  initialQuizzes,
  userId,
  authLoaded,
}: {
  initialQuizzes: QuizListItem[] | null;
  userId?: string | null;
  authLoaded: boolean;
}) {
  const [allQuizzes, setAllQuizzes] = useState<QuizListItem[]>(initialQuizzes ?? []);
  const [searchTerm, setSearchTerm] = useState('');
  const [isLoading, setIsLoading] = useState(initialQuizzes === null);
  const [loadedEngagementUser, setLoadedEngagementUser] = useState<string>();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [sort, setSort] = useState<QuizSort>('newest');
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());
  const [navigatingQuizId, setNavigatingQuizId] = useState<string | null>(null);
  const [isNavigating, startNavigation] = useTransition();
  const [flippedQuizId, setFlippedQuizId] = useState<string | null>(null);
  const fineHover = useFinePointerHover();
  const router = useRouter();
  const setQuizzes = useGameStore((state) => state.setQuizzes);
  const isSignedIn = Boolean(userId);
  const engagementReady = isSignedIn && loadedEngagementUser === userId;

  useEffect(() => {
    if (!initialQuizzes) return;
    setAllQuizzes(initialQuizzes);
    setQuizzes(initialQuizzes);
  }, [initialQuizzes, setQuizzes]);

  useEffect(() => {
    if (!authLoaded) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoadedEngagementUser(undefined);

    async function load() {
      let cards = initialQuizzes;
      try {
        if (cards === null) {
          setIsLoading(true);
          cards = await fetchCatalogData<QuizListItem[]>('/api/quizzes', signal);
          if (!signal.aborted) {
            setAllQuizzes(cards);
            setQuizzes(cards);
          }
          return;
        }
        if (userId && cards.length > 0) {
          const { likedIds, favoriteIds } = await fetchCatalogData<{
            likedIds: string[];
            favoriteIds: string[];
          }>('/api/quizzes/engagement', signal);
          if (signal.aborted) return;
          const liked = new Set(likedIds);
          const favorited = new Set(favoriteIds);
          setAllQuizzes((quizzes) => quizzes.map((quiz) => ({
            ...quiz,
            likedByMe: liked.has(quiz.id),
            favoritedByMe: favorited.has(quiz.id),
          })));
        }
      } catch (error) {
        if (signal.aborted) return;
        console.error('Failed to load catalog data:', error);
        setAllQuizzes((quizzes) => quizzes.map((quiz) => ({
          ...quiz,
          likedByMe: false,
          favoritedByMe: false,
        })));
      } finally {
        if (!signal.aborted) {
          setLoadedEngagementUser(userId ?? undefined);
          setIsLoading(false);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [authLoaded, userId, initialQuizzes, setQuizzes]);

  const handleTagToggle = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSelectedTagsChange = (tags: string[]) => {
    setSelectedTags(tags);
  };

  const updateQuizLocal = (quizId: string, patch: Partial<QuizListItem>) => {
    setAllQuizzes((prev) =>
      prev.map((q) => (q.id === quizId ? { ...q, ...patch, statistics: { ...q.statistics, ...patch.statistics } } : q))
    );
  };

  const requireSignIn = () => {
    toast.message('Sign in required', {
      description: 'Please sign in to like or favorite quizzes.',
    });
  };

  const toggleLike = async (e: React.MouseEvent, quiz: QuizListItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isSignedIn) {
      requireSignIn();
      return;
    }
    if (pendingIds.has(quiz.id)) return;

    const prevLiked = !!quiz.likedByMe;
    const prevLikes = quiz.statistics?.likes ?? 0;
    updateQuizLocal(quiz.id, {
      likedByMe: !prevLiked,
      statistics: {
        ...quiz.statistics,
        likes: Math.max(0, prevLikes + (prevLiked ? -1 : 1)),
        favoritesCount: quiz.statistics?.favoritesCount ?? 0,
        playsCount: quiz.statistics?.playsCount ?? 0,
      },
    });
    setPendingIds((s) => new Set(s).add(quiz.id));

    try {
      const res = await fetch(`/api/quizzes/${quiz.id}/like`, { method: 'POST' });
      if (res.status === 401) {
        updateQuizLocal(quiz.id, {
          likedByMe: prevLiked,
          statistics: { ...quiz.statistics, likes: prevLikes, favoritesCount: quiz.statistics?.favoritesCount ?? 0, playsCount: quiz.statistics?.playsCount ?? 0 },
        });
        requireSignIn();
        return;
      }
      if (!res.ok) throw new Error('Failed to toggle like');
      const body = await res.json();
      updateQuizLocal(quiz.id, {
        likedByMe: body.data.liked,
        statistics: {
          ...quiz.statistics,
          likes: body.data.likes,
          favoritesCount: quiz.statistics?.favoritesCount ?? 0,
          playsCount: quiz.statistics?.playsCount ?? 0,
        },
      });
    } catch {
      updateQuizLocal(quiz.id, {
        likedByMe: prevLiked,
        statistics: { ...quiz.statistics, likes: prevLikes, favoritesCount: quiz.statistics?.favoritesCount ?? 0, playsCount: quiz.statistics?.playsCount ?? 0 },
      });
      toast.error('Could not update like');
    } finally {
      setPendingIds((s) => {
        const next = new Set(s);
        next.delete(quiz.id);
        return next;
      });
    }
  };

  const toggleFavorite = async (e: React.MouseEvent, quiz: QuizListItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isSignedIn) {
      requireSignIn();
      return;
    }
    if (pendingIds.has(`fav-${quiz.id}`)) return;

    const prevFav = !!quiz.favoritedByMe;
    const prevCount = quiz.statistics?.favoritesCount ?? 0;
    updateQuizLocal(quiz.id, {
      favoritedByMe: !prevFav,
      statistics: {
        ...quiz.statistics,
        likes: quiz.statistics?.likes ?? 0,
        playsCount: quiz.statistics?.playsCount ?? 0,
        favoritesCount: Math.max(0, prevCount + (prevFav ? -1 : 1)),
      },
    });
    setPendingIds((s) => new Set(s).add(`fav-${quiz.id}`));

    try {
      const res = await fetch(`/api/quizzes/${quiz.id}/favorite`, { method: 'POST' });
      if (res.status === 401) {
        updateQuizLocal(quiz.id, {
          favoritedByMe: prevFav,
          statistics: { ...quiz.statistics, likes: quiz.statistics?.likes ?? 0, playsCount: quiz.statistics?.playsCount ?? 0, favoritesCount: prevCount },
        });
        requireSignIn();
        return;
      }
      if (!res.ok) throw new Error('Failed to toggle favorite');
      const body = await res.json();
      updateQuizLocal(quiz.id, {
        favoritedByMe: body.data.favorited,
        statistics: {
          ...quiz.statistics,
          likes: quiz.statistics?.likes ?? 0,
          playsCount: quiz.statistics?.playsCount ?? 0,
          favoritesCount: body.data.favoritesCount,
        },
      });
    } catch {
      updateQuizLocal(quiz.id, {
        favoritedByMe: prevFav,
        statistics: { ...quiz.statistics, likes: quiz.statistics?.likes ?? 0, playsCount: quiz.statistics?.playsCount ?? 0, favoritesCount: prevCount },
      });
      toast.error('Could not update favorite');
    } finally {
      setPendingIds((s) => {
        const next = new Set(s);
        next.delete(`fav-${quiz.id}`);
        return next;
      });
    }
  };

  const sortedQuizzes = useMemo(
    () => sort === 'newest' ? allQuizzes : sortByStatistics(allQuizzes, sort),
    [allQuizzes, sort]
  );

  const filteredQuizzes = useMemo(() => {
    let quizzesToFilter = sortedQuizzes;
    if (selectedTags.length > 0) {
      quizzesToFilter = quizzesToFilter.filter((quiz) =>
        selectedTags.every((selectedTag) =>
          discoveryTagMatches(quiz.tags ?? [], selectedTag)
        )
      );
    }

    if (!searchTerm) return quizzesToFilter;

    const term = searchTerm.toLowerCase();
    return quizzesToFilter.filter((quiz) => {
      const titleMatch = quiz.title.toLowerCase().includes(term);
      const descriptionMatch = quiz.description
        ? quiz.description.toLowerCase().includes(term)
        : false;
      const searchTagMatch = quiz.tags?.some((tag) => tag.toLowerCase().includes(term)) ?? false;
      return titleMatch || descriptionMatch || searchTagMatch;
    });
  }, [sortedQuizzes, searchTerm, selectedTags]);

  useEffect(() => {
    setFlippedQuizId(null);
  }, [searchTerm, selectedTags, sort]);

  const openQuiz = (quizId: string) => {
    setNavigatingQuizId(quizId);
    startNavigation(() => router.push(`/games/${quizId}`));
  };

  const catalogEmpty = !isLoading && (!allQuizzes || allQuizzes.length === 0);
  const showSkeleton = isLoading && allQuizzes.length === 0;

  return (
    <div className="min-h-screen max-w-[1500px] mx-auto text-[#114257] px-4 sm:px-6 lg:px-8 flex flex-col items-center">
      <div className="x-auto flex flex-col items-center w-full">
        {catalogEmpty && (
          <div className="w-full max-w-[1100px] py-8 text-center">
            <h1 className="mb-2 text-2xl font-bold grandstander text-[--secondary]">
              No quizzes available.
            </h1>
            <p className="text-muted-foreground">Please try again later or create a new quiz.</p>
          </div>
        )}
        <div className="sticky top-14 z-20 flex w-full max-w-[900px] p-2 border-2 shadow-solid bg-white border-[#1E5167] rounded-full mt-4 mb-4 items-center gap-2">
          {selectedTags.length > 0 && (
            <div className="flex flex-shrink-0 flex-wrap gap-1 p-2 pl-1 max-w-[250px] overflow-x-auto scrollbar-thin">
              {selectedTags.map((tag) => (
                <Badge
                  key={tag}
                  variant="outline"
                  onClick={() => handleTagToggle(tag)}
                  className="text-xs pt-1 bg-white text-[--text-color] border-[--primary-accent] shadow-[3px_3px_0px_0px_var(--primary-accent-hover)] cursor-pointer"
                >
                  {tag} <XIcon size={12} className="ml-1 stroke-[--text-color]" />
                </Badge>
              ))}
            </div>
          )}

          <div className="relative flex-grow flex items-center">
            <Input
              type="text"
              placeholder="Search quizzes..."
              className={`border-none rounded-full flex-grow bg-white focus:ring-0 ${searchTerm ? 'pr-8' : ''}`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            {searchTerm && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setSearchTerm('')}
                className="absolute right-1 top-1/2 transform -translate-y-1/2 h-7 w-7 text-gray-500 hover:text-gray-700 rounded-full p-1"
              >
                <XIcon size={16} />
              </Button>
            )}
          </div>

          <Select value={sort} onValueChange={(v) => setSort(v as QuizSort)}>
            <SelectTrigger className="w-[150px] shrink-0 rounded-full border-[#1E5167] h-9 bg-white text-[#114257]">
              <SelectValue placeholder="Sort" />
            </SelectTrigger>
            <SelectContent className="bg-white text-[#114257] border-[#1E5167] shadow-md">
              <SelectItem value="newest" className="focus:bg-[#e8f8ff] focus:text-[#114257]">
                Newest
              </SelectItem>
              <SelectItem value="likes" className="focus:bg-[#e8f8ff] focus:text-[#114257]">
                Most liked
              </SelectItem>
              <SelectItem value="plays" className="focus:bg-[#e8f8ff] focus:text-[#114257]">
                Most played
              </SelectItem>
              <SelectItem value="favorites" className="focus:bg-[#e8f8ff] focus:text-[#114257]">
                Most favorited
              </SelectItem>
            </SelectContent>
          </Select>

          <TagDrawer
            allTags={ALL_TAG_CATEGORIES}
            selectedTags={selectedTags}
            onTagToggle={handleTagToggle}
            onSelectedTagsChange={handleSelectedTagsChange}
            triggerElement={
              <Button
                variant="ghost"
                size="icon"
                className="p-2 text-[#1E5167] hover:bg-gray-200 rounded-full flex-shrink-0"
              >
                <SlidersHorizontal size={20} />
              </Button>
            }
            title="Filter by Tags"
            description="Select tags to narrow down your quiz results."
          />
        </div>

        {!isSignedIn && (
          <p className="text-sm text-muted-foreground mb-4">
            Sign in to like and favorite quizzes.
          </p>
        )}

        {showSkeleton ? (
          <QuizCatalogSkeleton count={8} />
        ) : (
          <>
            {filteredQuizzes.length === 0 && !isLoading && (
              <div className="text-center py-10">
                <p className="text-xl text-gray-500 mb-4">
                  No quizzes match your search or selected tags.
                </p>
              </div>
            )}

            <div className="relative w-full">
              <div className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {filteredQuizzes.map((quiz, index) => {
                  const opening = isNavigating && navigatingQuizId === quiz.id;
                  const isFlipped = flippedQuizId === quiz.id;
                  const quizHref = `/games/${quiz.id}`;
                  const liked = engagementReady && quiz.likedByMe;
                  const favorited = engagementReady && quiz.favoritedByMe;
                  return (
                  <article
                    className={`block group cursor-pointer relative ${
                      opening ? 'opacity-70 pointer-events-none' : ''
                    }`}
                    key={quiz.id}
                    onClick={() => {
                      if (opening) return;
                      if (fineHover) {
                        openQuiz(quiz.id);
                        return;
                      }
                      setFlippedQuizId((current) => (current === quiz.id ? null : quiz.id));
                    }}
                    onMouseEnter={() => {
                      if (fineHover) router.prefetch(quizHref);
                    }}
                    onFocus={(event) => {
                      if (event.currentTarget === event.target) router.prefetch(quizHref);
                    }}
                    onKeyDown={(event) => {
                      if (event.currentTarget !== event.target || opening) return;
                      if (event.key !== 'Enter' && event.key !== ' ') return;
                      event.preventDefault();
                      if (fineHover) {
                        openQuiz(quiz.id);
                        return;
                      }
                      setFlippedQuizId((current) => (current === quiz.id ? null : quiz.id));
                    }}
                    role={fineHover ? 'link' : 'button'}
                    tabIndex={0}
                    aria-label={
                      fineHover
                        ? `Open ${quiz.title}`
                        : isFlipped
                          ? `${quiz.title} details. Tap Play to open.`
                          : `Show details for ${quiz.title}`
                    }
                    aria-pressed={fineHover ? undefined : isFlipped}
                  >
                    {opening && (
                      <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[32px] bg-white/50 pointer-events-none">
                        <span className="grandstander font-bold text-[#114257] text-lg bg-white/90 px-4 py-2 rounded-full border-2 border-[#1E5167] shadow-[3px_3px_0px_0px_#1E5167]">
                          Opening…
                        </span>
                      </div>
                    )}
                    <div className="relative overflow-hidden rounded-[32px] border-2 border-[#1E5167] bg-card shadow-[3px_6px_0px_0px_#1E5167] mb-3 transition duration-300 ease-in-out">
                      <div className="relative h-48 w-full min-w-72 bg-[#d7eef6]">
                        <Image
                          src={quiz.imageUrl || CATALOG_PLACEHOLDER_IMAGE}
                          alt=""
                          fill
                          priority={index < 4}
                          style={{ objectFit: 'cover' }}
                          className={`rounded-t-[32px] transition-opacity duration-300 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-20 ${
                            isFlipped ? 'opacity-20' : ''
                          }`}
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                        />
                      </div>

                      <div
                        className={`absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/30 px-3 pt-3 pb-4 text-[#114257] opacity-0 pointer-events-none transition-opacity duration-300 grandstander [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:group-hover:pointer-events-auto ${
                          isFlipped ? 'opacity-100 pointer-events-auto' : ''
                        }`}
                      >
                        <Link
                          href={quizHref}
                          prefetch={false}
                          onClick={(event) => event.stopPropagation()}
                          onNavigate={(event) => {
                            event.preventDefault();
                            openQuiz(quiz.id);
                          }}
                          className="inline-flex items-center gap-1 rounded-full border-2 border-[#1E5167] bg-white px-3 py-0.5 pt-1 text-sm font-bold grandstander text-[#114257] shadow-[3px_3px_0px_0px_#1E5167]"
                        >
                          <Play className="h-4 w-4 fill-[--primary-accent] stroke-[--primary-accent]" />
                          Play
                        </Link>

                        <span className="text-lg font-bold leading-tight">{quizQuestionCount(quiz)} questions</span>

                        <div className="flex items-center justify-center gap-3">
                          <button
                            type="button"
                            aria-label={liked ? 'Unlike quiz' : 'Like quiz'}
                            disabled={isSignedIn && !engagementReady}
                            onClick={(e) => toggleLike(e, quiz)}
                            className="flex items-center gap-0.5 hover:opacity-80"
                          >
                            <Heart
                              className={`h-4 w-4 ${
                                liked
                                  ? 'fill-red-500 stroke-red-500'
                                  : 'stroke-red-500 fill-transparent'
                              }`}
                            />
                            <span className="text-xs pt-0.5">
                              {quiz.statistics?.likes ?? 0} likes
                            </span>
                          </button>

                          <button
                            type="button"
                            aria-label={favorited ? 'Remove favorite' : 'Favorite quiz'}
                            disabled={isSignedIn && !engagementReady}
                            onClick={(e) => toggleFavorite(e, quiz)}
                            className="flex items-center gap-0.5 hover:opacity-80"
                          >
                            <Bookmark
                              className={`h-4 w-4 ${
                                favorited
                                  ? 'fill-[--primary-accent] stroke-[--primary-accent]'
                                  : 'stroke-[#114257] fill-transparent'
                              }`}
                            />
                            <span className="text-xs pt-0.5">
                              {quiz.statistics?.favoritesCount ?? 0} saved
                            </span>
                          </button>
                        </div>

                        {quiz.tags.length > 0 && (
                          <div className="flex flex-wrap justify-center gap-x-1.5 gap-y-2 px-1 pb-1">
                            {quiz.tags.map((tag, tagIndex) => (
                              <Badge
                                key={`${tag}-${tagIndex}`}
                                variant="outline"
                                className="text-[10px] pt-0.5 bg-white text-[--text-color] border-[--primary-accent] shadow-[2px_2px_0px_0px_var(--primary-accent-hover)]"
                              >
                                {tag}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-1">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <h3 className="text-xl font-semibold grandstander text-[#114257] px-2 leading-tight">
                          {quiz.title}
                        </h3>
                        <div className="flex items-center gap-1 shrink-0 pr-2 pt-1">
                          <Play className="h-4 w-4 stroke-[--primary-accent] shrink-0 fill-[--primary-accent]" />
                          <span className="text-base font-semibold text-[#114257]">
                            {quiz.statistics?.playsCount ?? 0}
                          </span>
                        </div>
                      </div>
                      <p className="text-sm font-sans text-[#114257] line-clamp-2 inclusive-sans px-2">
                        {quiz.description}
                      </p>
                    </div>
                  </article>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
