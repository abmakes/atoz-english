import { auth } from '@clerk/nextjs/server'
import { NextResponse } from 'next/server'

const isClerkEnabled = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.trim() && !!process.env.CLERK_SECRET_KEY?.trim()
const localOnly = process.env.NODE_ENV === 'development' && process.env.ALLOW_LOCAL_ADMIN === 'true'

export type AuthResult = { userId: string }

export async function getOptionalUserId(): Promise<string | null> {
  if (!isClerkEnabled) return localOnly ? 'admin' : null
  return (await auth()).userId ?? null
}

export async function requireAuth(options: { allowSuspended?: boolean } = {}): Promise<AuthResult | NextResponse> {
  const userId = await getOptionalUserId()
  if (!userId) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  try {
    const { ensureAccount } = await import('@/lib/billing/accounts')
    const account = await ensureAccount(userId)
    if (account.deletedAt) return NextResponse.json({ error: 'Account unavailable.' }, { status: 403 })
    if (account.suspended && !options.allowSuspended) {
      return NextResponse.json({ error: 'Account suspended. Visit Billing to manage your subscription.' }, { status: 403 })
    }
    return { userId }
  } catch {
    return NextResponse.json({ error: 'Account service unavailable.' }, { status: 503 })
  }
}

export function isUnauthorized(
  result: AuthResult | NextResponse
): result is NextResponse {
  return result instanceof NextResponse
}
