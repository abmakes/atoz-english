import { notFound } from 'next/navigation'
import { requireAuth, isUnauthorized } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { PaddleCheckout } from '../PaddleCheckout'

export const dynamic = 'force-dynamic'

export default async function Pay({ searchParams }: { searchParams: Promise<{ transaction?: string; _ptxn?: string }> }) {
  const auth = await requireAuth()
  if (isUnauthorized(auth)) notFound()
  const query = await searchParams
  const transactionId = query.transaction ?? query._ptxn
  if (typeof transactionId !== 'string' || !await prisma.billingCheckout.findFirst({
    where: { userId: auth.userId, transactionId },
  })) notFound()
  return <div className="mx-auto mt-12 max-w-md space-y-4 rounded-2xl bg-white p-8 text-center shadow">
    <h1 className="grandstander text-2xl font-bold text-[#114257]">PlaytoZ checkout</h1>
    <PaddleCheckout transactionId={transactionId} />
    <a className="block text-sky-800 underline" href="/billing">Return to billing</a>
  </div>
}
