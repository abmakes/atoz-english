import { CanvasTextMetrics, Container, Rectangle, type Application, type Ticker } from 'pixi.js'
import { afterEach, expect, it, vi } from 'vitest'
import { WordChompersGame, type WordChompersOptions } from '@/lib/pixi-games/word-chompers/WordChompersGame'
import { STUN_MS, type SwimMatchSettings } from '@/lib/pixi-games/word-chompers/round'
import { swimDocksFor } from '@/lib/pixi-games/word-chompers/swimDocks'
import { SWIM_POWER_MS } from '@/lib/pixi-games/word-chompers/swimPowerups'

afterEach(() => vi.restoreAllMocks())

function makeSwim(options: Partial<WordChompersOptions> = {}) {
  let seed = 372
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  })
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text) =>
    ({ width: text.length * 9, height: 18 }) as ReturnType<typeof CanvasTextMetrics.measureText>
  )
  const stage = new Container()
  const app = { stage, screen: new Rectangle(0, 0, 900, 600) } as Application
  const onSwimRound = vi.fn()
  const onSwimComplete = vi.fn()
  const game = new WordChompersGame(app, {
    mode: 'swim', focus: 'present-simple', biteKind: 'verb', players: 4, sounds: false, swimInput: 'touch', ...options,
  }, { onSwimRound, onSwimComplete })

  // Build the real game objects without a renderer or asset loader.
  game['prepareQueue']()
  game['buildStage']()
  game['buildPlayers']()
  game['built'] = true
  game['beginRound']()
  const advance = (elapsedMS: number) => {
    while (elapsedMS > 0) {
      const step = Math.min(100, elapsedMS)
      game['update']({ elapsedMS: step, deltaMS: step } as Ticker)
      elapsedMS -= step
    }
  }
  const player = game['players'][0]
  const aim = (swimmer: typeof player, x: number, y: number, dir: number, swimming = true) => {
    swimmer.dir = dir
    swimmer.swimming = swimming
    swimmer.view.position.set(x, y)
  }
  const swimInto = (target: { x: number; y: number }) => {
    aim(player, target.x - 46 * player.view.scale.x, target.y, 0)
    game['updateSwim'](0)
  }
  advance(2100)
  return { stage, game, advance, aim, swimInto, player, onSwimRound, onSwimComplete }
}

it.each<[number, number, SwimMatchSettings | undefined]>([
  [3, 60, undefined],
  [5, 30, { rounds: 5, secondsPerRound: 30 }],
])('runs %i full rounds of %i seconds, even after two sentences', (rounds, seconds, swimMatchSettings) => {
  const { stage, game, advance, swimInto, player, onSwimRound, onSwimComplete } = makeSwim({ swimMatchSettings })
  for (let sentence = 0; sentence < 2; sentence += 1) {
    for (let slot = 0; slot < 3; slot += 1) {
      expect(game['words']).toHaveLength(12)
      if (slot === 1) {
        const earlierStun = player.stunUntil
        const otherBubble = game['words'].find((word) => !player.choices.includes(word.text))!
        swimInto(otherBubble)
        expect(player.seq).toHaveLength(1)
        if (sentence === 0) {
          expect(player.stunUntil).toBe(game['now'] + STUN_MS)
          const blockedBubble = game['words'].find((word) => player.choices.includes(word.text))!
          swimInto(blockedBubble)
          expect(player.seq).toHaveLength(1)
          advance(STUN_MS)
        } else {
          expect(player.stunUntil).toBe(earlierStun)
        }
      }
      const ownBubble = game['words'].find((word) => player.choices.includes(word.text))!
      swimInto(ownBubble)
      expect(player.seq).toHaveLength(slot + 1)
    }
    if (sentence === 0) advance(700)
  }
  expect(player.built).toBe(2)
  expect(game['phase']).toBe('swim')
  expect(game['phaseUntil']).toBe(2100 + seconds * 1000)
  advance(game['phaseUntil'] - game['now'])
  expect(game['phase']).toBe('toast')
  expect(onSwimComplete).not.toHaveBeenCalled()
  advance(1800 + (rounds - 1) * (2100 + seconds * 1000 + 1800))
  expect(onSwimRound.mock.calls.flat()).toEqual(Array.from({ length: rounds }, (_, index) => index + 1))
  expect(onSwimComplete).toHaveBeenCalledExactlyOnceWith([
    { player: 1, roundsWon: 1, sentences: 2 },
    { player: 2, roundsWon: 0, sentences: 0 },
    { player: 3, roundsWon: 0, sentences: 0 },
    { player: 4, roundsWon: 0, sentences: 0 },
  ])
  expect(game.over).toBe(true)
  stage.destroy({ children: true })
})

