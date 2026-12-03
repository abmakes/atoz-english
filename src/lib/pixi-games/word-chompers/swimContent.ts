import type { GrammarFocus } from '@/lib/pixi-games/sentence-builder/content'
import levels from './swim-levels.json'
import { SWIM_LEVEL_COUNT } from './round'

export interface SwimFrame {
  sentences: string[][]
  slots: readonly string[]
  example: string
  vocabularyBySlot: string[][]
}

const SUBJECTS = [
  { word: 'She', singular: true, present: 'is', past: 'was', presentNegative: "isn't", pastNegative: "wasn't" },
  { word: 'He', singular: true, present: 'is', past: 'was', presentNegative: "isn't", pastNegative: "wasn't" },
  { word: 'They', singular: false, present: 'are', past: 'were', presentNegative: "aren't", pastNegative: "weren't" },
  { word: 'I', singular: false, present: 'am', past: 'was', presentNegative: 'am not', pastNegative: "wasn't" },
] as const

const DESCRIPTIONS = ['happy', 'tired', 'hungry', 'ready', 'cold', 'sad', 'scared', 'excited', 'busy', 'quiet']
const DESCRIPTION_COUNTS = [5, 7, 8, 9, 10]
const ACTION_SLOTS = ['Person', 'Verb', 'Object']
const CONTINUOUS_SLOTS = ['Person', 'am/is/are', 'Action', 'Object']
const QUESTION_SLOTS = ['Question word', 'is/are', 'Person', 'Action']

function frame(sentences: string[][], slots: readonly string[], punctuation = '.'): SwimFrame {
  const vocabularyBySlot = slots.map((_, index) => [...new Set(sentences.map((sentence) => sentence[index]))])
  // Common confusions keep the opening choice meaningful even before anyone has a prefix.
  vocabularyBySlot[0].push(...(punctuation === '?' ? ['Did', 'Does', 'Is', 'Are'] : ['Her', 'Him', 'Them', 'Me']))
  return { sentences, slots, example: sentences[0].join(' ') + punctuation, vocabularyBySlot }
}

export function swimFrames(focus: GrammarFocus): SwimFrame[] {
  return Array.from({ length: SWIM_LEVEL_COUNT }, (_, level) => {
    const everyday = levels.everyday.map((verb) => ({
      ...verb,
      objects: verb.objectsByLevel.slice(0, level + 1).flat(),
    })).filter((verb) => verb.objects.length > 0)

    switch (focus) {
      case 'present-simple':
      case 'present-continuous':
      case 'past-simple-irregular':
        return frame(SUBJECTS.flatMap((subject) => everyday.flatMap((verb) => {
          const action = focus === 'present-continuous' ? [subject.present, verb.continuous]
            : focus === 'past-simple-irregular' ? [verb.past]
            : [subject.singular ? verb.singular : verb.base]
          return verb.objects.map((object) => [subject.word, ...action, object])
        })), focus === 'present-continuous' ? CONTINUOUS_SLOTS : ACTION_SLOTS)
      case 'past-simple-regular':
        return frame(SUBJECTS.flatMap((subject) => levels.regularPast.flatMap((verb) =>
          verb.objectsByLevel.slice(0, level + 1).flat().map((object) => [subject.word, verb.past, object])
        )), ACTION_SLOTS)
      case 'has-have': {
        const possessions = [...new Set(everyday.flatMap((verb) => verb.objects))]
        return frame(SUBJECTS.flatMap((subject) =>
          possessions.map((object) => [subject.word, subject.singular ? 'has' : 'have', object])
        ), ACTION_SLOTS)
      }
      case 'be-present':
      case 'be-past':
        return frame(SUBJECTS.flatMap((subject) => {
          const positive = focus === 'be-present' ? subject.present : subject.past
          const negative = focus === 'be-present' ? subject.presentNegative : subject.pastNegative
          const forms = level >= 2 ? [positive, negative] : [positive]
          return forms.flatMap((verb) => DESCRIPTIONS.slice(0, DESCRIPTION_COUNTS[level]).map((description) =>
            [subject.word, verb, description]
          ))
        }), ['Person', 'Be verb', 'Description'])
      case 'wh-question':
        return frame(SUBJECTS.filter((subject) => subject.word !== 'I').flatMap((subject) =>
          everyday.flatMap((verb) => {
            const person = subject.word.toLowerCase()
            const rows = [['What', subject.present, person, verb.continuous]]
            if (level >= 1) rows.push(['Where', subject.present, person, verb.continuous])
            if (level >= 3) rows.push(['Why', subject.present, person, verb.continuous])
            return rows
          })
        ), QUESTION_SLOTS, '?')
    }
  })
}
