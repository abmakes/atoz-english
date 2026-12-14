import Link from 'next/link'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { isUnauthorized, requireAuth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { currentSubscription } from '@/lib/billing/paddle'
import { isAdmin } from '@/lib/billing/accounts'
import { Activity, Payments, card, field, heading } from '../billing/history'
import Submit from '../billing/Submit'
import { manageUser } from './actions'

export const dynamic = 'force-dynamic'

function changes(userId: string, action: string) {
  return <>
    <input type="hidden" name="userId" value={userId} />
    <input type="hidden" name="action" value={action} />
    <input type="hidden" name="requestId" value={randomUUID()} />
    <input className={field} aria-label={action + ' reason'} name="reason" placeholder="Reason for change" minLength={3} maxLength={180} required />
  </>
}

export default async function Admin({ searchParams }: {
  searchParams: Promise<{ q?: string; page?: string; user?: string; error?: string; saved?: string; tab?: string }>
}) {
  const auth = await requireAuth()
  if (isUnauthorized(auth) || !isAdmin(auth.userId)) notFound()
  const params = await searchParams
  const q = String(params.q ?? '').trim().slice(0, 150)
  const page = Math.max(1, Math.min(100000, parseInt(params.page ?? '1', 10) || 1))
  const selected = typeof params.user === 'string' ? params.user : undefined
  const byPayment = params.tab === 'payments'
  const where = q ? { OR: [{ userId: { contains: q } }, { email: { contains: q, mode: 'insensitive' as const } },
    { paddleCustomerId: q }] } : {}
  const pagination = { skip: (page - 1) * 20, take: 21, orderBy: { createdAt: 'desc' as const } }
  const account = selected ? await prisma.billingAccount.findUnique({
    where: { userId: selected }, select: { userId: true, email: true, paddleCustomerId: true, suspended: true, deletedAt: true, balance: true, byok: true },
  }) : null
  if (selected && !account) notFound()
  const subscription = account?.paddleCustomerId
    ? await currentSubscription(account.paddleCustomerId).catch(() => null) : undefined
  const users = account || byPayment ? [] : await prisma.billingAccount.findMany({
    where, ...pagination, select: { userId: true, email: true, balance: true, byok: true, suspended: true, deletedAt: true },
  })
  const payments = byPayment || account ? await prisma.billingPayment.findMany({
    where: account ? { userId: selected } : { OR: [{ account: where }, { id: q }] },
    include: { account: { select: { email: true } } }, ...pagination,
  }) : []
  const entries = account ? await prisma.creditEntry.findMany({ where: { userId: selected }, ...pagination }) : []
  const url = '/admin?' + new URLSearchParams({ q, tab: byPayment ? 'payments' : 'users', user: selected || '' }) + '&page='
  return <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 text-slate-800">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="grandstander text-3xl font-bold text-[#114257]">Account management</h1>
      <nav className="flex gap-4 font-bold text-sky-800 underline"><Link href="/admin">Users</Link><Link href="/admin?tab=payments">Payments</Link><Link href="/billing">My billing</Link></nav>
    </div>
    {params.error && <p role="alert" className={card}>No changes saved. Check the amount, available balance and reason.</p>}
    {params.saved && <p role="status" className={card}>Change saved and recorded in credit activity.</p>}
    {account ? <>
      <section className={card + ' space-y-4'}>
        <h2 className={heading + ' break-all'}>{account.email || account.userId}</h2>
        <p className="break-all text-xs">{account.userId} · {account.paddleCustomerId || 'No Paddle customer'}</p>
        <p className="font-semibold">{account.balance} credits · {account.deletedAt ? 'Deleted' : account.suspended ? 'Suspended' : 'Active'} · {account.byok ? 'Personal keys unlocked' : 'Credits only'}</p>
        <p className="text-sm">{subscription ? 'Monthly · ' + subscription.status + (subscription.scheduledChange?.action === 'cancel' ? ' · ending this period' : '') + ' · ' + subscription.id : subscription === null ? 'Paddle status unavailable' : 'No monthly subscription'}</p>
        <form action={manageUser} className="flex flex-wrap gap-2">
          <input className={field} name="amount" type="number" placeholder="Credits (+ or −)" aria-label="Signed credit adjustment" min={-100000} max={100000} required />
          {changes(account.userId, 'adjust')}<Submit>Adjust credits</Submit>
        </form>
        {!account.deletedAt && !isAdmin(account.userId) && <form action={manageUser} className="flex flex-wrap gap-2">
          {changes(account.userId, account.suspended ? 'restore' : 'suspend')}
          <Submit secondary>{account.suspended ? 'Restore access' : 'Suspend access'}</Submit>
        </form>}
        <p className="text-xs">Suspension blocks teacher actions. Subscription billing continues until canceled in Paddle.</p>
      </section>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Activity rows={entries.slice(0, 20)} admin /><Payments rows={payments.slice(0, 20)} admin />
      </div>
    </> : <>
      <form className="flex gap-2">
        <input name="tab" type="hidden" value={byPayment ? 'payments' : 'users'} />
        <input className={field + ' flex-1'} placeholder={byPayment ? 'Email, user, customer or payment ID' : 'Email, Clerk user ID or Paddle customer ID'} aria-label="Search accounts" name="q" defaultValue={q} />
        <Submit>Search</Submit>
      </form>
      {byPayment ? <Payments rows={payments.slice(0, 20)} admin /> : <section className={card}>
        <h2 className={heading}>Users</h2>
        {!users.length && <p className="py-4">No matching accounts.</p>}
        {users.slice(0, 20).map(user => <Link href={'/admin?user=' + encodeURIComponent(user.userId)} key={user.userId}
          className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t pt-3 hover:text-sky-700">
          <div className="min-w-0 break-all"><b>{user.email || user.userId}</b><p className="text-xs text-slate-500">{user.userId}</p></div>
          <div className="text-sm">{user.deletedAt ? 'Deleted' : user.suspended ? 'Suspended' : 'Active'} {user.byok && '· Personal keys'} · <b>{user.balance} credits</b></div>
        </Link>)}
      </section>}
    </>}
    <div className="flex gap-5 font-bold text-sky-800">
      {page > 1 && <Link href={url + (page - 1)}>Previous</Link>}
      {Math.max(entries.length, users.length, payments.length) > 20 && <Link href={url + (page + 1)}>Next</Link>}
    </div>
  </div>
}