it('stuns both crocodiles when both bites land and lets a lone attacker swim away', () => {
  const { stage, game, advance, aim, player } = makeSwim({ players: 2 })
  const rival = game['players'][1]
  aim(player, 300, 300, 0)
  aim(rival, 355, 300, Math.PI)
  game['resolveSwimmerBites']()
  expect(player.stunUntil).toBe(game['now'] + STUN_MS)
  expect(rival.stunUntil).toBe(player.stunUntil)

  advance(STUN_MS + 1000)
  aim(player, 250, 300, 0)
  aim(rival, 355, 300, Math.PI, false)
  game['resolveSwimmerBites']()
  aim(player, 300, 300, 0)
  game['resolveSwimmerBites']()
  expect(player.stunUntil).toBeLessThan(game['now'])
  expect(rival.stunUntil).toBe(game['now'] + STUN_MS)
  stage.destroy({ children: true })
})

it('allows swimming up to the side while the four corner docks stop movement', () => {
  const { stage, game, player } = makeSwim()
  game['swimDocks'] = swimDocksFor(900, 600, 4)
  expect(game['clueTop'].visible).toBe(false)
  expect(game['clueBottom'].visible).toBe(false)

  player.x = 55
  player.y = 300
  player.jx = -1
  game['placePlayers'](0.25)
  expect(player.x).toBe(12)

  const dock = game['swimDocks'][0]
  player.x = dock.x + dock.radius + 10
  player.y = dock.y
  game['placePlayers'](0.05)
  expect(Math.hypot(player.x - dock.x, player.y - dock.y)).toBeCloseTo(dock.radius + 8)
  stage.destroy({ children: true })
})

it('drifts both pickups into play, applies their effects, and expires the effects', () => {
  const { stage, game, player, advance, aim, swimInto } = makeSwim({ players: 2 })
  const rival = game['players'][1]
  game['nextSwimPower'] = 'immunity'
  expect(game['swimPickup']).toBeNull()
  const firstDelay = game['nextSwimPickupAt'] - game['now']
  expect(firstDelay).toBeGreaterThanOrEqual(6000)
  expect(firstDelay).toBeLessThan(10000)
  advance(firstDelay)
  const shield = game['swimPickup']!
  expect(shield.power).toBe('immunity')
  const oldPosition = { x: shield.x, y: shield.y }
  advance(200)
  expect({ x: shield.x, y: shield.y }).not.toEqual(oldPosition)
  swimInto(shield)
  expect(game['swimPickup']).toBeNull()
  expect(player.powerUntil.immunity).toBe(game['now'] + SWIM_POWER_MS)

  swimInto(game['words'].find((word) => !player.choices.includes(word.text))!)
  expect(player.stunUntil).toBe(0)
  aim(player, 355, 300, Math.PI, false)
  aim(rival, 300, 300, 0)
  game['resolveSwimmerBites']()
  expect(player.stunUntil).toBe(0)

  advance(game['nextSwimPickupAt'] - game['now'])
  expect(player.powerUntil.immunity).toBe(0)
  const boost = game['swimPickup']!
  expect(boost.power).toBe('radioactive')
  player.x = 300
  player.jx = 1
  game['placePlayers'](0.01)
  const normalStep = player.x - 300
  swimInto(boost)
  expect(player.powerUntil.radioactive).toBe(game['now'] + SWIM_POWER_MS)
  const before = player.x
  game['placePlayers'](0.01)
  expect(player.x - before).toBeCloseTo(normalStep * 1.2)
  player.jx = 0
  advance(SWIM_POWER_MS)
  expect(player.powerUntil.radioactive).toBe(0)
  stage.destroy({ children: true })
})
