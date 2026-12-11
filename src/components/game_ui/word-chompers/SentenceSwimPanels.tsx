'use client'

import Image from 'next/image'
import { ArrowRight, MoveUpRight, RotateCw, ShieldCheck, Timer, Trophy, Zap } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import type { PlayerCount } from '@/lib/pixi-games/word-chompers/content'
import { PLAYER_COLORS, SEATS } from '@/lib/pixi-games/word-chompers/WordChompersGame'
import {
  KEY_LABEL,
  keysForPlayers,
  type SwimInput,
  type SwimMatchSettings,
  type SwimRoundResult,
  type SwimScore,
} from '@/lib/pixi-games/word-chompers/round'
import type { SwimFrame } from '@/lib/pixi-games/word-chompers/swimContent'
import { SWIM_CRATE_IMAGE, SWIM_POWER_MS } from '@/lib/pixi-games/word-chompers/swimPowerups'
import { CelebrationCroc, SwimPond, SwimmerArt } from './SentenceSwimArt'

function PlayerNumber({ player }: { player: number }) {
  const color = PLAYER_COLORS[player - 1].toString(16).padStart(6, '0')
  return (
    <span
      className="grid size-8 shrink-0 place-items-center rounded-full border-2 border-[#114257] font-black text-[#071f34]"
      style={{ backgroundColor: `#${color}` }}
    >
      {player}
    </span>
  )
}

