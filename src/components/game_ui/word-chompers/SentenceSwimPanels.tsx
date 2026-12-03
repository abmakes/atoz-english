'use client'

import Image from 'next/image'
import type { PlayerCount } from '@/lib/pixi-games/word-chompers/content'
import { PLAYER_COLORS, SEATS } from '@/lib/pixi-games/word-chompers/WordChompersGame'
import {
  KEY_LABEL,
  keysForPlayers,
  type SwimInput,
  type SwimMatchSettings,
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

export function SentenceSwimResults({
  scores, rounds, onAgain, onSetup,
}: {
  scores: SwimScore[]
  rounds: number
  onAgain: () => void
  onSetup: () => void
}) {
  const ordered = [...scores].sort((a, b) => b.roundsWon - a.roundsWon || b.sentences - a.sentences)
  const best = ordered[0]?.roundsWon ?? 0
  const leaders = ordered.filter((item) => item.roundsWon === best)
  const outcome = best === 0 ? 'No round winner this time'
    : leaders.length === 1 ? `Player ${leaders[0].player} wins!`
    : `Players ${leaders.map((item) => item.player).join(' & ')} tie!`
  return (
    <main className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-8 text-[#114257] sm:py-14">
      <div>
        <h1 className="text-4xl font-black grandstander">Swim complete</h1>
        <p className="mt-2 text-lg font-bold grandstander">{outcome}</p>
        <p className="inclusive-sans">{rounds} of {rounds} rounds finished</p>
      </div>
      <div className="neo-card overflow-hidden bg-white">
        <table className="w-full text-center text-sm sm:text-base">
          <thead className="bg-[#e6f9fc]">
            <tr>
              <th scope="col" className="px-3 py-3 text-left sm:px-5">Player</th>
              <th scope="col" className="px-2 py-3">Rounds won</th>
              <th scope="col" className="px-2 py-3">Sentences</th>
            </tr>
          </thead>
          <tbody>
            {ordered.map((item) => (
              <tr key={item.player} className="border-t border-[#cce7ee]">
                <th scope="row" className="px-3 py-3 sm:px-5"><PlayerNumber player={item.player} /></th>
                <td className="font-black">{item.roundsWon}</td>
                <td>{item.sentences}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="neo-button bg-[--primary-accent] text-white" onClick={onAgain}>Race again</button>
        <button type="button" className="neo-button bg-white" onClick={onSetup}>Back to setup</button>
      </div>
    </main>
  )
}
