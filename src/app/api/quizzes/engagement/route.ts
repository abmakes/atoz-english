import { NextResponse } from 'next/server'
import { isUnauthorized, requireAuth } from '@/lib/auth'
import { getCatalogEngagement } from '@/lib/quiz-catalog'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const auth = await requireAuth()
    if (isUnauthorized(auth)) return auth

    return NextResponse.json(
      { data: await getCatalogEngagement(auth.userId) },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (error) {
    console.error('Failed to fetch catalog engagement:', error)
    return NextResponse.json({ error: 'Failed to load quiz activity' }, { status: 500 })
  }
}
