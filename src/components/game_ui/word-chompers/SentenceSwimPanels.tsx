'use client'

import Image from 'next/image'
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
import { SWIM_CRATE_IMAGE, SWIM_POWER_MS, SWIM_POWERUPS } from '@/lib/pixi-games/word-chompers/swimPowerups'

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

export function SentenceSwimGuide({
  structure, frame, players, input, match, onBack, onStart,
}: {
  structure: string
  frame: SwimFrame
  players: PlayerCount
  input: SwimInput
  match: SwimMatchSettings
  onBack: () => void
  onStart: () => void
}) {
  const keys = keysForPlayers(players)
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 text-[#114257] sm:py-10">
      <button type="button" className="self-start font-bold underline grandstander" onClick={onBack}>Back to setup</button>
      <h1 className="text-4xl font-black grandstander">How to play Sentence Swim</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="neo-card bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xl font-black grandstander">Steer your crocodile</h2>
            <Image
              src="/images/sentence_swim/frame_0000.png"
              alt=""
              width={44}
              height={44}
              className="rotate-90 rounded-full bg-[#e6f9fc] p-1"
            />
          </div>
          <p className="mt-2 inclusive-sans">
            {input === 'touch' ? 'Drag your joystick in the direction you want to swim.'
              : 'Your crocodile turns on the spot. Hold your key or your on-screen button to swim forward.'}
            {' '}You start beside your lily pad and swim through the open water.
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {SEATS[players].map(({ edge }, index) => (
              <li key={edge} className="flex items-center gap-2 rounded-full bg-[#e6f9fc] py-1 pl-1 pr-3 text-sm font-bold">
                <PlayerNumber player={index + 1} />
                {input === 'touch' ? `Player ${index + 1}` : KEY_LABEL[keys[edge] ?? '']}
              </li>
            ))}
          </ul>
        </section>
        <section className="neo-card bg-white p-5">
          <div className="flex min-h-11 items-center justify-between gap-2">
            <h2 className="text-xl font-black grandstander">Bite the bubbles in order</h2>
            <span aria-hidden="true" className="shrink-0 rounded-full border-2 border-[#24718a] bg-[#f1ffff] px-3 py-1 text-xs font-bold">
              {frame.sentences[0][0]}
            </span>
          </div>
          <p className="mt-2 inclusive-sans">
            Swim nose first into a word that fits your next slot. A wrong bite stuns you for two seconds. You keep the words you collected.
          </p>
          <p className="mt-3 rounded-xl bg-[#e6f9fc] px-3 py-2 font-bold grandstander">{frame.example}</p>
          <p className="mt-2 text-sm inclusive-sans">{structure} · {frame.slots.join(' → ')}</p>
        </section>
      </div>
      <section className="neo-card bg-white p-5">
        <h2 className="text-xl font-black grandstander">Bites and power-ups</h2>
        <p className="mt-2 inclusive-sans">
          Swim nose first into another crocodile to stun it. If you bite each other at the same time, both of you are stunned.
          Bite a drifting crate for {SWIM_POWER_MS / 1000} seconds of power.
        </p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {Object.values(SWIM_POWERUPS).map(({ label, glyph, color, description }) => (
            <li key={label} className="flex items-center gap-3 rounded-xl bg-[#e6f9fc] p-3">
              <span aria-hidden="true" className="relative grid size-11 shrink-0 place-items-center">
                <Image src={SWIM_CRATE_IMAGE} alt="" width={44} height={44} />
                <span
                  className="absolute rounded-full px-1 text-sm text-[#114257]"
                  style={{ backgroundColor: `#${color.toString(16).padStart(6, '0')}` }}
                >{glyph}</span>
              </span>
              <span className="inclusive-sans">
                <strong className="block grandstander">{label}</strong>
                {description}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="neo-card bg-[#e6f9fc] p-5">
        <h2 className="text-xl font-black grandstander">Race for the round</h2>
        <p className="mt-2 inclusive-sans">
          You have {match.secondsPerRound} seconds to build as many different sentences as you can.
          The highest sentence count wins the round. Players with the same top count share the win.
          Win the most rounds out of {match.rounds} to win the match.
        </p>
      </section>
      <button type="button" className="neo-button self-start bg-[--primary-accent] px-8 text-white" onClick={onStart}>
        Start swim
      </button>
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
      <div className="relative mx-auto my-1 aspect-[1.17] h-[clamp(66px,22dvh,148px)] overflow-hidden">
        <Image
          src="/images/characters/croc.webp"
          alt=""
          width={1408}
          height={768}
          sizes="320px"
          className="absolute -left-[39%] -top-[12%] h-auto w-[182%] max-w-none"
        />
      </div>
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
