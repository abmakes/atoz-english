import { GRAMMAR_PROFILES } from '@/lib/lexicon/grammar-profiles'
import type { CefrLevelId } from '@/lib/taxonomy/quiz-taxonomy'

// Classroom guidance informed by the Cambridge young learner handbook grammar lists.
// https://www.cambridgeenglish.org/Images/153612-yle-handbook-for-teachers.pdf
const bands: Record<CefrLevelId, { order: number; guidance: string }> = {
  PRE_A1: {
    order: 0,
    guidance: 'Use one short clause with a concrete subject and action. Good targets include be, present simple, present continuous for actions happening now, can for ability, possessives and basic place phrases. Prefer simple statements or one short question.',
  },
  A1: {
    order: 1,
    guidance: 'Use familiar situations and short clauses. Introduce targets such as past simple with a clear time cue, comparative forms with two named things, or basic reasons with because. Practise one new structure at a time.',
  },
  A2: {
    order: 2,
    guidance: 'Use short connected ideas where the lesson calls for them. Suitable targets include future plans, present perfect in a clear context, and simple contrasts between familiar tenses. Make the time reference explicit.',
  },
  B1: {
    order: 3,
    guidance: 'Use brief everyday contexts that support a clear answer. Choose the tense, modal, conditional or connector from the lesson. Use a short second clause only when it is needed to make the grammar or meaning clear.',
  },
}

const grammarAliases: Record<string, string[]> = {
  'Present Continuous': ['present progressive', 'actions happening now'],
  'Comparatives & Superlatives': ['comparative', 'comparatives', 'superlative', 'superlatives'],
  'There is / There are': ['there is', 'there are'],
  'Can / Could': ['can for ability', 'could for ability'],
  'Word Order': ['sentence order', 'word order', 'unjumble'],
}

export function classroomLevelReference(): string {
  return (Object.keys(bands) as CefrLevelId[]).map((level) => `- ${level}: ${bands[level].guidance}`).join('\n')
}

function keywords(text: string): string {
  return ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `
}

export function classroomGrammarGuidance(level: CefrLevelId, focus: string[], source = ''): string {
  const band = bands[level]
  const explicit = keywords(focus.join(' '))
  const lesson = keywords(source)
  const findProfiles = (text: string) => GRAMMAR_PROFILES.filter(({ tag }) =>
    [tag, ...(grammarAliases[tag] ?? [])].some((label) => text.includes(keywords(label)))
  )
  const named = findProfiles(explicit)
  const profiles = named.length > 0 ? named : findProfiles(lesson)
  const examples = profiles.slice(0, 4).map(({ tag, patterns, minimumLevel }) => {
    if (bands[minimumLevel].order > band.order) {
      return `- ${tag}: use only if this is an explicit teacher target, with simple surrounding language.`
    }
    return `- ${tag}: ${patterns.join(' / ')}`
  })

  return [
    band.guidance,
    'Use the grammar the teacher explicitly named first. If none was named, infer the main structure from repeated patterns in the supplied examples or lesson text. Do not add unrelated grammar because it belongs to the level.',
    ...examples,
  ].join('\n')
}
