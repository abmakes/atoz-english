import Link from 'next/link'
import { ArrowRight, ClipboardPaste, FileText, Film, ListOrdered, Pencil, Sparkles, Upload } from 'lucide-react'

const quizActions = [
  { href: '/create', label: 'Write a quiz', icon: Pencil },
  { href: '/create?from=ai', label: 'Generate with AI', icon: Sparkles },
  { href: '/create?type=sorting', label: 'Build a word-order quiz', icon: ListOrdered },
  { href: '/create?from=spreadsheet', label: 'Import a spreadsheet', icon: Upload },
  { href: '/create?from=prompt', label: 'Import AI questions', icon: ClipboardPaste },
] as const

export default function TeacherDashboardActions() {
  return (
    <section aria-labelledby="create-materials" className="mb-9">
      <h2 id="create-materials" className="grandstander mb-4 text-2xl font-bold text-[#114257]">
        Create classroom materials
      </h2>
      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <div className="rounded-2xl border-2 border-[#1E5167] bg-sky-50 p-5 shadow-[4px_4px_0_#1E5167] sm:p-6">
          <h3 className="grandstander mb-4 text-xl font-bold text-[#114257]">Quizzes</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {quizActions.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} prefetch={href === '/create' ? undefined : false} className="flex min-h-12 items-center gap-2 rounded-lg border border-sky-200 bg-white px-3 py-2 text-sm font-semibold text-[#114257] hover:border-sky-500 hover:bg-sky-100">
                <Icon size={18} className="shrink-0" aria-hidden="true" />
                {label}
              </Link>
            ))}
          </div>
        </div>
        <div className="grid gap-5">
          <div className="rounded-2xl border-2 border-[#1E5167] bg-violet-50 p-5 shadow-[4px_4px_0_#1E5167]">
            <Link href="/tools/worksheet" className="group flex items-center justify-between gap-3 text-[#114257]">
              <span className="flex items-center gap-2 grandstander text-xl font-bold"><FileText size={20} aria-hidden="true" /> Create a worksheet</span>
              <ArrowRight size={20} className="shrink-0 group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
            <p className="mt-1 text-sm text-slate-700">Start from grammar notes, pasted lesson text, or picture questions.</p>
            <Link href="/tools/worksheet#saved-worksheets" className="mt-3 inline-block text-sm font-semibold text-violet-800 underline">Saved worksheets</Link>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-1 text-sm font-semibold text-[#114257]">
            <Link href="/tools/story-creator/new" prefetch={false} className="inline-flex items-center gap-2 hover:underline">
              <Film size={17} aria-hidden="true" /> Create a story
            </Link>
            <Link href="/tools" className="hover:underline">All teacher tools</Link>
          </div>
        </div>
      </div>
    </section>
  )
}
