import {
  promptsForFocus,
  type GrammarFocus,
  type SentencePrompt,
  type WordSlot,
} from '@/lib/pixi-games/sentence-builder/content'

export type ChomperMode = 'bite' | 'swim'
export type BiteKind = 'verb' | 'pronoun'
export type PlayerCount = 2 | 3 | 4

export interface BiteQuestion {
  id: string
  focus: GrammarFocus
  kind: BiteKind
  clue: string
  answer: string
  decoys: string[]
  example: string
}

const VERB_SLOTS: Record<GrammarFocus, readonly number[]> = {
  'present-simple': [1],
  'present-continuous': [1, 2],
  'wh-question': [1, 3],
  'be-present': [1],
  'be-past': [1],
  'has-have': [1],
  'past-simple-regular': [1],
  'past-simple-irregular': [1],
}

function slotAt(prompt: SentencePrompt, index: number): WordSlot {
  const slot = prompt.slots[index]
  if (!slot) throw new Error(`${prompt.id} is missing word slot ${index}`)
  return slot
}

function slotForms(slot: WordSlot): readonly [string, string, string, string] {
  if (!slot.options) {
    throw new Error(`"${slot.correct}" has no choices`)
  }
  return slot.options
}

function clueFor(prompt: SentencePrompt, index: number): string {
  const words = prompt.slots.map((slot, slotIndex) => (slotIndex === index ? '___' : slot.correct))
  return `${words.join(' ')}${prompt.punctuation}`
}

function biteFrom(prompt: SentencePrompt, index: number, kind: BiteKind): BiteQuestion {
  const slot = slotAt(prompt, index)
  const decoys = slotForms(slot).filter((option) => option !== slot.correct)
  if (decoys.length !== 3) {
    throw new Error(`${prompt.id} slot ${index} needs three distractors`)
  }
  return {
    id: `${prompt.id}-${kind}-${index}`,
    focus: prompt.focus,
    kind,
    clue: clueFor(prompt, index),
    answer: slot.correct,
    decoys,
    example: prompt.answer,
  }
}

export function biteQuestions(focus: GrammarFocus, kind: BiteKind): BiteQuestion[] {
  return promptsForFocus(focus).map((prompt) => {
    const index = kind === 'pronoun' ? (prompt.focus === 'wh-question' ? 2 : 0) : VERB_SLOTS[focus][0]
    return biteFrom(prompt, index, kind)
  }).concat(
    kind === 'verb'
      ? promptsForFocus(focus).flatMap((prompt) =>
          VERB_SLOTS[focus].slice(1).map((index) => biteFrom(prompt, index, kind))
        )
      : []
  )
}
