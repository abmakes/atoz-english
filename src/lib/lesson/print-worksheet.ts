import { flushSync } from 'react-dom'

// The answer key is present only for the explicit teacher print action.
// Don't let an unfinished image download silently remove a question's only clue.
export async function printWorksheet(includeKey: boolean, setKey: (show: boolean) => void) {
  const images = Array.from(document.querySelectorAll<HTMLImageElement>('.worksheet-item:not(.is-held) .worksheet-photo'))
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      Promise.all(images.map(image => image.decode())),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Image timeout')), 10000)
      }),
    ])
  } catch {
    throw new Error('A worksheet picture did not load. Retry, replace it or leave that question off the page.')
  } finally {
    clearTimeout(timer)
  }
  flushSync(() => setKey(includeKey))
  try {
    // A change of preset or mounting the key may start a new font download.
    if (document.fonts) await document.fonts.ready
    window.print()
  } finally {
    setKey(false)
  }
}
