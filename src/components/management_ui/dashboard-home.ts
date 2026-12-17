import { levelLabelFromId, normalizeCefrLevel } from '@/lib/taxonomy/quiz-taxonomy'

export const DASHBOARD_LIBRARY_TABS = ['drafts', 'published', 'liked', 'favorites', 'assignments'] as const

export type DashboardLibraryTab = (typeof DASHBOARD_LIBRARY_TABS)[number]
export type DashboardView = 'home' | DashboardLibraryTab

const LIBRARY_TABS = new Set<string>(DASHBOARD_LIBRARY_TABS)

export function dashboardViewFromTab(tab: string | string[] | null | undefined): DashboardView {
  const value = Array.isArray(tab) ? tab[0] : tab
  if (value && LIBRARY_TABS.has(value)) return value as DashboardLibraryTab
  return 'home'
}

export function dashboardHref(view: DashboardView): string {
  return view === 'home' ? '/quizzes' : `/quizzes?tab=${view}`
}

export type ContinueDraft = {
  id: string
  mode?: string
  quizId?: string
  updatedAt?: unknown
  title?: string
  questionCount?: number
}

export type RecentWorkItem = {
  id: string
  kind: 'worksheet' | 'draft'
  title: string
  detail: string
  href: string
  updatedAt: number
}

export function worksheetLevelLabel(level: unknown): string {
  if (typeof level !== 'string') return ''
  const trimmed = level.trim()
  if (!trimmed) return ''
  const id = normalizeCefrLevel(trimmed)
  return id ? levelLabelFromId(id) : trimmed.replaceAll('_', '-')
}

export function updatedAtMillis(value: unknown): number {
  if (value instanceof Date) {
    const time = value.getTime()
    return Number.isNaN(time) ? 0 : time
  }
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim()) {
    const time = Date.parse(value)
    return Number.isNaN(time) ? 0 : time
  }
  return 0
}

export function quizDraftHref(draft: Pick<ContinueDraft, 'id' | 'mode' | 'quizId'>): string {
  if (draft.mode === 'edit' && draft.quizId) return `/quizzes/${draft.quizId}/edit`
  return `/create?draft=${encodeURIComponent(draft.id)}`
}

function questionLabel(count: number): string {
  const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0
  return `${safe} question${safe === 1 ? '' : 's'}`
}

function readWorksheets(sheets: unknown): RecentWorkItem[] {
  if (!Array.isArray(sheets)) return []
  const items: RecentWorkItem[] = []
  for (const sheet of sheets) {
    if (!sheet || typeof sheet !== 'object') continue
    const row = sheet as Record<string, unknown>
    if (typeof row.id !== 'string' || !row.id.trim()) continue
    const title = typeof row.title === 'string' && row.title.trim() ? row.title.trim() : 'Untitled worksheet'
    const level = worksheetLevelLabel(row.level)
    items.push({
      id: `worksheet:${row.id}`,
      kind: 'worksheet',
      title,
      detail: level ? `Worksheet · ${level}` : 'Worksheet',
      href: `/tools/worksheet/${encodeURIComponent(row.id)}`,
      updatedAt: updatedAtMillis(row.updatedAt),
    })
  }
  return items
}

function readDrafts(drafts: ContinueDraft[]): RecentWorkItem[] {
  const items: RecentWorkItem[] = []
  for (const draft of drafts) {
    if (!draft?.id) continue
    const title = draft.title?.trim() || 'Untitled draft'
    items.push({
      id: `draft:${draft.id}`,
      kind: 'draft',
      title,
      detail: `Quiz draft · ${questionLabel(draft.questionCount ?? 0)} · This device`,
      href: quizDraftHref(draft),
      updatedAt: updatedAtMillis(draft.updatedAt),
    })
  }
  return items
}

/** Newest worksheets and on-device quiz drafts. Invalid rows are skipped. */
export function recentWorkItems(sheets: unknown, drafts: ContinueDraft[], limit = 6): RecentWorkItem[] {
  const safeLimit = Number.isFinite(limit) ? Math.max(0, Math.floor(limit)) : 0
  return [...readWorksheets(sheets), ...readDrafts(drafts)]
    .map((item, index) => ({ item, index }))
    .sort((a, b) => b.item.updatedAt - a.item.updatedAt || a.index - b.index)
    .slice(0, safeLimit)
    .map(({ item }) => item)
}
