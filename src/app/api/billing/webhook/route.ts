import { paddle } from '@/lib/billing/paddle'
import { processEvent } from '@/lib/billing/payments'

export async function POST(request: Request) {
  const secret = process.env.PADDLE_WEBHOOK_SECRET
  const signature = request.headers.get('paddle-signature')
  if (!secret || !process.env.PADDLE_API_KEY) return new Response(null, { status: 503 })
  if (!signature) return new Response(null, { status: 400 })
  let event
  try {
    event = await paddle().webhooks.unmarshal(await request.text(), secret, signature)
  } catch {
    return new Response(null, { status: 400 })
  }
  try {
    await processEvent(event)
    return new Response(null, { status: 200 })
  } catch {
    console.error('Billing webhook failed', event.eventId, event.eventType)
    return new Response(null, { status: 500 })
  }
}
