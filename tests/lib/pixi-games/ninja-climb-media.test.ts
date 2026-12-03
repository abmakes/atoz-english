import { Assets, Texture, type Ticker } from 'pixi.js'
import { GifSource, GifSprite, type GifFrame } from 'pixi.js/gif'
import { expect, it, vi } from 'vitest'
import { AssetLoader } from '@/lib/pixi-engine/assets/AssetLoader'
import { EventBus } from '@/lib/pixi-engine/core/EventBus'
import type { PixiApplication } from '@/lib/pixi-engine/core/PixiApplication'
import { getPixiThemeConfig } from '@/lib/themes'
import { NinjaClimbLayoutManager } from '@/lib/pixi-games/ninja-climb/managers/NinjaClimbLayoutManager'
import { NinjaClimbUIManager } from '@/lib/pixi-games/ninja-climb/managers/NinjaClimbUIManager'

it('starts fresh playback from a cached GIF source and stops it when the question clears', async () => {
  const url = '/test/ninja-climb.gif'
  const source = new GifSource([
    { texture: Texture.WHITE as unknown as GifFrame['texture'], start: 0, end: 50 },
    { texture: Texture.EMPTY as unknown as GifFrame['texture'], start: 50, end: 100 },
  ])
  Assets.cache.set(url, source)
  const getDisplay = AssetLoader.getDisplayObject.bind(AssetLoader)
  const display = vi.spyOn(AssetLoader, 'getDisplayObject').mockImplementation((key) => {
    const sprite = getDisplay(key)
    if (sprite instanceof GifSprite) sprite.autoUpdate = false
    return sprite
  })
  const ui = new NinjaClimbUIManager(
    { getScreenSize: () => ({ width: 1200, height: 700 }) } as PixiApplication,
    new EventBus(false),
    AssetLoader,
    getPixiThemeConfig('default'),
    new NinjaClimbLayoutManager(1200, 700)
  )
  // Keep font measurement out of the headless test. Drive the GIF ticker directly.
  vi.spyOn(ui as unknown as { _layoutAll(): void }, '_layoutAll').mockImplementation(() => {})
  try {
    const counter = { current: 1, total: 2 }
    await ui.showQuestion('What is moving?', url, [], 15_000, counter)
    const first = display.mock.results[0].value as GifSprite
    expect(first.playing).toBe(true)
    first.update({ deltaTime: 4 } as Ticker)
    expect(first.currentFrame).toBe(1)

    await ui.showQuestion('What happens next?', url, [], 15_000, counter)
    const second = display.mock.results[1].value as GifSprite
    expect(first.destroyed).toBe(true)
    expect(first.playing).toBe(false)
    expect(second).not.toBe(first)
    expect(second.currentFrame).toBe(0)
    expect(second.playing).toBe(true)
    ui.clearQuestionState()
    expect(second.destroyed).toBe(true)
    expect(Assets.get(url)).toBe(source)
  } finally {
    ui.destroy()
    display.mockRestore()
    Assets.cache.remove(url)
  }
})
