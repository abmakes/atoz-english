import { Container, Text } from 'pixi.js'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NinjaClimbGuide } from '@/lib/pixi-games/ninja-climb/managers/NinjaClimbGuide'

function control(guide: NinjaClimbGuide, name: string): Container {
  const content = guide.view.children[1] as Container
  const control = content.children.find((child) =>
    child.children?.some((part) => part instanceof Text && part.text === name)
  )
  if (!control) throw new Error(`Missing control: ${name}`)
  return control
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Ninja Climb prompts', () => {
  it('waits for Start Climb and hides the tutorial when it is pressed', async () => {
    const guide = new NinjaClimbGuide(new Map())
    const tutorial = guide.tutorial([], [], 1_000)
    expect(guide.view.visible).toBe(true)
    expect(guide.view.children[1].children.some((item) =>
      item instanceof Text && item.text.includes('Summit at 1,000 pts')
    )).toBe(true)
    control(guide, 'Start Climb').emit('pointertap', undefined as never)
    await expect(tutorial).resolves.toBe(true)
    expect(guide.view.visible).toBe(false)
  })

  it('resolves a submitted power once, even just before the timeout', async () => {
    vi.useFakeTimers()
    const guide = new NinjaClimbGuide(new Map())
    const grant = vi.fn()
    const award = guide.offer('Blue', ['rope', 'smoke']).then(grant)
    expect(control(guide, 'Submit').eventMode).toBe('none')
    await vi.advanceTimersByTimeAsync(7999)
    control(guide, 'Smoke').emit('pointertap', undefined as never)
    control(guide, 'Submit').emit('pointertap', undefined as never)
    await vi.advanceTimersByTimeAsync(1)
    await award
    expect(grant).toHaveBeenCalledExactlyOnceWith('smoke')
    expect(vi.getTimerCount()).toBe(0)
  })

  it('confirms a selection at timeout and auto-selects when nothing is highlighted', async () => {
    vi.useFakeTimers()
    vi.spyOn(Math, 'random').mockReturnValue(0)
    const guide = new NinjaClimbGuide(new Map())
    const selected = guide.offer('Blue', ['rope', 'smoke'])
    control(guide, 'Smoke').emit('pointertap', undefined as never)
    await vi.advanceTimersByTimeAsync(8000)
    await expect(selected).resolves.toBe('smoke')
    const automatic = guide.offer('Red', ['rope', 'smoke'])
    await vi.advanceTimersByTimeAsync(8000)
    await expect(automatic).resolves.toBe('rope')
  })

  it('cancels a pending reward and its timers on exit', async () => {
    vi.useFakeTimers()
    const guide = new NinjaClimbGuide(new Map())
    const pending = guide.offer('Blue', ['rope'])
    guide.cancel()
    await expect(pending).resolves.toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})
