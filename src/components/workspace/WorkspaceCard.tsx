import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react'
import { cn } from '@/lib/utils'

type Props = {
  as?: 'section' | 'div' | 'fieldset'
  className?: string
  children: ReactNode
} & Omit<ComponentPropsWithoutRef<'fieldset'>, 'as' | 'className' | 'children'>

export function WorkspaceCard({ as: Tag = 'section', className, children, ...props }: Props) {
  const Component = Tag as ElementType
  return <Component className={cn('tw-card', className)} {...props}>{children}</Component>
}
