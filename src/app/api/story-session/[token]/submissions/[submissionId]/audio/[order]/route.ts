import { prisma } from '@/lib/prisma'
import { privateAudioResponse } from '@/lib/thoughts/audio-response'

export async function GET(_request: Request, context: {
  params: Promise<{ token: string; submissionId: string; order: string }>
}) {
  const { token, submissionId, order } = await context.params
  if (!/^[1-4]$/.test(order)) return new Response(null, { status: 404 })
  const recording = await prisma.storyRecording.findFirst({
    where: { submissionId, panelOrder: Number(order), submission: {
      story: { shareToken: token, status: { not: 'ARCHIVED' } },
    } },
    select: { audioUrl: true, mimeType: true },
  })
  if (!recording) return new Response(null, { status: 404 })
  return privateAudioResponse(recording.audioUrl, recording.mimeType)
}
