import Link from 'next/link'
import { ClipboardPaste, FileText, Film, ListOrdered, Pencil, Sparkles, Upload } from 'lucide-react'

const primary = [
  {
    href: '/create',
    label: 'Write a quiz',
    description: 'Add your own questions.',
    icon: Pencil,
    ai: false,
  },
  {
    href: '/tools/worksheet',
    label: 'Create a worksheet',
    description: 'Paste a photo, topic or example.',
    icon: FileText,
    ai: true,
  },
] as const

const secondary = [
  { href: '/create?from=ai', label: 'Generate with AI', icon: Sparkles, ai: true },
  { href: '/create?type=sorting', label: 'Build a word-order quiz', icon: ListOrdered, ai: false },
  { href: '/create?from=spreadsheet', label: 'Import a spreadsheet', icon: Upload, ai: false },
  { href: '/create?from=prompt', label: 'Import AI questions', icon: ClipboardPaste, ai: true },
] as const

const linkClass =
  'flex min-h-11 gap-2.5 rounded-[10px] border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-[#114257] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#49C8FF]'

export default function TeacherDashboardActions() {
  return (
    <section aria-labelledby="quick-create" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 id="quick-create" className="text-base font-semibold text-slate-900">Quick create</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {primary.map(({ href, label, description, icon: Icon, ai }) => (
          <Link
            key={href}
            href={href}
            prefetch={href === '/create' ? undefined : false}
            className={`${linkClass} items-start sm:min-h-[4.5rem] ${ai ? 'hover:border-violet-700' : 'hover:border-[#49C8FF]'}`}
          >
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${ai ? 'bg-violet-50 text-violet-700' : 'bg-[#e6f6ff] text-[#114257]'}`}>
              <Icon size={16} aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold">{label}</span>
              <span className="mt-0.5 block text-xs font-normal leading-snug text-slate-600">{description}</span>
            </span>
          </Link>
        ))}
      </div>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {secondary.map(({ href, label, icon: Icon, ai }) => (
          <Link key={href} href={href} prefetch={false} className={`${linkClass} items-center ${ai ? 'hover:border-violet-700' : 'hover:border-[#49C8FF]'}`}>
            <Icon size={16} className={`shrink-0 ${ai ? 'text-violet-700' : 'text-[#114257]'}`} aria-hidden="true" />
            <span className="min-w-0">{label}</span>
          </Link>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-200 pt-3 text-sm font-medium text-slate-900">
        <Link href="/tools/story-creator/new" prefetch={false} className="inline-flex items-center gap-1.5 hover:text-[#2DA4D8]">
          <Film size={15} aria-hidden="true" />
          Create a story
        </Link>
        <Link href="/tools/worksheet#saved-worksheets" className="hover:text-[#2DA4D8]">Saved worksheets</Link>
        <Link href="/tools" className="hover:text-[#2DA4D8]">All teacher tools</Link>
      </div>
    </section>
  )
}
