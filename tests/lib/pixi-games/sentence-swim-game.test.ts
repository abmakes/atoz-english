import { CanvasTextMetrics, Container, Rectangle, type Application, type Ticker } from 'pixi.js'
import { afterEach, expect, it, vi } from 'vitest'
import { WordChompersGame, type WordChompersHooks, type WordChompersOptions } from '@/lib/pixi-games/word-chompers/WordChompersGame'
import { STUN_MS, type SwimMatchSettings } from '@/lib/pixi-games/word-chompers/round'
import { swimDocksFor } from '@/lib/pixi-games/word-chompers/swimDocks'
import { SWIM_POWER_MS } from '@/lib/pixi-games/word-chompers/swimPowerups'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function makeSwim(options: Partial<WordChompersOptions> = {}, hooks: WordChompersHooks = {}) {
  let seed = 372
  vi.spyOn(Math, 'random').mockImplementation(() => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  })
  vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((text) =>
    ({ width: text.length * 9, height: 18 }) as ReturnType<typeof CanvasTextMetrics.measureText>
  )
  const window = new EventTarget()
  vi.stubGlobal('window', window)
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) })
  const captured = new Set<number>()
  const canvas = Object.assign(new EventTarget(), {
    setPointerCapture: (id: number) => captured.add(id),
    hasPointerCapture: (id: number) => captured.has(id),
    releasePointerCapture: (id: number) => captured.delete(id),
  })
  const pointer = (type: string, pointerId: number, clientX = 0, clientY = 0) => {
    canvas.dispatchEvent(Object.assign(new Event(type), { pointerId, clientX, clientY, button: 0 }))
  }
  const stage = new Container()
  const app = {
    stage,
    canvas,
    screen: new Rectangle(0, 0, 900, 600),
    renderer: {
      off: vi.fn(),
      events: {
        mapPositionToPoint: (point: { x: number; y: number }, x: number, y: number) => Object.assign(point, { x, y }),
      },
    },
  } as unknown as Application
  const onSwimRound = vi.fn()
  const onSwimComplete = vi.fn()
  const game = new WordChompersGame(app, {
    mode: 'swim', focus: 'present-simple', biteKind: 'verb', players: 4, sounds: false, swimInput: 'touch', ...options,
  }, { onSwimRound, onSwimComplete, ...hooks })

  // Build the real game objects without a renderer or asset loader.
  game['prepareQueue']()
  game['buildStage']()
  game['buildPlayers']()
  game['layout']()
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
  return { stage, game, advance, aim, swimInto, player, onSwimRound, onSwimComplete, pointer, captured, window }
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

it('steers four fixed sticks from off-center presses and releases each touch independently', () => {
  const { game, pointer, captured } = makeSwim()
  const players = game['players']
  const docks = game['swimDocks']
  const starts = [[12, 588], [888, 588], [12, 12], [888, 12]]
  const swipes = [[0, -45], [-45, 0], [0, 45], [45, 0]]
  for (const [index, [x, y]] of starts.entries()) {
    const player = players[index]
    expect(player.joy.children[0].width).toBeCloseTo(docks[index].radius * 2 + 3)
    pointer('pointerdown', index + 1, x, y)
    pointer('pointermove', index + 1, x + 2, y + 2)
    expect([player.jx, player.jy]).toEqual([0, 0])
  }
  expect(captured).toEqual(new Set([1, 2, 3, 4]))
  for (const [index, [dx, dy]] of swipes.entries()) {
    const [x, y] = starts[index]
    pointer('pointermove', index + 1, x + dx, y + dy)
    const player = players[index]
    expect(player.jx).toBeCloseTo(Math.sign(dx) * 0.9)
    expect(player.jy).toBeCloseTo(Math.sign(dy) * 0.9)
    expect(player.joy.x).toBe(docks[index].x)
    expect(player.joy.y).toBe(docks[index].y)
    expect(player.knob?.x).toBeCloseTo(Math.sign(dx) * docks[index].radius * 0.6)
    expect(player.knob?.y).toBeCloseTo(Math.sign(dy) * docks[index].radius * 0.6)
  }
  pointer('pointercancel', 3)
  captured.delete(4)
  pointer('lostpointercapture', 4)
  expect(captured).toEqual(new Set([1, 2]))
  expect(players.map(({ jx, jy }) => Math.hypot(jx, jy))).toEqual([0.9, 0.9, 0, 0])
  game.destroy()
  expect(captured.size).toBe(0)
})

