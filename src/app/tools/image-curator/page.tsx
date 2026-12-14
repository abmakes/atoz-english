import ProtectedRoute from '@/components/auth/ProtectedRoute'
import ImageCurator from '@/components/management_ui/ImageCurator'

export default async function ImageCuratorPage({
  searchParams,
}: {
  searchParams: Promise<{ word?: string | string[] }>
}) {
  const params = await searchParams
  const word = Array.isArray(params.word) ? params.word[0] : params.word
  return (
    <ProtectedRoute>
      <ImageCurator initialWord={word ?? ''} />
    </ProtectedRoute>
  )
}
