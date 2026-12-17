import { describe, expect, it } from 'vitest'
import {
  dashboardHref,
  dashboardViewFromTab,
  quizDraftHref,
  recentWorkItems,
  worksheetLevelLabel,
} from '@/components/management_ui/dashboard-home'

describe('dashboard tabs', () => {
  it('maps each library tab and leaves /quizzes as home', () => {
    expect(dashboardViewFromTab(undefined)).toBe('home')
    expect(dashboardViewFromTab(null)).toBe('home')
    expect(dashboardViewFromTab('')).toBe('home')
    expect(dashboardHref('home')).toBe('/quizzes')
    for (const tab of ['drafts', 'published', 'liked', 'favorites', 'assignments'] as const) {
      expect(dashboardViewFromTab(tab)).toBe(tab)
      expect(dashboardHref(tab)).toBe(`/quizzes?tab=${tab}`)
    }
  })

  it('uses the first value when the query repeats', () => {
    expect(dashboardViewFromTab(['published', 'drafts'])).toBe('published')
    expect(dashboardViewFromTab(['', 'liked'])).toBe('home')
  })

  it('treats unknown and retired create tabs as home', () => {
    expect(dashboardViewFromTab('create')).toBe('home')
    expect(dashboardViewFromTab('Published')).toBe('home')
    expect(dashboardViewFromTab('nope')).toBe('home')
  })
})

describe('recent work', () => {
  const newer = '2026-12-16T08:00:00.000Z'
  const middle = '2026-12-15T08:00:00.000Z'
  const older = '2026-12-01T08:00:00.000Z'

  it('merges saved worksheets and quiz drafts by recency', () => {
    const items = recentWorkItems(
      [
        { id: 'sheet-old', title: 'Animals', level: 'A2', updatedAt: older },
        { id: 'sheet-new', title: '  Comparatives  ', level: 'PRE_A1', updatedAt: newer },
      ],
      [
        {
          id: 'draft-1',
          mode: 'create',
          updatedAt: middle,
          title: 'School subjects',
          questionCount: 1,
        },
      ],
    )

    expect(items.map((item) => item.title)).toEqual(['Comparatives', 'School subjects', 'Animals'])
    expect(items[0]).toMatchObject({
      kind: 'worksheet',
      detail: 'Worksheet · Pre-A1',
      href: '/tools/worksheet/sheet-new',
    })
    expect(items[1]).toMatchObject({
      kind: 'draft',
      detail: 'Quiz draft · 1 question · This device',
      href: '/create?draft=draft-1',
    })
    expect(worksheetLevelLabel('B1_PLUS')).toBe('B1-PLUS')
  })

  it('keeps an edit draft link and limits the list', () => {
    const items = recentWorkItems(
      [{ id: 'sheet-1', title: 'One', updatedAt: newer }],
      [
        { id: 'edit me', mode: 'edit', quizId: 'quiz-9', updatedAt: middle, title: '', questionCount: 4 },
        { id: 'older-draft', mode: 'create', updatedAt: older, title: 'Older', questionCount: 2 },
      ],
      2,
    )

    expect(items).toHaveLength(2)
    expect(items[1]).toMatchObject({
      title: 'Untitled draft',
      href: '/quizzes/quiz-9/edit',
      detail: 'Quiz draft · 4 questions · This device',
    })
    expect(quizDraftHref({ id: 'a/b', mode: 'create' })).toBe('/create?draft=a%2Fb')
  })

  it('ignores a bad worksheet payload and still returns drafts', () => {
    expect(recentWorkItems(null, [])).toEqual([])
    expect(recentWorkItems({ sheets: [] }, [{ id: '', title: 'Missing' }])).toEqual([])
    const items = recentWorkItems(
      [{ id: '  ', title: 'Blank' }, null, { title: 'No id' }, { id: 'ok', title: '', updatedAt: 'not-a-date' }],
      [{ id: 'local', title: 'Local draft', questionCount: Number.NaN, updatedAt: middle }],
    )
    expect(items.map((item) => item.title)).toEqual(['Local draft', 'Untitled worksheet'])
    expect(items[0].detail).toContain('0 questions')
    expect(items[1].updatedAt).toBe(0)
    expect(recentWorkItems([], [], 0)).toEqual([])
  })
})