it('lets all four sticks accept new touches in round two after missed releases', () => {
  const { game, advance, pointer, captured, window, onSwimRound } = makeSwim()
  const docks = game['swimDocks']
  const pressAll = (firstId: number) => {
    for (const [index, { x, y }] of docks.entries()) pointer('pointerdown', firstId + index, x, y)
  }
  pressAll(1)
  pointer('pointerup', 1)
  expect(captured).toEqual(new Set([2, 3, 4]))

  advance(game['phaseUntil'] - game['now'])
  expect(captured.size).toBe(0)
  advance(1800)
  expect(onSwimRound).toHaveBeenLastCalledWith(2)
  pressAll(5)
  for (const [index, { x, y }] of docks.entries()) pointer('pointermove', 5 + index, x + 20, y + 20)
  advance(2100 + 16)
  expect(game['players'].every(({ swimming }) => swimming)).toBe(true)

  game.setPaused(true)
  expect(captured.size).toBe(0)
  game.setPaused(false)
  pressAll(9)
  expect(captured).toEqual(new Set([9, 10, 11, 12]))
  window.dispatchEvent(new Event('blur'))
  expect(captured.size).toBe(0)
  game.destroy()
})

it('waits for the round celebration to advance and reports every tied winner', () => {
  const onSwimRoundResult = vi.fn()
  const { game, advance, onSwimRound, onSwimComplete } = makeSwim(
    { swimMatchSettings: { rounds: 2, secondsPerRound: 30 } }, { onSwimRoundResult },
  )
  const players = game['players']
  players[0].built = 2
  players[2].built = 2
  advance(30_000)
  expect(onSwimRoundResult).toHaveBeenLastCalledWith({
    round: 1,
    scores: [
      { player: 1, sentences: 2, winner: true },
      { player: 2, sentences: 0, winner: false },
      { player: 3, sentences: 2, winner: true },
      { player: 4, sentences: 0, winner: false },
    ],
  })
  advance(5_000)
  expect(onSwimRound).toHaveBeenCalledTimes(1)
  game.advanceSwimRound()
  game.advanceSwimRound()
  expect(onSwimRound).toHaveBeenLastCalledWith(2)
  advance(2100 + 30_000)
  expect(onSwimRoundResult).toHaveBeenLastCalledWith({
    round: 2,
    scores: players.map(({ index }) => ({ player: index + 1, sentences: 0, winner: false })),
  })
  expect(onSwimComplete).not.toHaveBeenCalled()
  game.advanceSwimRound()
  expect(onSwimComplete).toHaveBeenCalledExactlyOnceWith([
    { player: 1, roundsWon: 1, sentences: 0 },
    { player: 2, roundsWon: 0, sentences: 0 },
    { player: 3, roundsWon: 1, sentences: 0 },
    { player: 4, roundsWon: 0, sentences: 0 },
  ])
  game.destroy()
})

it('leaves waves behind actual movement and lets them fade while stopped', () => {
  const { game, advance, player } = makeSwim()
  const wake = game['swimWake']!
  player.x = 400
  player.y = 320
  player.jx = 0.9
  advance(100)
  expect(wake['ripples']).toHaveLength(1)
  expect(wake['ripples'][0].x).toBeLessThan(player.x)
  player.jx = 0
  advance(500)
  expect(wake['ripples']).toHaveLength(0)
  player.x = 12
  player.y = 320
  player.jx = -0.9
  advance(100)
  expect(wake['ripples']).toHaveLength(0)
  game.destroy()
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
