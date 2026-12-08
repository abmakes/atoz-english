import LoadingSpinner from '@/components/loading_spinner'

export default function CreateLoading() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status">
      <span className="sr-only">Loading quiz editor</span>
      <LoadingSpinner />
    </div>
  )
}
