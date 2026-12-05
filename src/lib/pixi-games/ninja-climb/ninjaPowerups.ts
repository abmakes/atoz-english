/** Ninja Climb starting power-ups (setup + runtime). */

export type NinjaPowerupId = 'teleport' | 'rope' | 'smoke'

export const TELEPORT_POINTS = 80
export const BARRIER_MAX_LOSS = 30
export const ROPE_BONUS_PERCENT = 35
export const ROPE_BOOST_TURNS = 2

export const SHORTCUT_ART = {
  forest: '/images/ninja-climb/shortcut_forest.webp',
  cave: '/images/ninja-climb/shortcut_cave.webp',
}

export interface NinjaPowerupsConfig {
  /** Master switch — when false, no power-ups are granted. */
  enabled: boolean
  teleport: boolean
  rope: boolean
  smoke: boolean
  /** Snakes-and-ladders shortcut nodes on the mountain. */
  shortcuts: boolean
}

export const DEFAULT_NINJA_POWERUPS: NinjaPowerupsConfig = {
  enabled: true,
  teleport: true,
  rope: true,
  smoke: true,
  shortcuts: true,
}

export const NINJA_POWERUP_DEFINITIONS: Array<{
  id: NinjaPowerupId
  label: string
  shortName: string
  playerHint: string
  description: string
  hotkey: string
}> = [
  {
    id: 'teleport',
    label: 'Shadow Teleport',
    shortName: 'Teleport',
    playerHint: 'Jump forward and leave a barrier.',
    description: `Jump +${TELEPORT_POINTS}. Your barrier can take up to ${BARRIER_MAX_LOSS} points off a rival’s climb.`,
    hotkey: 'Z',
  },
  {
    id: 'rope',
    label: 'Kunai Rope',
    shortName: 'Rope',
    playerHint: `Halve the gap if you’re behind. Boost your next ${ROPE_BOOST_TURNS} turns.`,
    description: `Pull the rival back by half their lead. Correct answers give +${ROPE_BONUS_PERCENT}% for ${ROPE_BOOST_TURNS} turns, including this one.`,
    hotkey: 'X',
  },
  {
    id: 'smoke',
    label: 'Smoke Bomb',
    shortName: 'Smoke',
    playerHint: 'Reduce your rival’s next 2 scores.',
    description: 'Opponent scores −30% for their next 2 answers.',
    hotkey: 'C',
  },
]

export function drawNinjaPowerupOffer(
  pool: readonly NinjaPowerupId[],
  random: () => number,
  scoreLead = 0
): NinjaPowerupId[] {
  const remaining = Array.from(new Set(pool))
  // Keep small leads neutral, then ease toward the full adjustment at 240 points.
  const bias = Math.min(1, Math.max(0, (Math.abs(scoreLead) - 80) / 160))
  if (remaining.length === 3 && bias > 0) {
    const focus = scoreLead < 0 ? 'rope' : 'teleport'
    const neutralChance = 2 / 3
    const fullBiasChance = scoreLead < 0 ? 0.9 : 0.4
    const chance = neutralChance + (fullBiasChance - neutralChance) * bias
    const others = remaining.filter((id) => id !== focus)
    const offer: NinjaPowerupId[] = random() < chance
      ? [focus, others[Math.floor(random() * others.length)]]
      : others
    return random() < 0.5 ? offer : offer.reverse()
  }

  const offer: NinjaPowerupId[] = []
  while (remaining.length && offer.length < 2) {
    const [pick] = remaining.splice(Math.floor(random() * remaining.length), 1)
    offer.push(pick)
  }
  return offer
}

export function getEnabledNinjaPowerupIds(config: NinjaPowerupsConfig): NinjaPowerupId[] {
  if (!config.enabled) return []
  const ids: NinjaPowerupId[] = []
  if (config.teleport) ids.push('teleport')
  if (config.rope) ids.push('rope')
  if (config.smoke) ids.push('smoke')
  return ids
}
