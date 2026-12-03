import type { SplashPowerupId } from '../splash-dash/splashPowerups'

export type SwimPowerup = SplashPowerupId

export const SWIM_POWER_MS = 8_000
export const SWIM_PICKUP_MS = 8_000
export const SWIM_CRATE_IMAGE = '/images/splash-dash/crate_square.png'

export const SWIM_POWERUPS = {
  immunity: { label: 'Immunity', glyph: '🛡', color: 0x61d8ff, description: 'Blocks stuns from wrong words and other crocodiles.' },
  radioactive: { label: 'Radioactive', glyph: '☢', color: 0xdbf452, description: 'Swim faster and turn faster with keyboard controls.' },
} as const satisfies Record<SwimPowerup, { label: string; glyph: string; color: number; description: string }>
