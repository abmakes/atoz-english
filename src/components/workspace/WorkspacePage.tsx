import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function WorkspacePage({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cn('teacher-workspace tw-shell', className)}>
      <div className="tw-page">{children}</div>
    </div>
  )
}
