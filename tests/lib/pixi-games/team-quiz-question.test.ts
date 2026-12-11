import { Assets, CanvasTextMetrics, Container, Rectangle, Text, Texture } from 'pixi.js'
import { GifSource, GifSprite, type GifFrame } from 'pixi.js/gif'
import { afterEach, expect, it, vi } from 'vitest'
import { AssetLoader } from '@/lib/pixi-engine/assets/AssetLoader'
import { EventBus } from '@/lib/pixi-engine/core/EventBus'
import type { PixiApplication } from '@/lib/pixi-engine/core/PixiApplication'
import { MultipleChoiceLayoutManager } from '@/lib/pixi-games/multiple-choice/managers/MultipleChoiceLayoutManager'
import { MultipleChoiceUIManager } from '@/lib/pixi-games/multiple-choice/managers/MultipleChoiceUIManager'
import { QuestionScene } from '@/lib/pixi-games/multiple-choice/scenes/QuestionScene'
import { getPixiThemeConfig } from '@/lib/themes'

const app = { getScreenSize: () => ({ width: 900, height: 570 }) } as PixiApplication
const theme = getPixiThemeConfig('default')

afterEach(() => vi.restoreAllMocks())

it('retries missing question GIFs and only displays the current question’s result', async () => {
  const firstUrl = '/test/first.GIF?size=small'
  const secondUrl = '/test/second.gif'
  const source = new GifSource([{ texture: Texture.WHITE as unknown as GifFrame['texture'], start: 0, end: 100 }])
  const requests = new Map<string, () => void>()
  const load = vi.spyOn(Assets as { load(asset: { src: string }): Promise<unknown> }, 'load')
    .mockImplementation(({ src }) => new Promise((resolve) => {
      requests.set(src, () => {
        Assets.cache.set(src, source)
        resolve(source)
      })
    }))
  const getDisplay = AssetLoader.getDisplayObject.bind(AssetLoader)
  const display = vi.spyOn(AssetLoader, 'getDisplayObject').mockImplementation((url) => {
    const sprite = getDisplay(url)
    if (sprite instanceof GifSprite) sprite.autoUpdate = false
    return sprite
  })
  const scene = new QuestionScene(app, new EventBus(false), AssetLoader, theme)
  try {
    scene.updateQuestion('First question', firstUrl)
    scene.updateQuestion('Second question', secondUrl)
    const layout = new MultipleChoiceLayoutManager(900, 570).getLayoutParams()
    scene.updateLayout(null, new Rectangle(100, 0, 600, 300), layout, 900)
    expect(load).toHaveBeenCalledWith({ src: firstUrl, loadParser: 'gifLoader' })
    requests.get(firstUrl)!()
    await Promise.resolve()
    expect(scene.currentQuestionMedia).toBeNull()
    expect(display).toHaveBeenCalledTimes(2)
    requests.get(secondUrl)!()
    await Promise.resolve()
    const gif = scene.currentQuestionMedia as GifSprite | null
    expect(gif).toBeInstanceOf(GifSprite)
    expect(gif?.playing).toBe(true)
    expect(gif?.visible).toBe(true)
    expect(gif?.x).toBe(400)
  } finally {
    scene.destroy()
    Assets.cache.remove(firstUrl)
    Assets.cache.remove(secondUrl)
  }
})

it('fits wrapped questions with padding above the text and below it before the answers', () => {
  vi.spyOn(CanvasTextMetrics, 'measureText').mockReturnValue({ width: 440, height: 105 } as ReturnType<typeof CanvasTextMetrics.measureText>)
  const scene = new QuestionScene(app, new EventBus(false), AssetLoader, theme)
  const panel = new Container()
  try {
    scene.updateQuestion('This is a longer question that wraps onto multiple lines.')
    MultipleChoiceUIManager.prototype['_addQuestionToButtonContainer'].call(
      { scene, themeConfig: theme } as unknown as MultipleChoiceUIManager, panel, 800, 110, 38,
    )
    const text = panel.children[0] as Text
    expect(text.y - text.height / 2).toBeCloseTo(18)
    expect(110 - (text.y + text.height / 2)).toBeCloseTo(18)
  } finally {
    panel.destroy({ children: true })
    scene.destroy({ children: true })
  }
})
