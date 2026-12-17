import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAuth, isUnauthorized } from '@/lib/auth'
import { readWorksheetSheet, updateWorksheetSheet } from '@/lib/lesson/worksheet-store'
import { normalizeStoredItems } from '@/lib/lesson/worksheet-editor'
import { worksheetSectionStyleSchema } from '@/lib/lesson/worksheet-style'

const itemSchema = z.object({
  questionId: z.string().optional(),
  line: z.string().trim().min(1).max(500),
  imageUrl: z.string().max(2000).nullable().optional(),
  choices: z.array(z.string().max(200)).max(4),
  activity: z.string().max(40).optional(),
  exercise: z.string().max(80).optional(),
  instruction: z.string().max(200).optional(),
  bank: z.string().max(60).optional(),
  answer: z.string().max(500).optional(),
  example: z.boolean().optional(),
  warning: z.string().max(300).optional(),
  verification: z.enum(['checked', 'review', 'unchecked', 'open']).optional(),
  task: z.enum(['jumbled', 'cues']).optional(),
  held: z.boolean().optional(),
  accepted: z.boolean().optional(),
  sectionId: z.string().max(80).optional(),
  sectionStyle: worksheetSectionStyleSchema.optional(),
})

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireAuth()
  if (isUnauthorized(authResult)) return authResult
  const { id } = await params
  const sheet = await readWorksheetSheet(authResult.userId, id)
  if (!sheet) return NextResponse.json({ error: 'Worksheet not found' }, { status: 404 })
  return NextResponse.json({ sheet })
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireAuth()
  if (isUnauthorized(authResult)) return authResult
  const { id } = await params
  const parsed = z
    .object({
      items: z.array(itemSchema).max(40),
      updatedAt: z.string().datetime({ offset: true }),
    })
    .safeParse(await request.json())
  if (!parsed.success) return NextResponse.json({ error: 'Could not save these lines.' }, { status: 400 })
  const saved = await updateWorksheetSheet(
    authResult.userId,
    id,
    normalizeStoredItems(parsed.data.items),
    parsed.data.updatedAt
  )
  if (!saved.ok && saved.reason === 'missing') return NextResponse.json({ error: 'Worksheet not found' }, { status: 404 })
  if (!saved.ok) {
    return NextResponse.json(
      {
        error: 'This worksheet changed somewhere else. Your edits are still on this page. Reload before saving again.',
        updatedAt: saved.updatedAt.toISOString(),
      },
      { status: 409 }
    )
  }
  return NextResponse.json({ ok: true, updatedAt: saved.updatedAt.toISOString() })
}
