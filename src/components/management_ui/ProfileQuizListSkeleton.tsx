const PLACEHOLDER_TITLES = [
  'Published quiz title',
  'Another classroom set',
  'Vocabulary practice',
  'Grammar warm-up',
]

type ProfileQuizListSkeletonProps = {
  count?: number
}
/**
 * Horizontal profile quiz-card placeholders (matches QuizList layout).
 */
export default function ProfileQuizListSkeleton({ count = 4 }: ProfileQuizListSkeletonProps) {
  return (
    <div
      className="grid gap-4"
      role="status"
      aria-busy="true"
      aria-label="Loading quizzes"
    >
      {Array.from({ length: count }).map((_, index) => (
        <ProfileQuizCardSkeleton
          key={index}
          title={PLACEHOLDER_TITLES[index % PLACEHOLDER_TITLES.length]}
        />
      ))}
    </div>
  )
}

function ProfileQuizCardSkeleton({ title }: { title: string }) {
  return (
    <div
      className="bg-white border-2 border-[#1E5167] shadow-[4px_4px_0px_0px_#1E5167] flex flex-row overflow-hidden rounded-lg"
      aria-hidden="true"
    >
      <div className="relative w-36 shrink-0 min-h-[140px] quiz-skel-thumb overflow-hidden sm:w-44">
        <div className="absolute inset-0 quiz-skel-shimmer" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3 p-4">
        <div>
          <h3 className="text-lg font-semibold grandstander quiz-skel-blur-text line-clamp-2">
            {title}
          </h3>
          <p className="mt-1 text-xs inclusive-sans quiz-skel-blur-text line-clamp-2">
            Description placeholder while we fetch your quizzes from the server.
          </p>
          <div className="mt-2 flex gap-2">
            <div className="h-5 w-14 rounded-full bg-[#bfdbfe]" />
            <div className="h-5 w-16 rounded-full bg-[#bfdbfe]" />
            <div className="h-5 w-12 rounded-full bg-[#bfdbfe]" />
          </div>
        </div>
        <div className="flex justify-between items-center gap-2">
          <div className="h-6 w-24 rounded-full bg-[#e0f2fe]" />
          <div className="flex gap-2">
            <div className="h-5 w-12 rounded bg-[#e0f2fe]" />
            <div className="h-5 w-12 rounded bg-[#e0f2fe]" />
          </div>
        </div>
      </div>
    </div>
  )
}