function GuideCard({ title, picture, children }: { title: string; picture: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 overflow-hidden rounded-[22px] border-2 border-[#114257] bg-white shadow-[3px_4px_0_#114257]">
      <SwimPond className="h-24 sm:h-28">{picture}</SwimPond>
      <div className="px-3 py-2.5 sm:px-4">
        <h2 className="text-lg font-black leading-tight grandstander">{title}</h2>
        {children}
      </div>
    </section>
  )
}

const GUIDE_COPY = 'mt-1 text-sm leading-snug inclusive-sans'

export function SentenceSwimGuide({ frame, players, input, match, onBack, onStart }: {
  frame: SwimFrame
  players: PlayerCount
  input: SwimInput
  match: SwimMatchSettings
  onBack: () => void
  onStart: () => void
}) {
  const keys = keysForPlayers(players)
  const words = frame.sentences[0]
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-3 py-4 text-[#114257] sm:gap-4 sm:px-5 sm:py-5">
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="text-3xl font-black grandstander">How to play</h1>
        <button type="button" className="font-bold underline grandstander" onClick={onBack}>Back to setup</button>
      </header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <GuideCard title={input === 'touch' ? 'Drag to steer' : 'Hold to swim'} picture={
          <div className="mx-auto flex h-full max-w-60 items-center justify-center gap-1">
            {input === 'touch' ? (
              <div className="relative grid size-[3.65rem] shrink-0 place-items-center rounded-full border-[3px] border-[#245c50] bg-[#abd87c]">
                <span className="size-5 translate-x-1 -translate-y-1 rounded-full bg-[#ff6b6b] ring-2 ring-[#114257]" />
                <MoveUpRight className="absolute -right-3 -top-2 text-[#114257]" size={37} strokeWidth={3} />
              </div>
            ) : <RotateCw size={44} strokeWidth={2.6} />}
            <SwimmerArt className="w-[7rem] rotate-90 drop-shadow" />
          </div>
        }>
          {input === 'touch' ? <p className={GUIDE_COPY}>Drag from your corner lily pad.</p> : (
            <>
              <p className={GUIDE_COPY}>Wait for your crocodile to turn. Hold your key or button.</p>
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Player keys">
                {SEATS[players].map(({ edge }, index) => (
                  <li key={edge} aria-label={`Player ${index + 1} ${KEY_LABEL[keys[edge] ?? '']}`} className="flex items-center gap-1 rounded-full bg-[#e6f9fc] pr-2 text-xs font-bold">
                    <PlayerNumber player={index + 1} /> {KEY_LABEL[keys[edge] ?? '']}
                  </li>
                ))}
              </ul>
            </>
          )}
        </GuideCard>
        <GuideCard title="Bite words in order" picture={
          <div className="relative mx-auto flex h-full max-w-64 items-center justify-center pl-14">
            <SwimmerArt biting className="absolute -left-1 top-1/2 w-28 -translate-y-1/2 rotate-90 drop-shadow" />
            <span className="relative rounded-full border-2 border-[#114257] bg-white px-3 py-1.5 text-sm font-black shadow-[2px_3px_0_#167a9a] grandstander">{words[0]}</span>
            <ArrowRight className="mx-1 shrink-0" size={17} />
            <span className="relative rounded-full border-2 border-[#114257] bg-[#eafffa] px-2 py-1 text-xs font-bold grandstander">{words[1]}</span>
          </div>
        }>
          <p className="mt-1 text-sm font-bold grandstander">{frame.example}</p>
          <p className={GUIDE_COPY}>Wrong word or rival bite? Stunned for 2s.</p>
        </GuideCard>
        <GuideCard title="Bite crates for powers" picture={
          <div className="flex h-full items-center justify-center gap-2.5">
            <Image src={SWIM_CRATE_IMAGE} alt="" width={52} height={52} />
            <ArrowRight size={19} />
            <span className="grid size-10 place-items-center rounded-full border-2 border-[#114257] bg-[#81e1ff]"><ShieldCheck size={22} /></span>
            <span className="grid size-10 place-items-center rounded-full border-2 border-[#114257] bg-[#e2f875]"><Zap size={22} /></span>
          </div>
        }>
          <p className={GUIDE_COPY}>Block stuns or swim faster for {SWIM_POWER_MS / 1000}s.</p>
        </GuideCard>
        <GuideCard title="Race the clock" picture={
          <div className="flex h-full items-center justify-center gap-3">
            <span className="flex items-center gap-1.5 rounded-full border-2 border-[#114257] bg-white px-3 py-2 font-black grandstander"><Timer size={22} />{match.secondsPerRound}s</span>
            <ArrowRight size={19} />
            <Trophy size={39} className="fill-[#fff4bd] text-[#114257]" />
          </div>
        }>
          <p className={GUIDE_COPY}>Build the most different sentences. Win the most rounds.</p>
        </GuideCard>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1">
        <button type="button" className="neo-button bg-[#49c8ff] px-8 text-[#114257]" onClick={onStart}>Start swim</button>
        <p className="text-sm font-bold inclusive-sans">{players} players · {match.rounds} rounds</p>
      </div>
    </main>
  )
}

type CelebrationScore = SwimRoundResult['scores'][number] & { roundsWon?: number }

function SwimCelebration({ label, outcome, scores, headingId, children }: {
  label: string
  outcome: string
  scores: CelebrationScore[]
  headingId?: string
  children: ReactNode
}) {
  const Heading = headingId ? 'h2' : 'h1'
  return (
    <div className="w-full max-w-md rounded-[26px] border-[3px] border-[#114257] bg-white px-3 pb-4 pt-3 text-center text-[#114257] sm:px-5">
      <header>
        <p className="text-sm font-bold inclusive-sans">{label}</p>
        <Heading id={headingId} className="mt-1 text-[clamp(1.4rem,5vw,2rem)] font-black leading-tight grandstander">{outcome}</Heading>
      </header>
      <CelebrationCroc className="mx-auto my-1 h-[clamp(66px,22dvh,148px)]" />
      <ul
        aria-label="Scores"
        className="grid gap-1.5 pt-4 sm:gap-2"
        style={{ gridTemplateColumns: `repeat(${scores.length}, minmax(0, 1fr))` }}
      >
        {scores.map(({ player, sentences, winner, roundsWon }) => (
          <li
            key={player}
            className={`relative flex min-w-0 flex-col items-center rounded-xl border px-1 pb-2 pt-3 ${winner
              ? 'border-[#e4ac2d] bg-[#fff4cd]' : 'border-[#b7dce4] bg-[#edf9fc]'}`}
          >
            {winner && (
              <span className="absolute -top-4 left-1/2 size-7 -translate-x-1/2 overflow-hidden">
                <Image
                  src="/images/ui/crown.png"
                  alt="Winner"
                  width={495}
                  height={595}
                  sizes="48px"
                  className="absolute -left-[61.5%] -top-[43.6%] h-auto w-[164.5%] max-w-none"
                />
              </span>
            )}
            <p className="flex items-center justify-center gap-1 whitespace-nowrap text-[11px] font-bold leading-tight sm:text-xs">
              <span
                aria-hidden="true"
                className="size-2 shrink-0 rounded-full border border-[#114257]"
                style={{ backgroundColor: `#${PLAYER_COLORS[player - 1].toString(16).padStart(6, '0')}` }}
              />
              Player {player}
            </p>
            <p className="mt-1 text-2xl font-black leading-none tabular-nums grandstander">{roundsWon ?? sentences}</p>
            <p className="mt-0.5 text-[11px] leading-tight inclusive-sans">
              {roundsWon === undefined ? (sentences === 1 ? 'Sentence' : 'Sentences') : (roundsWon === 1 ? 'Round won' : 'Rounds won')}
            </p>
            {roundsWon !== undefined && (
              <p className="mt-1 text-[11px] leading-tight inclusive-sans">{sentences} {sentences === 1 ? 'sentence' : 'sentences'}</p>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {children}
      </div>
    </div>
  )
}

export function SentenceSwimRoundResults({ result, rounds, onNext, onBack }: {
  result: SwimRoundResult
  rounds: number
  onNext: () => void
  onBack: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const headingId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  const winners = result.scores.filter((score) => score.winner)
  const outcome = winners.length === 1 ? `Player ${winners[0].player} wins!`
    : winners.length > 1 ? 'Round tied!' : 'No sentences this round'
  return (
    <dialog
      ref={ref}
      aria-labelledby={headingId}
      onCancel={(event) => {
        event.preventDefault()
        onBack()
      }}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-md overflow-auto rounded-[26px] bg-transparent p-0 backdrop:bg-[#114257]/40"
    >
      <SwimCelebration label={`Round ${result.round} of ${rounds}`} outcome={outcome} scores={result.scores} headingId={headingId}>
        <button type="button" className="neo-button bg-[#49c8ff] text-[#114257]" onClick={onNext}>
          {result.round < rounds ? 'Next round' : 'See match results'}
        </button>
        <button type="button" className="neo-button bg-white" onClick={onBack}>Back</button>
      </SwimCelebration>
    </dialog>
  )
}

export function SentenceSwimResults({ scores, rounds, onAgain, onSetup }: {
  scores: SwimScore[]
  rounds: number
  onAgain: () => void
  onSetup: () => void
}) {
  const ordered = [...scores].sort((a, b) => b.roundsWon - a.roundsWon || b.sentences - a.sentences)
  const best = ordered[0]?.roundsWon ?? 0
  const results = ordered.map((score) => ({ ...score, winner: best > 0 && score.roundsWon === best }))
  const leaders = results.filter((score) => score.winner)
  const outcome = best === 0 ? 'No winner this match'
    : leaders.length === 1 ? `Player ${leaders[0].player} wins!`
    : `Players ${leaders.map((item) => item.player).join(' & ')} tie!`
  return (
    <main className="grid min-h-[100dvh] place-items-center px-3 py-4">
      <SwimCelebration label={`${rounds} of ${rounds} rounds complete`} outcome={outcome} scores={results}>
        <button type="button" className="neo-button bg-[#49c8ff] text-[#114257]" onClick={onAgain}>Race again</button>
        <button type="button" className="neo-button bg-white" onClick={onSetup}>Back to setup</button>
      </SwimCelebration>
    </main>
  )
}
