import QuizCatalogSkeleton from '@/components/management_ui/QuizCatalogSkeleton'

export default function GamesLoading() {
  return (
    <div className="mx-auto min-h-screen max-w-[1500px] px-4 sm:px-6 lg:px-8">
      <div
        className="mx-auto mb-8 mt-4 h-14 max-w-[900px] rounded-full border-2 border-[#1E5167] bg-white"
        aria-hidden="true"
      />
      <QuizCatalogSkeleton />
    </div>
  )
}
