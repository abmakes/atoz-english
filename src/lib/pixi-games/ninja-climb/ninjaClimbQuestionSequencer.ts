import { QuestionData } from '@/types'

/**
 * Ninja Climb question schedule. Turns alternate team 0, team 1, …
 * - Questions are dealt in order: team 0 gets Q1, team 1 gets Q2, team 0 gets Q3, …
 * - A team is never handed a question it has already seen until every team has
 *   seen every question in the cycle.
 * - Extra cycles are appended when the pool is too short for a tall summit climb.
 */
export class NinjaClimbQuestionSequencer {
  private readonly _schedule: QuestionData[] = []
  private _currentIndex = 0
  private readonly _totalQuestionsToAsk: number

  constructor(
    questions: Readonly<QuestionData[]>,
    numTeams: number,
    options?: {
      /** Maximum question turns, rounded down to a complete team round. */
      turnLimit?: number
      randomize?: boolean
      rng?: () => number
    }
  ) {
    if (!questions || questions.length === 0) {
      throw new Error('NinjaClimbQuestionSequencer requires a non-empty question list.')
    }
    if (numTeams <= 0) {
      throw new Error('NinjaClimbQuestionSequencer requires at least one team.')
    }

    const rng = options?.rng ?? Math.random
    const randomize = options?.randomize !== false
    const unique = randomize ? this._shuffle([...questions], rng) : [...questions]
    const limit = options?.turnLimit ?? unique.length * numTeams
    const fullRounds = Math.max(1, Math.floor(limit / numTeams))
    this._totalQuestionsToAsk = fullRounds * numTeams

    while (this._schedule.length < this._totalQuestionsToAsk) {
      const order = this._schedule.length === 0 || !randomize
        ? unique
        : this._shuffle([...unique], rng)
      const remainingTurns = this._totalQuestionsToAsk - this._schedule.length
      const cycle = dealQuestionsAcrossTeams(order, numTeams).slice(0, remainingTurns)
      this._schedule.push(...cycle)
    }
  }

  public getNextQuestion(): QuestionData | null {
    if (this.isFinished()) return null
    const q = this._schedule[this._currentIndex]
    this._currentIndex++
    return q
  }

  public isFinished(): boolean {
    return this._currentIndex >= this._totalQuestionsToAsk
  }

  public getTotalQuestionsToAsk(): number {
    return this._totalQuestionsToAsk
  }

  public getCurrentProgressIndex(): number {
    return this._currentIndex
  }

  /** Test helper: peek scheduled ids without advancing. */
  public getScheduledQuestionIds(): string[] {
    return this._schedule.map((q) => q.id)
  }

  private _shuffle<T>(array: T[], rng: () => number): T[] {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[array[i], array[j]] = [array[j], array[i]]
    }
    return array
  }
}

/**
 * One coverage cycle. Turn `t` belongs to team `t % numTeams` and receives the
 * next question that team has not yet seen, walking forward through the list.
 */
export function dealQuestionsAcrossTeams(
  questions: readonly QuestionData[],
  numTeams: number
): QuestionData[] {
  const count = questions.length
  const seen = Array.from({ length: numTeams }, () => new Set<number>())
  const schedule: QuestionData[] = []
  let cursor = 0
  let team = 0
  const target = count * numTeams

  while (schedule.length < target) {
    let picked = -1
    for (let step = 0; step < count; step++) {
      const index = (cursor + step) % count
      if (!seen[team].has(index)) {
        picked = index
        break
      }
    }
    if (picked < 0) break
    seen[team].add(picked)
    schedule.push(questions[picked])
    cursor = (picked + 1) % count
    team = (team + 1) % numTeams
  }

  return schedule
}

/** Convert a summit target and pacing assumption to complete team rounds. */
export function estimateTurnsForSummit(
  summitPoints: number,
  numTeams: number,
  pointsPerTurn = 50
): number {
  const turnsPerTeam = Math.max(1, Math.ceil(summitPoints / Math.max(1, pointsPerTurn)))
  return turnsPerTeam * Math.max(1, numTeams)
}
