import { Assets, CanvasTextMetrics, Sprite, Text, Texture, type Application } from 'pixi.js'
import { afterEach, expect, it, vi } from 'vitest'
import { AssetLoader } from '@/lib/pixi-engine/assets/AssetLoader'
import { EventBus } from '@/lib/pixi-engine/core/EventBus'
import type { GameStateManager } from '@/lib/pixi-engine/core/GameStateManager'
import type { PowerUpManager } from '@/lib/pixi-engine/game/PowerUpManager'
import { TransitionScreen } from '@/lib/pixi-engine/ui/TransitionScreen'
import { PowerupSpinWheel } from '@/lib/pixi-engine/ui/PowerupSpinWheel'
import { getThemeConfig, sceneBackgroundUrl } from '@/lib/themes'

afterEach(() => vi.restoreAllMocks())

it.each(['default', 'forest', 'dark'] as const)('uses the %s theme scene and ink for turn transitions', async (id) => {
  const load = vi.spyOn(Assets as { load(url: string): Promise<Texture> }, 'load').mockResolvedValue(Texture.WHITE)
  const theme = getThemeConfig(id)
  const screen = new TransitionScreen(
    { screen: { width: 980, height: 893 } } as Application,
    new EventBus(false),
    {} as PowerUpManager,
    {} as GameStateManager,
    AssetLoader,
    theme
  )

  try {
    const pending = screen.show({ type: 'turn', message: 'Team 2', questionCounter: { current: 17, total: 80 } })
    await Promise.resolve()
    expect(load).toHaveBeenCalledWith(sceneBackgroundUrl(id))
    const background = screen.children.find((child) => child instanceof Sprite)
    expect(background?.visible).toBe(true)
    expect(background?.width).toBeGreaterThanOrEqual(980)
    expect(background?.height).toBeGreaterThanOrEqual(893)
    const counter = screen.children.find((child) => child instanceof Text && child.text === 'Question 17 of 80') as Text
    expect(counter.visible).toBe(true)
    expect(counter.style.fill).toBe(theme.pixiConfig.headingColor)
    screen.hide()
    await pending
  } finally {
    screen.destroy({ children: true })
  }
})

it('removes a completed wheel before a guaranteed power-up announcement', async () => {
  vi.spyOn(Assets as { load(url: string): Promise<Texture> }, 'load').mockResolvedValue(Texture.WHITE)
  vi.spyOn(CanvasTextMetrics, 'measureText').mockReturnValue({ width: 80, height: 25 } as ReturnType<typeof CanvasTextMetrics.measureText>)
  const screen = new TransitionScreen(
    { screen: { width: 900, height: 600 } } as Application,
    new EventBus(false),
    {} as PowerUpManager,
    {} as GameStateManager,
    AssetLoader,
    getThemeConfig('default'),
  )
  try {
    const spin = screen.show({
      type: 'turn', triggerPowerupRoll: true,
      powerupWheelSegments: [{ id: 'double_points', displayName: 'Double Points' }],
    })
    const wheel = screen.children.find((child) => child instanceof PowerupSpinWheel)!
    expect(wheel).toBeDefined()
    wheel['onSpinComplete']?.()
    await spin
    expect(wheel.destroyed).toBe(true)

    const announcement = screen.show({ type: 'turn', message: 'Team 2 gets Double Points!' })
    screen.onResize()
    expect(screen.children.some((child) => child instanceof PowerupSpinWheel)).toBe(false)
    const message = screen.children.find((child) => child instanceof Text && child.text === 'Team 2 gets Double Points!')
    expect(message?.position.y).toBe(240)
    screen.hide()
    await announcement
  } finally {
    screen.destroy({ children: true })
  }
})
