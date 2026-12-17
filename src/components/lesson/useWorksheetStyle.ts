'use client'

import { useEffect, useState } from 'react'
import { DEFAULT_WORKSHEET_STYLE, type WorksheetStyle } from '@/lib/lesson/worksheet-style'

interface Preferences {
  style: WorksheetStyle
  canBrand: boolean
}

async function preferences(init: RequestInit): Promise<Preferences> {
  const response = await fetch('/api/tools/worksheet-style', { ...init, cache: 'no-store' })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.style) throw new Error(result?.error || 'Could not access your worksheet presets.')
  return { style: result.style, canBrand: result.canBrand === true }
}

export function useWorksheetStyle() {
  const [current, setCurrent] = useState<Preferences>({ style: DEFAULT_WORKSHEET_STYLE, canBrand: false })
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setLoading(true)
    setFailed(false)
    void preferences({ signal })
      .then(value => { if (!signal.aborted) setCurrent(value) })
      .catch(() => { if (!signal.aborted) setFailed(true) })
      .finally(() => { if (!signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [attempt])

  async function save(style: WorksheetStyle) {
    const value = await preferences({
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(style),
    })
    setCurrent(value)
  }
  return { ...current, loading, failed, save, retry: () => setAttempt(n => n + 1) }
}
