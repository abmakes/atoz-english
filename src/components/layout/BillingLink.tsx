'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useAuth } from '@clerk/nextjs'

export default function BillingLink({ className }: { className?: string }) {
  const { userId } = useAuth()
  const pathname = usePathname()
  const [label, setLabel] = useState('Billing')
  useEffect(() => {
    setLabel('Billing')
    if (!userId) return
    const controller = new AbortController()
    let revision = 0
    async function refresh() {
      const current = ++revision
      try {
        const response = await fetch('/api/billing/account', { signal: controller.signal })
        if (!response.ok) return
        const data = await response.json()
        if (current !== revision || controller.signal.aborted) return
        setLabel(data.suspended ? 'Billing' : data.personal ? 'Personal keys' : data.balance + ' credits')
      } catch { /* Keep the link usable during an outage. */ }
    }
    void refresh()
    window.addEventListener('focus', refresh)
    window.addEventListener('playtoz:billing', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
      window.removeEventListener('playtoz:billing', refresh)
    }
  }, [userId, pathname])
  return (
    <Link
      href="/billing"
      title="Credits and billing"
      className={className ?? 'grandstander rounded-full bg-sky-100 px-3 py-1 text-sky-900'}
    >
      {label}
    </Link>
  )
}
