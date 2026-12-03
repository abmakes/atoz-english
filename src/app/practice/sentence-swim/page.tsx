import type { Metadata } from 'next'
import WordChompersScreen from '@/components/game_ui/word-chompers/WordChompersScreen'

export const metadata: Metadata = {
  title: 'Sentence Swim (Beta) — PlaytoZ',
  description:
    'Two to four players share one screen and race to build sentences from word bubbles. Choose the number and length of rounds.',
}

export default function SentenceSwimPage() {
  return <WordChompersScreen mode="swim" />
}
