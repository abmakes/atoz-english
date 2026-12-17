'use client'

import { forwardRef, type ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

type Tone = 'primary' | 'quiet' | 'ai'

const toneClass: Record<Tone, string> = {
  primary: 'tw-action',
  quiet: 'tw-action tw-action-quiet',
  ai: 'tw-action tw-action-ai',
}

export type WorkspaceActionProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: Tone
}

export const WorkspaceAction = forwardRef<HTMLButtonElement, WorkspaceActionProps>(function WorkspaceAction(
  { tone = 'primary', className, type = 'button', ...props },
  ref,
) {
  return <button ref={ref} type={type} className={cn(toneClass[tone], className)} {...props} />
})
