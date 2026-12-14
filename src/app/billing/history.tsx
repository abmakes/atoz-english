import Link from 'next/link'
import type { BillingPayment, CreditEntry } from '../../../prisma/app/generated/prisma/client'

export const card = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6'
export const heading = 'grandstander text-xl font-bold text-[#114257]'
export const field = 'min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900'

export function money({ currency, amount }: { currency: string; amount: number }) {
  const fmt = new Intl.NumberFormat('en', { style: 'currency', currency: currency.toUpperCase() })
  const divisor = 10 ** (fmt.resolvedOptions().maximumFractionDigits ?? 2)
  return fmt.format(amount / divisor)
}

function date(at: Date) {
  return at.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
}

export function Payments({ rows, admin = false }: { rows: (BillingPayment & {account?: {email: string | null}})[]; admin?: boolean }) {
  return <section className={card}>
    <h2 className={heading}>Payments</h2>
    {!rows.length && <p className="mt-3 text-slate-500">No payments yet.</p>}
    {rows.map(row => <div key={row.id} className="mt-3 flex flex-wrap justify-between gap-2 border-t pt-3 text-sm">
      <div className="min-w-0 break-all">
        {admin && <Link href={'/admin?user=' + encodeURIComponent(row.userId)} className="block text-sky-700 underline">{row.account?.email || row.userId}</Link>}
        <strong>{row.plan === 'byok' ? 'Personal keys' : 'Monthly subscription'}</strong>
        <p className="text-xs text-slate-500">{date(row.createdAt)}</p>
        {admin && <p className="font-mono text-xs">{row.id}</p>}
      </div>
      <div className="text-right"><b>{money(row)}</b>
        <p>{row.disputed ? 'Disputed' : row.refunded ? 'Refunded ' + money({ ...row, amount: row.refunded }) : 'Paid'}</p>
      </div>
    </div>)}
  </section>
}

export function Activity({ rows, admin = false }: { rows: CreditEntry[]; admin?: boolean }) {
  return <section className={card}>
    <h2 className={heading}>Credit activity</h2>
    {!rows.length && <p className="mt-3 text-slate-500">No credits used or added yet.</p>}
    {rows.map(row => <div key={row.id} className="mt-3 flex justify-between gap-2 border-t pt-3 text-sm">
      <div className="min-w-0 break-words">{row.actor && !admin ? 'Account adjustment' : row.reason}{row.pending && ' (pending)'}
        <p className="text-xs text-slate-500">{date(row.createdAt)}{admin && row.actor && ' · by ' + row.actor}</p>
      </div>
      <b className={row.amount > 0 ? 'text-emerald-700' : ''}>{row.amount > 0 && '+'}{row.amount}</b>
    </div>)}
  </section>
}
