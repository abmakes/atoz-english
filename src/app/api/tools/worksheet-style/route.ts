import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, isUnauthorized } from '@/lib/auth'
import { worksheetStyleSchema, type WorksheetStyle } from '@/lib/lesson/worksheet-style'
import {
  readWorksheetStyle,
  saveWorksheetStyle,
  worksheetBrandingAllowed,
} from '@/lib/lesson/worksheet-style-store'

function invalidStyle() {
  return NextResponse.json({ error: 'Check the font, size, and signature.' }, { status: 400 })
}

function visibleStyle(style: WorksheetStyle, canBrand: boolean): WorksheetStyle {
  return canBrand ? style : { ...style, signature: '' }
}

export async function GET() {
  const authResult = await requireAuth()
  if (isUnauthorized(authResult)) return authResult
  const [style, canBrand] = await Promise.all([
    readWorksheetStyle(authResult.userId),
    worksheetBrandingAllowed(authResult.userId),
  ])
  return NextResponse.json({ style: visibleStyle(style, canBrand), canBrand })
}

export async function PUT(request: NextRequest) {
  const authResult = await requireAuth()
  if (isUnauthorized(authResult)) return authResult
  let json: unknown
  try {
    json = await request.json()
  } catch {
    return invalidStyle()
  }
  const parsed = worksheetStyleSchema.safeParse(json)
  if (!parsed.success) return invalidStyle()

  const canBrand = await worksheetBrandingAllowed(authResult.userId)
  if (parsed.data.signature && !canBrand) {
    return NextResponse.json({ error: 'A paid plan is required for a custom signature.' }, { status: 403 })
  }

  // A lapsed paid signature stays stored and hidden. A font save must not wipe it,
  // and a body field such as canBrand cannot grant the entitlement.
  const stored = canBrand ? null : await readWorksheetStyle(authResult.userId)
  const style: WorksheetStyle = canBrand
    ? parsed.data
    : { ...parsed.data, signature: stored?.signature ?? '' }
  await saveWorksheetStyle(authResult.userId, style)
  return NextResponse.json({ style: visibleStyle(style, canBrand), canBrand })
}
