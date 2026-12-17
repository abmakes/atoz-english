import { describe, expect, it } from 'vitest'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { worksheetExportBlocks } from '@/lib/lesson/worksheet-export'

const items: WorksheetItem[] = [
  {
    line: 'The train is fast.',
    choices: [],
    activity: 'gap',
    exercise: 'Complete the sentences',
    answer: 'train',
    sectionId: 'gaps',
    sectionStyle: { pictureUrl: '/train.webp', pictureSize: 'third', pictureSide: 'left' },
  },
  { line: 'Held line.', choices: [], activity: 'gap', exercise: 'Complete the sentences', held: true, sectionId: 'gaps' },
  { line: 'Which is faster?', choices: ['A rabbit', 'A snail'], activity: 'choice', exercise: 'Look and circle', answer: 'A rabbit', sectionId: 'choice' },
]

describe('worksheet file export', () => {
  it('puts the section picture beside non-choice questions and keeps the key', () => {
    const blocks = worksheetExportBlocks('Transport', items)
    expect(blocks[0]).toEqual({ kind: 'title', text: 'Transport' })
    expect(blocks).toContainEqual({ kind: 'picture', url: '/train.webp', size: 'third', side: 'left' })
    expect(blocks).toContainEqual({ kind: 'question', number: 1, line: 'The train is fast.', choices: [] })
    expect(blocks.some((block) => block.kind === 'picture' && block.url.includes('rabbit'))).toBe(false)
    expect(blocks).toContainEqual({ kind: 'key', heading: expect.stringContaining('Complete'), number: 1, answer: 'train' })
    expect(blocks.some((block) => block.kind === 'question' && block.line === 'Held line.')).toBe(false)
  })
})
