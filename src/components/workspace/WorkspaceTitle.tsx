import type { ReactNode } from 'react'

type Props = {
  eyebrow?: string
  lede?: string
  icon?: ReactNode
  as?: 'h1' | 'h2' | 'h3'
  children: ReactNode
}

export function WorkspaceTitle({ eyebrow, lede, icon, as: Title = 'h1', children }: Props) {
  const heading = (
    <div className="tw-heading">
      {eyebrow ? <p className="tw-kicker">{eyebrow}</p> : null}
      <Title className={Title === 'h1' ? 'tw-title' : 'tw-title tw-title-sm'}>{children}</Title>
      {lede ? <p className="tw-lede">{lede}</p> : null}
    </div>
  )
  if (!icon) return heading
  return (
    <div className="tw-heading-row">
      <span className="tw-mark" aria-hidden="true">{icon}</span>
      {heading}
    </div>
  )
}
