'use client'

import { usePathname } from 'next/navigation'
import Navigation from './Navigation'
import PlaytozWaves from './PlaytozWaves'
import TeacherWorkspace from './TeacherWorkspace'
import { resolveTeacherRoute } from './teacher-routes'

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || '/'
  if (resolveTeacherRoute(pathname).mode === 'public') {
    return (
      <>
        <PlaytozWaves />
        <Navigation />
        <main className="relative z-10">{children}</main>
      </>
    )
  }

  return <TeacherWorkspace>{children}</TeacherWorkspace>
}
