import { describe, it, expect } from 'vitest'
import { drawNinjaPowerupOffer } from '@/lib/pixi-games/ninja-climb/ninjaPowerups'
import {
  NinjaClimbRaceManager,
  computeCorrectGain,
  computeSummitPoints,
  MIN_SUMMIT_POINTS,
  POINTS_PER_STEP,
  scoreToStepIndex,
  DEFAULT_SHORTCUT_NODES,
} from '@/lib/pixi-games/ninja-climb/managers/NinjaClimbRaceManager'

function makeRace(overrides?: {
  charges?: Array<'teleport' | 'rope' | 'smoke'>
  questionsPerTeam?: number
  shortcutsEnabled?: boolean
  rng?: () => number
}) {
  return new NinjaClimbRaceManager({
    teamIds: ['blue', 'red'],
    startingCharges: overrides?.charges ?? [],
    questionsPerTeam: overrides?.questionsPerTeam ?? 5,
    shortcutsEnabled: overrides?.shortcutsEnabled,
    rng: overrides?.rng,
  })
}

describe('computeSummitPoints / computeCorrectGain', () => {
  it('uses max(480, questions * 80)', () => {
    expect(MIN_SUMMIT_POINTS).toBe(480)
    expect(computeSummitPoints(1)).toBe(480)
    expect(computeSummitPoints(5)).toBe(480)
    expect(computeSummitPoints(8)).toBe(640)
  })

  it('applies a time bonus in basic mode (50–75)', () => {
    expect(
      computeCorrectGain({
        boosted: false,
        remainingTimeMs: 15000,
        questionDurationMs: 15000,
      })
    ).toBe(75)
    expect(
      computeCorrectGain({
        boosted: false,
        remainingTimeMs: 0,
        questionDurationMs: 15000,
      })
    ).toBe(50)
  })

  it('scales 50–100 for boosted mode', () => {
    expect(
      computeCorrectGain({
        boosted: true,
        remainingTimeMs: 15000,
        questionDurationMs: 15000,
      })
    ).toBe(100)
    expect(
      computeCorrectGain({
        boosted: true,
        remainingTimeMs: 0,
        questionDurationMs: 15000,
      })
    ).toBe(50)
  })
})

describe('scoreToStepIndex', () => {
  const summit = 480

  it('maps score boundaries to steps', () => {
    expect(scoreToStepIndex(0, summit)).toBe(0)
    expect(scoreToStepIndex(39, summit)).toBe(0)
    expect(scoreToStepIndex(40, summit)).toBe(1)
  })

  it('clamps to last step', () => {
    const last = Math.ceil(summit / POINTS_PER_STEP) - 1
    expect(scoreToStepIndex(summit, summit)).toBe(last)
    expect(scoreToStepIndex(summit + 500, summit)).toBe(last)
  })

  it('matches race manager instance helper', () => {
    const race = makeRace({ questionsPerTeam: 5 })
    expect(race.getSummitPoints()).toBe(480)
    expect(race.scoreToStepIndex(120)).toBe(scoreToStepIndex(120, 480))
  })
})

