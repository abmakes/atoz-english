export const BITE_ROUNDS = 10
export const BITE_ROUND_MS = 14000
export const SWIM_LEVEL_COUNT = 5
export const SWIM_ROUND_COUNTS = [2, 3, SWIM_LEVEL_COUNT] as const
export const SWIM_ROUND_SECONDS = [30, 60, 90] as const
export const DEFAULT_SWIM_MATCH: SwimMatchSettings = { rounds: 3, secondsPerRound: 60 }
export const STUN_MS = 2000
export const ROTATION_SPEED = (Math.PI * 2) / 2.67

export type SwimMatch = 'prefix' | 'complete' | 'reject'
export type SwimInput = 'touch' | 'keyboard'
export type TableEdge = 'bottom' | 'top' | 'left' | 'right'

export interface SwimMatchSettings {
  rounds: typeof SWIM_ROUND_COUNTS[number]
  secondsPerRound: typeof SWIM_ROUND_SECONDS[number]
}

export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    const current = copy[index]
    copy[index] = copy[swapIndex]
    copy[swapIndex] = current
  }
  return copy
}

export function takeRoundQueue<T>(items: readonly T[], count: number, random?: () => number): T[] {
  return shuffle(items, random).slice(0, count)
}

export const KEY_BY_EDGE: Record<TableEdge, string> = {
  bottom: 'Space',
  left: 'ShiftLeft',
  right: 'Digit6',
  top: 'CapsLock',
}

export const KEY_LABEL: Record<string, string> = {
  Space: 'SPACE',
  ShiftLeft: 'SHIFT',
  Digit6: '6',
  CapsLock: 'CAPS',
}

export function keysForPlayers(count: number): Partial<Record<TableEdge, string>> {
  if (count <= 2) return { bottom: KEY_BY_EDGE.bottom, top: KEY_BY_EDGE.top }
  if (count === 3) return { bottom: KEY_BY_EDGE.bottom, right: KEY_BY_EDGE.right, top: KEY_BY_EDGE.top }
  return { ...KEY_BY_EDGE }
}

/** A swim bite is legal when the words so far start a real sentence, or finish one. */
export function swimMatch(sentences: readonly (readonly string[])[], sequence: readonly string[]): SwimMatch {
  if (sequence.length === 0) return 'prefix'
  let prefix = false
  for (const sentence of sentences) {
    if (sentence.length < sequence.length) continue
    const matches = sequence.every((word, index) => sentence[index] === word)
    if (!matches) continue
    if (sentence.length === sequence.length) return 'complete'
    prefix = true
  }
  return prefix ? 'prefix' : 'reject'
}

/** Only offer words that can lead to a new sentence for this player. */
export function swimChoices(
  sentences: readonly (readonly string[])[],
  prefix: readonly string[],
  built: ReadonlySet<string>,
  limit: number,
  random?: () => number
): string[] {
  const words = new Set<string>()
  for (const sentence of sentences) {
    const next = sentence[prefix.length]
    if (next && prefix.every((word, index) => sentence[index] === word) && !built.has(sentence.join(' '))) {
      words.add(next)
    }
  }
  return takeRoundQueue([...words], limit, random)
}

export function swimBubblePool(
  vocabularyBySlot: readonly (readonly string[])[],
  players: readonly { seq: readonly string[]; choices: readonly string[] }[],
  visible: readonly string[],
  random: () => number = Math.random
): string[] {
  // Eight bubbles for two players, ten for three, and twelve for four.
  const count = 4 + players.length * 2
  const pool = new Set(players.flatMap((player) => player.choices.slice(0, 2)))
  const legal = new Set(players.flatMap((player) => player.choices))
  const activeSlots = new Set(players.filter((player) => player.choices.length > 0).map((player) => player.seq.length))
  const sameSlot = [...activeSlots].flatMap((slot) => vocabularyBySlot[slot] ?? []).filter((word) => !legal.has(word))
  const wrong = vocabularyBySlot.flat().filter((word) => !legal.has(word))
  const old = new Set(visible)

  const add = (words: readonly string[], until: number) => {
    // Keep existing bubbles in the water where possible, then deal new ones.
    const shuffled = shuffle([...new Set(words)], random)
    for (const word of [...shuffled.filter((item) => old.has(item)), ...shuffled.filter((item) => !old.has(item))]) {
      if (pool.size >= until) break
      pool.add(word)
    }
  }
  add(sameSlot, pool.size + Math.ceil((count - pool.size) / 2))
  add([...legal], Math.max(pool.size, count - 4))
  add(sameSlot, count)
  add(wrong, count)
  add([...legal], count)
  return [...pool]
}

export interface SwimScore {
  player: number
  roundsWon: number
  sentences: number
}

export interface SwimRoundResult {
  round: number
  scores: { player: number; sentences: number; winner: boolean }[]
}

export function swimRoundWinners(players: readonly { built: number }[]): number[] {
  const best = Math.max(0, ...players.map((player) => player.built))
  if (best === 0) return []
  return players.flatMap((player, index) => player.built === best ? [index] : [])
}
