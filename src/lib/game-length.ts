import { computeSummitPoints } from '@/lib/pixi-games/ninja-climb/managers/NinjaClimbRaceManager'
import { estimateTurnsForSummit } from '@/lib/pixi-games/ninja-climb/ninjaClimbQuestionSequencer'

export type GameLengthId = 'short' | 'regular' | 'long'

export const GAME_LENGTH_OPTIONS: readonly { id: GameLengthId; label: string }[] = [
  { id: 'short', label: 'Short' },
  { id: 'regular', label: 'Regular' },
  { id: 'long', label: 'Long' },
]

export const NINJA_TARGET_SCORES = [600, 800, 1000, 1200] as const
export type NinjaTargetScore = (typeof NINJA_TARGET_SCORES)[number]
export const DEFAULT_NINJA_TARGET_SCORE: NinjaTargetScore = 1200

export function isNinjaTargetScore(value: unknown): value is NinjaTargetScore {
  return NINJA_TARGET_SCORES.some((score) => score === value)
}

const SUMMIT_SCALE: Record<GameLengthId, number> = {
  short: 0.5,
  regular: 1,
  long: 2,
}

/** Summit height for older Ninja Climb configs that only contain a length. */
export function ninjaSummitForLength(
  questionCount: number,
  length: GameLengthId
): number {
  const regular = computeSummitPoints(Math.max(1, questionCount))
  if (length === 'short') return Math.max(240, Math.round(regular * SUMMIT_SCALE.short))
  return regular * SUMMIT_SCALE[length]
}

/** The point target is the primary finish. This budget is a backstop in full team rounds. */
export function ninjaTurnLimit(targetScore: number, teamCount: number): number {
  return estimateTurnsForSummit(
    Math.min(targetScore, DEFAULT_NINJA_TARGET_SCORE),
    teamCount,
    40
  )
}

/**
 * Tug of War turns. Short is one pass through the quiz. Regular gives every
 * team every question once. Long does that twice. The match can still end
 * earlier when a team hangs 3 banners.
 */
export function tugTurnsForLength(
  questionCount: number,
  teamCount: number,
  length: GameLengthId
): number {
  const questions = Math.max(1, questionCount)
  const teams = Math.max(1, teamCount)
  if (length === 'short') return questions
  const coverage = questions * teams
  return length === 'long' ? coverage * 2 : coverage
}

/** Classroom-facing estimate from the question timer. */
export function formatPlayTime(turns: number, secondsPerQuestion: number): string {
  const totalSeconds =
    Math.max(0, turns) * Math.max(1, secondsPerQuestion)
  const minutes = Math.round(totalSeconds / 60)
  if (minutes < 1) return 'Under a minute'
  if (minutes === 1) return 'About 1 minute'
  return `About ${minutes} minutes`
}