describe('power-up earning', () => {
  it('starts with zero charges when none granted', () => {
    const race = makeRace()
    expect(race.canPlayPowerup('blue', 'teleport')).toBe(false)
    expect(race.canPlayPowerup('blue', 'rope')).toBe(false)
    expect(race.getCharges('blue')).toEqual({ teleport: 0, rope: 0, smoke: 0 })
  })

  it('grantRandomCharge gives exactly one charge', () => {
    const race = makeRace({ rng: () => 0 })
    expect(race.grantRandomCharge('blue', ['teleport', 'rope', 'smoke'])).toBe(
      'teleport'
    )
    expect(race.getCharges('blue').teleport).toBe(1)
    expect(race.getCharges('blue').rope).toBe(0)
  })

  it('offers two distinct powers on each team’s second correct answer and grants only the pick', () => {
    const pool = ['teleport', 'rope', 'smoke'] as const
    const race = makeRace({
      rng: () => 0,
    })
    expect(race.registerCorrectAnswer('blue', pool)).toEqual([])
    expect(race.getTeamState('blue')?.correctAnswers).toBe(1)
    expect(race.registerCorrectAnswer('red', pool)).toEqual([])
    expect(race.registerCorrectAnswer('blue', pool)).toEqual(['teleport', 'rope'])
    expect(race.getCharges('blue')).toEqual({ teleport: 0, rope: 0, smoke: 0 })
    race.grantCharge('blue', 'rope')
    expect(race.getCharges('blue')).toEqual({ teleport: 0, rope: 1, smoke: 0 })
    expect(race.registerCorrectAnswer('blue', pool)).toEqual([])
    expect(race.registerCorrectAnswer('blue', pool)).toEqual(['teleport', 'rope'])
  })

  it('supports single-power offers and disabled powers', () => {
    const race = makeRace()
    expect(race.registerCorrectAnswer('blue', ['smoke'])).toEqual([])
    expect(race.registerCorrectAnswer('blue', ['smoke'])).toEqual(['smoke'])
    expect(race.registerCorrectAnswer('red', [])).toEqual([])
    expect(race.registerCorrectAnswer('red', [])).toEqual([])
  })

  it('favors Rope when behind and makes Teleport rarer for a large lead', () => {
    const pool = ['teleport', 'rope', 'smoke'] as const
    const behind = makeRace({ rng: () => 0.75 })
    behind.setScore('red', 240)
    behind.registerCorrectAnswer('blue', pool)
    expect(behind.registerCorrectAnswer('blue', pool)).toContain('rope')

    const ahead = makeRace({ rng: () => 0.5 })
    ahead.setScore('blue', 240)
    ahead.registerCorrectAnswer('blue', pool)
    expect(ahead.registerCorrectAnswer('blue', pool)).toEqual(['smoke', 'rope'])
    expect(drawNinjaPowerupOffer(['rope', 'teleport'], () => 0, 240)).toEqual(['rope', 'teleport'])
  })

  it('uses the same start-of-round gap for both teams’ offers', () => {
    const pool = ['teleport', 'rope', 'smoke'] as const
    const race = makeRace({ rng: () => 0.5 })
    race.registerCorrectAnswer('blue', pool)
    race.registerCorrectAnswer('red', pool)
    race.startTurn('blue')
    race.setScore('blue', 240)
    expect(race.registerCorrectAnswer('blue', pool)).toEqual(['rope', 'smoke'])
    race.startTurn('red')
    expect(race.registerCorrectAnswer('red', pool)).toEqual(['rope', 'smoke'])

    race.startTurn('blue')
    race.registerCorrectAnswer('blue', pool)
    // A wide opening lead switches to the weighted draw even if the score ties mid-round.
    race.setScore('red', 240)
    expect(race.registerCorrectAnswer('blue', pool)).toEqual(['smoke', 'rope'])
  })

  it('keeps spare charges but permits only one power per question turn', () => {
    const race = makeRace({ charges: ['teleport', 'rope'] })
    race.grantCharge('blue', 'teleport')
    expect(race.applyPowerup('blue', 'teleport').ok).toBe(true)
    expect(race.applyPowerup('blue', 'teleport').reason).toBe('already-played')
    expect(race.applyPowerup('blue', 'rope').reason).toBe('already-played')
    expect(race.getCharges('blue')).toEqual({ teleport: 1, rope: 1, smoke: 0 })
    race.startTurn('blue')
    expect(race.applyPowerup('blue', 'teleport').ok).toBe(true)
  })
})

