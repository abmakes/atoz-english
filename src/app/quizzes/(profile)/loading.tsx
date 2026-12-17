export default function ProfileLoading() {
  return (
    <div role="status" className="mx-auto w-full max-w-6xl space-y-5 py-5">
      <span className="sr-only">Loading teacher dashboard…</span>
      <div aria-hidden="true" className="h-8 w-56 rounded-lg bg-slate-200 motion-safe:animate-pulse" />
      <div aria-hidden="true" className="h-12 rounded-xl border border-slate-200 bg-white" />
      <div aria-hidden="true" className="grid gap-4 lg:grid-cols-2">
        {[0, 1].map(n => <div key={n} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 motion-safe:animate-pulse">
          <div className="h-5 w-40 rounded bg-slate-100" />
          <div className="h-14 rounded-lg bg-slate-100" />
          <div className="h-14 rounded-lg bg-slate-100" />
        </div>)}
      </div>
    </div>
  )
}
