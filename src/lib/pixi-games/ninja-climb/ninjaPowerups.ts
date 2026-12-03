/** Ninja Climb starting power-ups (setup + runtime). */

export type NinjaPowerupId = 'teleport' | 'rope' | 'smoke'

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
    description: 'Jump +120 and drop a barrier behind you.',
    hotkey: 'Z',
  },
  {
    id: 'rope',
    label: 'Kunai Rope',
    shortName: 'Rope',
    playerHint: 'Boost your next 3 scores. Pull back a rival who is ahead.',
    description: 'Pull a rival who is ahead back up to 50 points; +50% on your next 3 scores.',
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
  random: () => number
): NinjaPowerupId[] {
  const remaining = Array.from(new Set(pool))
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
