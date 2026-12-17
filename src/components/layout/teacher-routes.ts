/**
 * Teacher workspace routing.
 *
 * Shell modes:
 * - public: marketing, games, practice, student story/homework/thoughts, checkout
 * - workspace: sidebar plus 56px top bar (Tailwind h-14 / top-14)
 * - editor: icon rail (or the mobile drawer) and a full-bleed main column
 *
 * printLayout marks worksheet and story pages whose print CSS drops shell
 * margins and heights. Checkout stays public: /billing/pay only.
 * /billing?checkout=success is the billing page, not checkout.
 */

export const TEACHER_BAR_PX = 56
export const TEACHER_RAIL_PX = 56
export const TEACHER_NAV_STORAGE_KEY = 'playtoz-teacher-nav'

export type TeacherShellMode = 'public' | 'workspace' | 'editor'

export type TeacherNavId =
  | 'home'
  | 'create'
  | 'tools'
  | 'quizzes'
  | 'drafts'
  | 'assignments'
  | 'worksheets'
  | 'stories'
  | 'thoughts'
  | 'images'
  | 'billing'

export interface TeacherNavItem {
  id: TeacherNavId
  label: string
  href: string
  group: 'Start' | 'Quizzes' | 'Classroom' | 'Account'
  /** Violet accent. Create, worksheets, stories, and images use AI. */
  ai?: boolean
}

export const TEACHER_NAV: readonly TeacherNavItem[] = [
  { id: 'home', label: 'Home', href: '/quizzes', group: 'Start' },
  { id: 'create', label: 'Create', href: '/create', group: 'Start', ai: true },
  { id: 'tools', label: 'Teacher tools', href: '/tools', group: 'Start' },
  { id: 'quizzes', label: 'Quizzes', href: '/quizzes?tab=published', group: 'Quizzes' },
  { id: 'drafts', label: 'Drafts', href: '/quizzes?tab=drafts', group: 'Quizzes' },
  { id: 'assignments', label: 'Assignments', href: '/quizzes?tab=assignments', group: 'Quizzes' },
  { id: 'worksheets', label: 'Worksheets', href: '/tools/worksheet', group: 'Classroom', ai: true },
  { id: 'stories', label: 'Stories', href: '/tools/story-creator', group: 'Classroom', ai: true },
  { id: 'thoughts', label: 'Thoughts', href: '/tools/thoughts', group: 'Classroom' },
  { id: 'images', label: 'Images', href: '/tools/image-curator', group: 'Classroom', ai: true },
  { id: 'billing', label: 'Billing', href: '/billing', group: 'Account' },
]

export interface TeacherRoute {
  mode: TeacherShellMode
  printLayout: boolean
  location: string
  activeId: TeacherNavId | null
}

const PUBLIC: TeacherRoute = {
  mode: 'public',
  printLayout: false,
  location: '',
  activeId: null,
}

function under(path: string, prefix: string) {
  return path === prefix || path.startsWith(`${prefix}/`)
}

function readParam(search: string, key: string) {
  const value = search.trim()
  if (!value) return null
  return new URLSearchParams(value.startsWith('?') ? value.slice(1) : value).get(key)
}

function route(
  mode: TeacherShellMode,
  location: string,
  activeId: TeacherNavId,
  printLayout = false,
): TeacherRoute {
  return { mode, printLayout, location, activeId }
}

function quizzesRoute(path: string, tab: string | null): TeacherRoute {
  if (path === '/quizzes') {
    if (tab === 'published') return route('workspace', 'Quizzes', 'quizzes')
    if (tab === 'drafts') return route('workspace', 'Drafts', 'drafts')
    if (tab === 'assignments') return route('workspace', 'Assignments', 'assignments')
    return route('workspace', 'Home', 'home')
  }
  if (under(path, '/quizzes/assignments')) {
    return route('workspace', path === '/quizzes/assignments' ? 'Assignments' : 'Assignment', 'assignments')
  }
  if (/^\/quizzes\/[^/]+\/print$/.test(path)) {
    return route('editor', 'Worksheet', 'worksheets', true)
  }
  return route('workspace', 'Quiz', 'quizzes')
}

function toolsRoute(path: string): TeacherRoute {
  if (path === '/tools') return route('workspace', 'Teacher tools', 'tools')
  if (path === '/tools/worksheet' || under(path, '/tools/worksheet-runs')) {
    return route('workspace', 'Worksheets', 'worksheets')
  }
  if (/^\/tools\/worksheet\/[^/]+$/.test(path)) {
    return route('editor', 'Worksheet', 'worksheets', true)
  }
  if (path === '/tools/story-creator') return route('workspace', 'Stories', 'stories')
  if (path === '/tools/story-creator/new') return route('workspace', 'New story', 'stories')
  if (/^\/tools\/story-creator\/[^/]+\/print$/.test(path)) {
    return route('workspace', 'Story', 'stories', true)
  }
  if (under(path, '/tools/story-creator')) return route('workspace', 'Story', 'stories')
  if (path === '/tools/thoughts') return route('workspace', 'Thoughts', 'thoughts')
  if (path === '/tools/thoughts/new') return route('workspace', 'New thought', 'thoughts')
  if (under(path, '/tools/thoughts')) return route('workspace', 'Thought', 'thoughts')
  if (under(path, '/tools/image-curator')) return route('workspace', 'Images', 'images')
  return route('workspace', 'Teacher tools', 'tools')
}

/**
 * Classify a pathname. `search` may be "", "tab=drafts", or "?tab=drafts".
 * A query string already on `pathname` is used only when `search` is empty.
 */
export function resolveTeacherRoute(pathname: string, search = ''): TeacherRoute {
  const raw = typeof pathname === 'string' ? pathname.trim() : ''
  if (!raw.startsWith('/')) return PUBLIC

  let path = raw
  let query = typeof search === 'string' ? search.trim() : ''
  const hashAt = path.indexOf('#')
  if (hashAt >= 0) path = path.slice(0, hashAt)
  const queryAt = path.indexOf('?')
  if (queryAt >= 0) {
    if (!query) query = path.slice(queryAt)
    path = path.slice(0, queryAt)
  }
  if (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1) || '/'

  const tab = readParam(query, 'tab')
  if (under(path, '/create')) return route('workspace', 'Create', 'create')
  if (under(path, '/billing')) {
    if (under(path, '/billing/pay')) return PUBLIC
    return route('workspace', 'Billing', 'billing')
  }
  if (under(path, '/quizzes')) return quizzesRoute(path, tab)
  if (under(path, '/tools')) return toolsRoute(path)
  return PUBLIC
}
