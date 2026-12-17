import { withCredits } from '@/lib/billing/meter'
import { NextRequest, NextResponse } from 'next/server'
import { requireAuth, isUnauthorized } from '@/lib/auth'
import { generateText } from '@/lib/ai/gemini-text'
import { assessLessonQuestions } from '@/lib/lesson/assess'
import { readWorksheetSheet } from '@/lib/lesson/worksheet-store'
import { grammarTags } from '@/lib/lesson/worksheet-editor'
import { readSectionId } from '@/lib/lesson/worksheet-order'
import { normalizeCefrLevel } from '@/lib/taxonomy/quiz-taxonomy'
import {
  WORKSHEET_ITEM_LIMIT,
  sectionBodyError,
  sectionBodySchema,
  sheetHasRoom,
  writeWorksheetSection,
} from '@/lib/lesson/worksheet-section'

export const maxDuration = 130

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authResult = await requireAuth()
  if (isUnauthorized(authResult)) return authResult
  const { id } = await params
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Check the section settings.' }, { status: 400 })
  }
  const parsed = sectionBodySchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: sectionBodyError(parsed.error) }, { status: 400 })

  const sheet = await readWorksheetSheet(authResult.userId, id)
  if (!sheet) return NextResponse.json({ error: 'Worksheet not found' }, { status: 404 })
  if (!sheetHasRoom(sheet.items.length, parsed.data.count)) {
    return NextResponse.json({ error: `A worksheet can hold ${WORKSHEET_ITEM_LIMIT} lines.` }, { status: 400 })
  }

  const level = normalizeCefrLevel(sheet.level) ?? 'A1'
  const solve = process.env.WORKSHEET_SOLVER !== '0'
  try {
    return await withCredits(authResult.userId, 'Worksheet', async ({ gemini }) => {
      const items = await writeWorksheetSection(
        {
          section: parsed.data.section,
          description: parsed.data.description,
          count: parsed.data.count,
          level,
          title: sheet.title,
          grammar: grammarTags(sheet.grammar),
          source: sheet.source,
          existingLines: sheet.items.map((item) => item.line),
          usedSectionIds: sheet.items.flatMap((item) => {
            const sectionId = readSectionId(item)
            return sectionId ? [sectionId] : []
          }),
          solve,
        },
        (draft) => assessLessonQuestions({
          target: 'worksheet',
          sectionCount: draft.count,
          sections: [draft.section],
          level: draft.level,
          grammar: draft.grammar,
          title: draft.title,
          description: draft.description,
          sourceText: draft.sourceText,
          solve: draft.solve,
          // A question here is the row to replace. This request adds rows.
          questions: [],
          generate: (prompt) => generateText(gemini, prompt),
        })
      )
      return NextResponse.json({ items })
    })
  } catch (error) {
    const unusable = error instanceof Error && error.message.startsWith('The AI')
    return NextResponse.json(
      { error: unusable ? 'The AI could not write a complete section. Try a different description.' : 'Could not write this section. Please try again.' },
      { status: unusable ? 502 : 500 }
    )
  }
}
