import Link from 'next/link'
import { isUnauthorized, requireAuth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { creditsPerMonth, isAdmin } from '@/lib/billing/accounts'
import { costs, recoverHolds } from '@/lib/billing/meter'
import { currentSubscription, offer } from '@/lib/billing/paddle'
import { saveMode, startBilling } from './actions'
import { Activity, Payments, card, field, heading, money } from './history'
import Submit from './Submit'
import { LocalPrice } from './PaddleCheckout'

export const dynamic = 'force-dynamic'

export default async function Billing({ searchParams }: {
  searchParams: Promise<{ checkout?: string; saved?: string; error?: string }>
}) {
  const auth = await requireAuth({ allowSuspended: true })
  if (isUnauthorized(auth)) return <p className={card}>Sign in to access billing. If you are signed in, the account service is unavailable.</p>
  const { userId } = auth
  await recoverHolds(userId)
  const account = await prisma.billingAccount.findUniqueOrThrow({
    where: { userId },
    include: {
      entries: { orderBy: { createdAt: 'desc' }, take: 20 },
      payments: { orderBy: { createdAt: 'desc' }, take: 20 },
    },
  })
  const customer = account.paddleCustomerId
  const [monthly, personal, sub] = await Promise.all([
    offer('monthly').catch(() => null), offer('byok').catch(() => null),
    customer ? currentSubscription(customer).catch(() => null) : undefined,
  ])
  const query = await searchParams
  const disabled = account.suspended || userId === 'admin'
  const notice = account.suspended ? 'Your account is suspended. You can still manage your subscription or remove keys.'
    : query.error === 'keys' ? 'Could not save. Check your access and API keys.'
    : query.error ? 'Checkout is unavailable. Check your current plan or try again later.'
    : query.checkout === 'success' ? 'Back from checkout. Your balance and access update once Paddle confirms payment. Refresh if your payment is still pending.'
    : query.checkout === 'cancel' ? 'You left checkout. You can resume below.'
    : query.saved ? 'AI settings saved.' : ''
  const existingPlan = sub && await prisma.billingPayment.findFirst({
    where: { userId, subscription: sub.id }, select: { credits: true },
  })
  const monthlyCredits = existingPlan?.credits ?? creditsPerMonth()

  return <div className="mx-auto max-w-5xl space-y-5 px-4 py-8 text-slate-800">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="grandstander text-3xl font-bold text-[#114257]">Credits &amp; billing</h1>
      {isAdmin(userId) && <Link href="/admin" className="font-bold text-sky-800 underline">Manage users</Link>}
    </header>
    {notice && <p role="status" className="rounded-xl bg-amber-100 p-4">{notice} <a href="/billing" className="underline">Refresh</a></p>}
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#114257] p-6 text-white">
      <div><p className="text-sm text-sky-100">Available credits</p>
        <p className="grandstander mt-1 text-5xl font-bold">{account.balance}</p>
        <p className="text-sm">{account.useOwnKeys ? 'Personal keys selected' : 'PlaytoZ credits selected'}</p>
      </div>
      <div className="space-y-2">
        <p>{sub ? 'Monthly · ' + sub.status.replaceAll('_', ' ') + (sub.scheduledChange?.action === 'cancel' ? ' · ending this period' : '') :
          sub === null ? 'Subscription status unavailable' : 'No monthly subscription'}</p>
        {customer && <form action={startBilling}><input type="hidden" name="plan" value="portal" />
          <Submit secondary>Manage payments &amp; subscription</Submit></form>}
      </div>
    </section>
    <div className="grid gap-5 md:grid-cols-2">
      <section className={card + ' space-y-3'}>
        <h2 className={heading}>Monthly credits</h2>
        <p className="text-2xl font-bold">{monthlyCredits} credits <span className="text-base font-normal">per paid month</span></p>
        <p className="text-sm">Use PlaytoZ’s AI keys. Unused credits roll over and stay available after cancellation.</p>
        {!sub && <form action={startBilling}><input type="hidden" name="plan" value="monthly" />
          <Submit disabled={!monthly || disabled || sub === null}>{monthly ? <>Subscribe · <LocalPrice id={monthly.id} fallback={money(monthly) + " " + monthly.currency} />/month</> : 'Subscriptions unavailable'}</Submit></form>}
        {account.useOwnKeys && <form action={saveMode}><input type="hidden" name="mode" value="credits" /><Submit secondary disabled={disabled}>Switch to credits</Submit></form>}
      </section>
      <section className={card + ' space-y-3'}>
        <h2 className={heading}>Bring your own keys</h2>
        <p className="text-2xl font-bold">{account.byok ? 'Unlocked' : 'One-time access'}</p>
        <p className="text-sm">Use your Gemini key for text and lesson images. Story panels also need OpenRouter. Providers bill you directly. Switching modes leaves subscriptions unchanged.</p>
        {!account.byok && <form action={startBilling}><input type="hidden" name="plan" value="byok" />
          <Submit disabled={!personal || disabled}>{personal ? <>Unlock · <LocalPrice id={personal.id} fallback={money(personal) + " " + personal.currency} /> once</> : 'Purchase unavailable'}</Submit></form>}
        {account.byok && !account.suspended && <form action={saveMode} className="grid gap-3">
          <input type="hidden" name="mode" value="personal" />
          <label className="text-sm">Gemini key
            <input type="password" autoComplete="off" name="gemini" minLength={16} maxLength={512} required={!account.geminiCipher}
              placeholder={account.geminiCipher ? 'Saved · leave blank to keep' : 'Required'} className={field + ' block w-full'} /></label>
          <label className="text-sm">OpenRouter key
            <input type="password" autoComplete="off" name="router" minLength={16} maxLength={512}
              placeholder={account.routerCipher ? 'Saved · leave blank to keep' : 'Optional for text only'} className={field + ' block w-full'} /></label>
          <p className="text-xs">Stored encrypted. Missing keys block generation in personal mode.</p>
          <Submit>Save &amp; use personal keys</Submit>
        </form>}
        {(account.geminiCipher || account.routerCipher) && <form action={saveMode}>
          <input type="hidden" name="mode" value="remove" /><Submit secondary>Remove saved keys</Submit></form>}
      </section>
    </div>
    <section className={card}>
      <p className="mb-4 text-sm text-slate-600">Paddle shows the final currency, tax and available payment methods at checkout.</p>
      <h2 className={heading}>What costs credits?</h2>
      <p className="mt-2 text-sm">Each successful AI request costs 1 credit, except story panels at {costs['Story panel']} credits each. A new four-panel story costs {costs['Story plan'] + 4 * costs['Story panel']} credits including its plan. Quiz examples, lesson scans and final questions are separate requests. Failed requests are credited back.</p>
      {!process.env.OPENROUTER_API_KEY && <p className="mt-2 text-sm text-amber-800">Story images are currently unavailable with PlaytoZ credits.</p>}
    </section>
    <div className="grid items-start gap-5 md:grid-cols-2"><Activity rows={account.entries} /><Payments rows={account.payments} /></div>
  </div>
}
