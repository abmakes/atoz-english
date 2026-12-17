import { afterEach, describe, expect, it, vi } from 'vitest'
import { printWorksheet } from '@/lib/lesson/print-worksheet'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('worksheet print preparation', () => {
  it('waits for the selected fonts after mounting the answer key', async () => {
    const events: string[] = []
    vi.stubGlobal('document', {
      querySelectorAll: () => [],
      fonts: { get ready() { return Promise.resolve().then(() => events.push('fonts ready')) } },
    })
    vi.stubGlobal('window', { print: () => events.push('print') })
    await printWorksheet(true, show => events.push(show ? 'mount key' : 'clear key'))
    expect(events).toEqual(['mount key', 'fonts ready', 'print', 'clear key'])
  })
  it('shows the key only for the selected print job and waits for the image', async () => {
    const sequence: string[] = []
    const decode = vi.fn(async () => { sequence.push('loaded') })
    vi.stubGlobal('document', { querySelectorAll: () => [{ decode }] })
    vi.stubGlobal('window', { print: () => sequence.push('print') })
    await printWorksheet(true, show => sequence.push(show ? 'teacher' : 'student'))
    await printWorksheet(false, show => sequence.push(show ? 'teacher' : 'student'))
    expect(sequence).toEqual(['loaded', 'teacher', 'print', 'student', 'loaded', 'student', 'print', 'student'])
  })

  it('does not silently print a missing clue', async () => {
    const print = vi.fn()
    vi.stubGlobal('window', { print })
    vi.stubGlobal('document', { querySelectorAll: () => [{ decode: () => Promise.reject(new Error('404')) }] })
    await expect(printWorksheet(true, vi.fn())).rejects.toThrow('picture did not load')
    expect(print).not.toHaveBeenCalled()
  })

  it('clears the key if printing fails', async () => {
    vi.stubGlobal('window', { print: () => { throw new Error('cancelled') } })
    vi.stubGlobal('document', { querySelectorAll: () => [] })
    const key = vi.fn()
    await expect(printWorksheet(true, key)).rejects.toThrow('cancelled')
    expect(key).toHaveBeenLastCalledWith(false)
  })
})
