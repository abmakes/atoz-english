import { describe, expect, it } from 'vitest'
import {
  TEACHER_BAR_PX,
  TEACHER_NAV,
  TEACHER_NAV_STORAGE_KEY,
  TEACHER_RAIL_PX,
  resolveTeacherRoute,
} from '@/components/layout/teacher-routes'

describe('teacher workspace routes', () => {
  it('maps the teacher home, tools, quizzes, and billing onto the workspace shell', () => {
    expect(resolveTeacherRoute('/quizzes')).toMatchObject({ mode: 'workspace', location: 'Home', activeId: 'home', printLayout: false })
    expect(resolveTeacherRoute('/quizzes', 'tab=published')).toMatchObject({ location: 'Quizzes', activeId: 'quizzes' })
    expect(resolveTeacherRoute('/quizzes', '?tab=drafts')).toMatchObject({ location: 'Drafts', activeId: 'drafts' })
    expect(resolveTeacherRoute('/quizzes?tab=assignments')).toMatchObject({ location: 'Assignments', activeId: 'assignments' })
    expect(resolveTeacherRoute('/tools')).toMatchObject({ mode: 'workspace', location: 'Teacher tools', activeId: 'tools' })
    expect(resolveTeacherRoute('/tools/worksheet')).toMatchObject({ location: 'Worksheets', activeId: 'worksheets', printLayout: false })
    expect(resolveTeacherRoute('/tools/story-creator')).toMatchObject({ location: 'Stories', activeId: 'stories' })
    expect(resolveTeacherRoute('/tools/thoughts')).toMatchObject({ location: 'Thoughts', activeId: 'thoughts' })
    expect(resolveTeacherRoute('/tools/image-curator')).toMatchObject({ location: 'Images', activeId: 'images' })
    expect(resolveTeacherRoute('/billing')).toMatchObject({ mode: 'workspace', location: 'Billing', activeId: 'billing' })
    expect(resolveTeacherRoute('/create')).toMatchObject({ mode: 'workspace', location: 'Create', activeId: 'create' })
    expect(TEACHER_NAV.map((item) => [item.id, item.href])).toEqual([
      ['home', '/quizzes'],
      ['create', '/create'],
      ['tools', '/tools'],
      ['quizzes', '/quizzes?tab=published'],
      ['drafts', '/quizzes?tab=drafts'],
      ['assignments', '/quizzes?tab=assignments'],
      ['worksheets', '/tools/worksheet'],
      ['stories', '/tools/story-creator'],
      ['thoughts', '/tools/thoughts'],
      ['images', '/tools/image-curator'],
      ['billing', '/billing'],
    ])
    expect(TEACHER_NAV.filter((item) => item.ai).map((item) => item.id)).toEqual(['create', 'worksheets', 'stories', 'images'])
    expect(TEACHER_BAR_PX).toBe(56)
    expect(TEACHER_RAIL_PX).toBe(56)
    expect(TEACHER_NAV_STORAGE_KEY).toBe('playtoz-teacher-nav')
  })

  it('uses the editor rail for a worksheet or quiz print, and print layout for stories', () => {
    expect(resolveTeacherRoute('/tools/worksheet/sheet-1')).toMatchObject({
      mode: 'editor',
      location: 'Worksheet',
      activeId: 'worksheets',
      printLayout: true,
    })
    expect(resolveTeacherRoute('/quizzes/quiz-1/print')).toMatchObject({
      mode: 'editor',
      location: 'Worksheet',
      activeId: 'worksheets',
      printLayout: true,
    })
    expect(resolveTeacherRoute('/tools/story-creator/story-1/print')).toMatchObject({
      mode: 'workspace',
      location: 'Story',
      activeId: 'stories',
      printLayout: true,
    })
  })

  it('keeps trailing slashes, report pages, and the billing return query on the right shell', () => {
    expect(resolveTeacherRoute('/quizzes/')).toMatchObject({ mode: 'workspace', activeId: 'home' })
    expect(resolveTeacherRoute('/tools/worksheet/')).toMatchObject({ mode: 'workspace', activeId: 'worksheets', printLayout: false })
    expect(resolveTeacherRoute('/tools/worksheet-runs')).toMatchObject({ mode: 'workspace', activeId: 'worksheets', printLayout: false })
    expect(resolveTeacherRoute('/quizzes/quiz-1/edit')).toMatchObject({ mode: 'workspace', location: 'Quiz', activeId: 'quizzes', printLayout: false })
    expect(resolveTeacherRoute('/quizzes/assignments/assignment-1')).toMatchObject({ location: 'Assignment', activeId: 'assignments' })
    expect(resolveTeacherRoute('/billing', '?checkout=success')).toMatchObject({ mode: 'workspace', activeId: 'billing' })
    expect(resolveTeacherRoute('/quizzes?from=home&tab=drafts')).toMatchObject({ activeId: 'drafts' })
    expect(resolveTeacherRoute('/tools/story-creator/new')).toMatchObject({ location: 'New story', activeId: 'stories', printLayout: false })
    expect(resolveTeacherRoute('/quizzes', '?tab=Published')).toMatchObject({ activeId: 'home' })
  })

  it('leaves public, student, game, and checkout paths off the teacher shell', () => {
    const publicPaths = [
      '',
      ' ',
      'quizzes',
      'https://playtoz.com/quizzes',
      '/',
      '/games',
      '/games/quiz-1',
      '/games/quiz-1/word-bite',
      '/practice',
      '/practice/sentence-swim',
      '/story/token',
      '/homework/token',
      '/thoughts/token',
      '/admin',
      '/dev/image-curator',
      '/billing/pay',
      '/billing/pay/extra',
      '/create-quiz',
      '/tools-extra',
    ]
    for (const path of publicPaths) {
      expect(resolveTeacherRoute(path), path).toEqual({
        mode: 'public',
        printLayout: false,
        location: '',
        activeId: null,
      })
    }
    expect(resolveTeacherRoute('/billing/pay', '?transaction=txn_1').mode).toBe('public')
  })
})
