import TeacherDashboardActions from '@/components/management_ui/TeacherDashboardActions'
import DashboardTabs from '@/components/management_ui/DashboardTabs'
import { Tabs } from '@/components/ui/tabs'

export default function ProfileLoading() {
  return (
    <div className="mx-auto w-full max-w-7xl px-2 pb-12 pt-6 sm:px-6">
      <header className="mb-7 flex items-start gap-4 sm:items-center">
        <div className="h-12 w-12 shrink-0 rounded-full bg-sky-100 sm:h-16 sm:w-16" aria-hidden="true" />
        <div>
          <h1 className="grandstander text-3xl font-bold text-[#114257] sm:text-4xl">Teacher dashboard</h1>
          <div className="mt-2 h-4 w-32 rounded bg-sky-100" aria-hidden="true" />
        </div>
      </header>
      <Tabs defaultValue="create" aria-hidden="true">
        <DashboardTabs loading />
      </Tabs>
      <TeacherDashboardActions />
    </div>
  )
}
