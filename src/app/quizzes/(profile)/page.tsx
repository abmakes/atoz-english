import ProfilePage from '@/components/management_ui/ProfilePage'
import { dashboardViewFromTab } from '@/components/management_ui/dashboard-home'
import { getOptionalUserId } from '@/lib/auth'
import { emptyProfileQuizLists, getProfileQuizLists } from '@/lib/profile-quizzes'

export const dynamic = 'force-dynamic'

export default async function QuizzesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>
}) {
  const { tab } = await searchParams
  const initialTab = dashboardViewFromTab(tab)
  const userId = await getOptionalUserId()
  if (!userId) {
    return <ProfilePage initialLists={emptyProfileQuizLists()} initialTab={initialTab} ready worksheetsEnabled={false} />
  }

  try {
    const initialLists = await getProfileQuizLists(userId)
    return <ProfilePage initialLists={initialLists} initialTab={initialTab} ready worksheetsEnabled />
  } catch (error) {
    console.error('Profile page quiz lists failed:', error)
    return <ProfilePage initialLists={emptyProfileQuizLists()} initialTab={initialTab} ready={false} worksheetsEnabled />
  }
}
