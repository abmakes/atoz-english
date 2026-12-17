'use client'

import { initializePaddle } from '@paddle/paddle-js'
import { useEffect, useState } from 'react'

let pending: ReturnType<typeof initializePaddle> | undefined

function client() {
  const token = process.env.NEXT_PUBLIC_PADDLE_CLIENT_TOKEN
  if (!token) throw new Error('Paddle unavailable')
  return pending ??= initializePaddle({ token, environment: token.startsWith('live_') ? 'production' : 'sandbox' })
}

export function LocalPrice({ id, fallback }: { id: string; fallback: string }) {
  const [label, setLabel] = useState(fallback)
  useEffect(() => {
    let active = true
    async function preview() {
      const paddle = await client()
      const result = await paddle?.PricePreview({ items: [{ priceId: id, quantity: 1 }] })
      const line = result?.data.details.lineItems[0]
      if (active && line) setLabel(line.formattedTotals.total + ' ' + result.data.currencyCode)
    }
    void preview().catch(() => { /* The catalog price remains visible. */ })
    return () => { active = false }
  }, [id])
  return <>{label}</>
}

export function PaddleCheckout({ transactionId }: { transactionId: string }) {
  const [error, setError] = useState(false)
  useEffect(() => {
    let active = true
    async function open() {
      const paddle = await client()
      if (!active) return
      if (!paddle) throw new Error('Paddle unavailable')
      paddle.Checkout.open({ transactionId, settings: {
        displayMode: 'overlay', allowLogout: false, showAddDiscounts: false,
        successUrl: window.location.origin + '/billing?checkout=success',
      } })
    }
    void open().catch(() => { if (active) setError(true) })
    return () => { active = false }
  }, [transactionId])
  return <p>{error ? 'Could not load checkout. Please try again.' : 'Complete payment in the secure checkout window.'}</p>
}
