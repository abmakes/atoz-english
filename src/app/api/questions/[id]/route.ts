import { NextResponse, NextRequest } from 'next/server'
import { prisma, withDatabaseRetry } from '@/lib/prisma'
import { POST as createQuestion } from '../route'
import { questionBaseSchema } from '@/lib/schemas'
import { requireAuth, isUnauthorized } from '@/lib/auth'


export async function GET(
  request: NextRequest, 
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const question = await withDatabaseRetry(() =>
      prisma.question.findUnique({
        where: { id: id },
      }), `Fetching question ${id}`
    );

    if (!question) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 });
    }
    return NextResponse.json(question);
  } catch (error) {
    console.error(`Failed to fetch question ${id}:`, error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: `Failed to fetch question: ${errorMessage}` }, { status: 500 });
  }
}

export const POST = createQuestion

type Context = { params: Promise<{ id: string }> }

export async function DELETE(request: NextRequest, { params }: Context) {
  const identity = await requireAuth()
  if (isUnauthorized(identity)) return identity
  const { id } = await params
  // Library images can be shared across quizzes. Never delete a client-supplied blob URL.
  const result = await prisma.question.deleteMany({ where: { id, quiz: { authorId: identity.userId } } })
  return new NextResponse(null, { status: result.count ? 204 : 404 })
}

export async function PUT(request: NextRequest, { params }: Context) {
  const identity = await requireAuth()
  if (isUnauthorized(identity)) return identity
  const { id } = await params
  const parsed = questionBaseSchema.omit({ id: true }).partial().strict().safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid question' }, { status: 400 })
  const result = await prisma.question.updateMany({
    where: { id, quiz: { authorId: identity.userId } }, data: parsed.data,
  })
  if (!result.count) return NextResponse.json({ error: 'Question not found' }, { status: 404 })
  return NextResponse.json(await prisma.question.findUnique({ where: { id } }))
}
