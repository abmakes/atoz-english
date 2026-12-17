import { WorkspaceTitle } from '@/components/workspace'
import Link from 'next/link'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import { ArrowUpRight, Clapperboard, FileText, Images, Smile } from 'lucide-react'

const TOOLS = [
  {
    slug: 'worksheet',
    title: 'Worksheet',
    description: 'Start with a page photo, topic or example question.',
    icon: FileText,
    ai: true,
  },
  {
    slug: 'story-creator',
    title: 'Story Creator',
    description: 'Create picture stories for students to narrate.',
    icon: Clapperboard,
    ai: true,
  },
  {
    slug: 'thoughts',
    title: 'Thoughts',
    description: 'Collect short spoken answers from your class.',
    icon: Smile,
    ai: false,
  },
  {
    slug: 'image-curator',
    title: 'Image Curator',
    description: 'Add vocabulary images to the quiz library.',
    icon: Images,
    ai: false,
  },
] as const

export default function ToolsPage() {
  return (
    <ProtectedRoute>
      <div className="text-[#114257]">
        <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
          <WorkspaceTitle lede="Worksheets, stories, spoken answers and the image library.">Teacher tools</WorkspaceTitle>
          <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TOOLS.map((tool) => {
              const Icon = tool.icon
              return (
                <Link
                  key={tool.slug}
                  href={`/tools/${tool.slug}`}
                  className="flex min-h-24 min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-[#114257] hover:border-[#49C8FF] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#49C8FF]"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tool.ai ? 'bg-violet-50 text-violet-700' : 'bg-[#e6f6ff] text-[#114257]'}`}>
                    <Icon size={18} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold leading-tight">{tool.title}</h2>
                      <ArrowUpRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                    </span>
                    <p className="mt-1 text-sm leading-snug text-slate-600">{tool.description}</p>
                  </span>
                </Link>
              )
            })}
          </div>
        </div>
      </div>
    </ProtectedRoute>
  )
}
