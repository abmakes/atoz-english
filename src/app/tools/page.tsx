import Link from 'next/link'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import { ArrowUpRight, Clapperboard, FileText, Images, Smile } from 'lucide-react'

const TOOLS = [
  {
    slug: 'worksheet',
    title: 'Worksheet',
    description: 'Make a printable worksheet from lesson notes.',
    icon: FileText,
  },
  {
    slug: 'story-creator',
    title: 'Story Creator',
    description: 'Create picture stories for students to narrate.',
    icon: Clapperboard,
  },
  {
    slug: 'thoughts',
    title: 'Thoughts',
    description: 'Collect short spoken answers from your class.',
    icon: Smile,
  },
  {
    slug: 'image-curator',
    title: 'Image Curator',
    description: 'Add vocabulary images to the quiz library.',
    icon: Images,
  },
] as const

export default function ToolsPage() {
  return (
    <ProtectedRoute>
      <div className="mx-auto max-w-7xl px-2 pb-6 pt-4 sm:px-6 sm:pt-8">
        <h1 className="grandstander mb-3 text-3xl font-bold text-[#114257] sm:mb-5 sm:text-4xl">
          Teacher Tools
        </h1>

        <div className="grid grid-cols-2 gap-2 sm:gap-4 lg:grid-cols-4">
          {TOOLS.map((tool) => {
            const Icon = tool.icon
            return (
              <Link
                key={tool.slug}
                href={`/tools/${tool.slug}`}
                className="flex min-w-0 flex-col rounded-2xl border border-sky-200 bg-white p-3 text-[#114257] shadow-sm transition-colors hover:border-sky-400 hover:bg-sky-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-700 sm:p-4"
              >
                <span className="mb-2 flex items-center justify-between gap-2">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  <ArrowUpRight className="h-4 w-4 text-sky-700" aria-hidden="true" />
                </span>
                <h2 className="grandstander text-base font-bold leading-tight sm:text-xl">
                  {tool.title}
                </h2>
                <p className="mt-1 text-xs leading-snug text-slate-600 sm:text-sm">
                  {tool.description}
                </p>
              </Link>
            )
          })}
        </div>
      </div>
    </ProtectedRoute>
  )
}
