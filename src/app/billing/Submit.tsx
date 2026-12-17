'use client'

import { useFormStatus } from 'react-dom'

export default function Submit({ children, disabled, secondary }: {
  children: React.ReactNode; disabled?: boolean; secondary?: boolean
}) {
  const { pending } = useFormStatus()
  return <button type="submit" disabled={pending || disabled}
    className={'rounded-xl px-4 py-2 text-sm font-bold transition disabled:opacity-50 ' +
      (secondary ? 'bg-slate-100 text-slate-800 hover:bg-slate-200' : 'bg-[#114257] text-white hover:bg-sky-800')}>
    {pending ? 'Please wait…' : children}
  </button>
}
