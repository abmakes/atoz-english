import type { WorksheetItem } from '@/lib/lesson/assess'
import { groupExercises } from '@/lib/lesson/worksheet-order'
import { worksheetLineNumbers } from '@/lib/lesson/worksheet-practice'
import { sectionPicture } from '@/lib/lesson/worksheet-style'

export type WorksheetExportBlock =
  | { kind: 'title'; text: string }
  | { kind: 'heading'; text: string }
  | { kind: 'note'; text: string }
  | { kind: 'picture'; url: string; size: 'half' | 'third'; side: 'left' | 'right' }
  | { kind: 'question'; number: number; line: string; choices: string[] }
  | { kind: 'key-heading' }
  | { kind: 'key'; heading: string; number: number; answer: string }

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

function sectionLetter(index: number): string {
  return LETTERS[index] ?? String(index + 1)
}

/** Student questions first. The answer key follows so a downloaded file stays useful for the teacher. */
export function worksheetExportBlocks(title: string, items: readonly WorksheetItem[]): WorksheetExportBlock[] {
  const blocks: WorksheetExportBlock[] = [{ kind: 'title', text: title.trim() || 'Worksheet' }]
  let visible = 0
  const keys: WorksheetExportBlock[] = []
  for (const group of groupExercises([...items])) {
    if (group.items.every(({ item }) => item.held)) continue
    const name = group.title.replace(/^[A-Z]{1,2}\.\s+/, '')
    const heading = `${sectionLetter(visible++)}. ${name}`
    blocks.push({ kind: 'heading', text: heading })
    if (group.instruction) blocks.push({ kind: 'note', text: group.instruction })
    const picture = group.activity === 'choice' ? null : sectionPicture(group.items[0]?.item.sectionStyle)
    if (picture) {
      blocks.push({ kind: 'picture', url: picture.url, size: picture.size, side: picture.side })
    }
    const numbers = worksheetLineNumbers(group.items.map(({ item }) => Boolean(item.held)))
    group.items.forEach(({ item }, position) => {
      const number = numbers[position]
      if (item.held || number === null) return
      blocks.push({
        kind: 'question',
        number,
        line: item.line,
        choices: item.choices.map((choice) => choice.trim()).filter(Boolean),
      })
      if (!item.example && item.answer?.trim()) {
        keys.push({ kind: 'key', heading, number, answer: item.answer.trim() })
      }
    })
  }
  if (keys.length) {
    blocks.push({ kind: 'key-heading' })
    blocks.push(...keys)
  }
  return blocks
}