describe('NinjaClimbRaceManager gain pipeline', () => {
  it('applies a plain gain', () => {
    const race = makeRace()
    const result = race.applyGain('blue', 60)
    expect(result.applied).toBe(60)
    expect(race.getScore('blue')).toBe(60)
  })

  it('applies rope boost then smoke debuff in order', () => {
    const race = makeRace({ charges: ['rope', 'smoke'] })
    race.applyPowerup('blue', 'rope')
    race.applyPowerup('red', 'smoke')
    const result = race.applyGain('blue', 100)
    expect(result.afterBoost).toBe(135)
    expect(result.afterSmoke).toBe(95)
    expect(result.applied).toBe(95)
  })

  it('counts missed turns for Rope but keeps Smoke until a scoring answer', () => {
    const race = makeRace({ charges: ['rope', 'smoke'] })
    race.applyPowerup('blue', 'rope')
    race.applyPowerup('red', 'smoke')
    expect(race.getTeamState('blue')?.ropeBoostRemaining).toBe(2)
    const result = race.applyGain('blue', 0)
    expect(result.applied).toBe(0)
    expect(race.getTeamState('blue')?.ropeBoostRemaining).toBe(1)
    expect(race.getTeamState('blue')?.smokeDebuffRemaining).toBe(2)
    expect(race.applyGain('blue', 100).afterBoost).toBe(135)
    expect(race.applyGain('blue', 100).afterBoost).toBe(100)
  })

  it('shatters the opposing barrier but loses up to 30 points', () => {
    const race = makeRace({ charges: ['teleport'] })
    race.applyPowerup('red', 'teleport')
    expect(race.getScore('red')).toBe(80)
    expect(race.getTeamState('red')?.barrierStep).toBe(2)

    race.setScore('blue', 50)
    const result = race.applyGain('blue', 100)
    expect(result.barrierClamped).toBe(true)
    expect(result.applied).toBe(70)
    expect(result.newScore).toBe(120)
    expect(race.getTeamState('red')?.barrierStep).toBeNull()
  })

  it.each([[1, 0], [81, 40], [200, 100], [400, 200], [900, 450]])('Rope closes a %i point gap by %i points', (gap, pull) => {
    const race = makeRace({ charges: ['rope'] })
    race.setScore('red', gap)
    expect(race.getRopePullPoints('blue')).toBe(pull)
    expect(race.getRopePullPoints('red')).toBe(0)
    const result = race.applyPowerup('blue', 'rope')
    expect(result.ok).toBe(true)
    expect(result.targetScoreDelta).toBe(0 - pull)
    expect(race.getScore('red')).toBe(gap - pull)
  })

  it.each([80, 100])('Rope grants its boost without pulling a rival at 80 when the actor is at %i', (score) => {
    const race = makeRace({ charges: ['rope'] })
    race.setScore('blue', score)
    race.setScore('red', 80)
    expect(race.applyPowerup('blue', 'rope')).toMatchObject({ ok: true, targetScoreDelta: 0 })
    expect(race.getScore('red')).toBe(80)
    expect(race.getCharges('blue').rope).toBe(0)
    expect(race.getTeamState('blue')?.ropeBoostRemaining).toBe(2)
  })

  it('lets the trailing team pull a rival off the summit', () => {
    const race = makeRace({ charges: ['rope'] })
    const summit = race.getSummitPoints()
    race.setScore('red', summit)
    race.setScore('blue', summit - 40)
    expect(race.applyPowerup('blue', 'rope').targetScoreDelta).toBe(-20)
    expect(race.hasReachedSummit('red')).toBe(false)
    expect(race.getLeadingTeamId()).toBe('red')
  })

  it('keeps actual scores past the summit when both teams reach it', () => {
    const race = makeRace()
    const summit = race.getSummitPoints()
    race.setScore('blue', summit - 10)
    race.setScore('red', summit - 20)
    race.applyGain('blue', 55)
    race.applyGain('red', 70)
    expect(race.getScore('blue')).toBe(summit + 45)
    expect(race.getScore('red')).toBe(summit + 50)
    expect(race.hasReachedSummit('blue')).toBe(true)
    expect(race.hasReachedSummit('red')).toBe(true)
    expect(race.getLeadingTeamId()).toBe('red')
    race.applyGain('blue', 5)
    expect(race.getLeadingTeamId()).toBeNull()
  })
})

describe('NinjaClimbRaceManager shortcuts', () => {
  it('ships two high-risk nodes (snake more likely)', () => {
    expect(DEFAULT_SHORTCUT_NODES).toHaveLength(2)
    for (const node of DEFAULT_SHORTCUT_NODES) {
      expect(node.ladderChance).toBeLessThan(0.5)
    }
  })

  it('detects crossed nodes and rolls snake when rng is high', () => {
    const race = makeRace({
      questionsPerTeam: 5,
      rng: () => 0.9, // above ladderChance → snake
    })
    // Forest at ~0.4 * 13 ≈ step 5 → need to cross into step 5 (score ≥ 200)
    race.setScore('blue', 220)
    const node = race.findCrossedShortcut('blue', 100, 220)
    expect(node?.id).toBe('node-forest-1')
    const roll = race.rollShortcut('blue', node!)
    expect(roll.outcome).toBe('snake')
    expect(roll.delta).toBe(-50)
    expect(race.getScore('blue')).toBe(170)
  })

  it('ladder is less likely than before (35% forest)', () => {
    expect(DEFAULT_SHORTCUT_NODES[0].ladderChance).toBe(0.35)
    expect(DEFAULT_SHORTCUT_NODES[1].ladderChance).toBe(0.3)
  })

  it('skip marks node consumed without changing score', () => {
    const race = makeRace()
    race.setScore('blue', 220)
    const node = race.findCrossedShortcut('blue', 100, 220)
    expect(node).not.toBeNull()
    race.skipShortcut('blue', node!.id)
    expect(race.findCrossedShortcut('blue', 100, 220)).toBeNull()
  })

  it('detects summit at 480', () => {
    const race = makeRace({ questionsPerTeam: 5 })
    expect(race.getSummitPoints()).toBe(480)
    race.setScore('blue', 480)
    expect(race.hasReachedSummit('blue')).toBe(true)
  })
})
