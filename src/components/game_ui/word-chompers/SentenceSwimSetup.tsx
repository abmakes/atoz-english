import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { GRAMMAR_FOCUSES, GRAMMAR_LABELS, type GrammarFocus } from '@/lib/pixi-games/sentence-builder/content'
import type { PlayerCount } from '@/lib/pixi-games/word-chompers/content'
import { SWIM_ROUND_COUNTS, SWIM_ROUND_SECONDS, type SwimInput, type SwimMatchSettings } from '@/lib/pixi-games/word-chompers/round'
import { CelebrationCroc, SwimPond } from './SentenceSwimArt'

const CARD = 'min-w-0 rounded-3xl border-[3px] border-[#114257] bg-white p-3.5 shadow-[3px_4px_0_#114257] sm:p-4'
const SELECT = 'min-h-10 w-full rounded-xl border-2 border-[#93c7d2] bg-[#f2fbff] px-2.5 text-sm font-bold'

function Choice({ children, selected, onClick }: { children: ReactNode; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`min-h-9 rounded-full border-2 px-2.5 py-1.5 text-sm font-bold leading-tight transition-colors ${selected
        ? 'border-[#114257] bg-[#aff1e8]' : 'border-[#bddbe3] bg-white hover:bg-[#eefaff]'}`}
    >
      {children}
    </button>
  )
}

export function SentenceSwimSetup({
  focus, players, input, match, example, error, soundControl,
  onFocus, onPlayers, onInput, onMatch, onPlay,
}: {
  focus: GrammarFocus
  players: PlayerCount
  input: SwimInput
  match: SwimMatchSettings
  example: string
  error: string
  soundControl: ReactNode
  onFocus: (value: GrammarFocus) => void
  onPlayers: (value: PlayerCount) => void
  onInput: (value: SwimInput) => void
  onMatch: (value: SwimMatchSettings) => void
  onPlay: () => void
}) {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-3 py-4 text-[#114257] sm:px-5 sm:py-6">
      <div className="flex items-center justify-between">
        <Link href="/practice" className="font-bold underline grandstander">Practice</Link>
        {soundControl}
      </div>
      <header className="grid min-h-32 grid-cols-[1fr_auto] overflow-hidden rounded-3xl border-[3px] border-[#114257] bg-[#eafffa] shadow-[3px_4px_0_#114257] sm:min-h-36">
        <div className="self-center py-3 pl-3 pr-1 sm:pl-6">
          <h1 className="text-[clamp(1.6rem,5vw,3rem)] font-black leading-tight grandstander">Sentence Swim</h1>
          <p className="mt-1 max-w-sm text-sm leading-snug inclusive-sans sm:text-base">Swim to word bubbles and build sentences.</p>
        </div>
        <SwimPond className="grid w-[clamp(6.5rem,30vw,13rem)] place-items-center">
          <CelebrationCroc className="h-[clamp(5rem,24vw,8.75rem)] drop-shadow-md" />
        </SwimPond>
      </header>
      {error && <p role="alert" className="rounded-xl border-2 border-[#114257] bg-white p-3 inclusive-sans">{error}</p>}
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.18fr)_minmax(0,1fr)]">
        <section className={CARD} aria-labelledby="swim-grammar">
          <h2 id="swim-grammar" className="text-xl font-black grandstander">Grammar</h2>
          <div className="mt-2.5 flex flex-wrap gap-1.5" role="group" aria-label="Grammar structure">
            {GRAMMAR_FOCUSES.map((item) => (
              <Choice key={item} selected={item === focus} onClick={() => onFocus(item)}>{GRAMMAR_LABELS[item]}</Choice>
            ))}
          </div>
          <div className="mt-3 rounded-xl bg-[#e8f8fc] px-3 py-2" aria-live="polite">
            <span className="block text-xs font-bold inclusive-sans">Example</span>
            <p className="mt-0.5 font-bold grandstander">{example}</p>
          </div>
        </section>
        <section className={`${CARD} flex flex-col`} aria-labelledby="swim-match">
          <h2 id="swim-match" className="text-xl font-black grandstander">Match settings</h2>
          <div className="mt-2.5 grid grid-cols-2 gap-x-2 gap-y-3 sm:gap-x-3">
            <div className="min-w-0">
              <p className="mb-1 text-sm font-bold inclusive-sans" id="swim-players">Players</p>
              <div role="group" aria-labelledby="swim-players" className="flex flex-wrap gap-1">
                {([2, 3, 4] as const).map((count) => <Choice key={count} selected={count === players} onClick={() => onPlayers(count)}>{count}</Choice>)}
              </div>
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-sm font-bold inclusive-sans" id="swim-controls">Controls</p>
              <div role="group" aria-labelledby="swim-controls" className="flex flex-wrap gap-1">
                <Choice selected={input === 'touch'} onClick={() => onInput('touch')}>Touch</Choice>
                <Choice selected={input === 'keyboard'} onClick={() => onInput('keyboard')}>Keyboard</Choice>
              </div>
            </div>
            <label className="grid min-w-0 content-start gap-1 text-sm font-bold inclusive-sans">
              Rounds
              <select className={SELECT} value={match.rounds} onChange={(event) => onMatch({ ...match, rounds: Number(event.target.value) as SwimMatchSettings['rounds'] })}>
                {SWIM_ROUND_COUNTS.map((rounds) => <option key={rounds} value={rounds}>{rounds} rounds</option>)}
              </select>
            </label>
            <label className="grid min-w-0 content-start gap-1 text-sm font-bold inclusive-sans">
              Time per round
              <select className={SELECT} value={match.secondsPerRound} onChange={(event) => onMatch({ ...match, secondsPerRound: Number(event.target.value) as SwimMatchSettings['secondsPerRound'] })}>
                {SWIM_ROUND_SECONDS.map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}
              </select>
            </label>
          </div>
          <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-3 pb-1 pt-4">
            <button type="button" className="neo-button inline-flex items-center justify-center gap-2 bg-[#49c8ff] text-[#114257]" onClick={onPlay}>
              Play Sentence Swim <ArrowRight size={19} aria-hidden="true" />
            </button>
            <Link href="/practice/word-bite" className="text-sm font-bold underline grandstander">Try Word Bite</Link>
          </div>
        </section>
      </div>
    </div>
  )
}
