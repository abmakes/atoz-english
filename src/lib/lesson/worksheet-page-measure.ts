import { worksheetFont } from '@/lib/lesson/worksheet-fonts'
import { readWorksheetSectionStyle, type WorksheetSectionStyle } from '@/lib/lesson/worksheet-style'

/**
 * Printable column from WorksheetPaper's @page rule (10mm side margins)
 * and the 13mm footer reserve inside the 10mm / 5mm vertical margins.
 * 210 - 20 = 190. 297 - 10 - 5 - 13 = 269.
 */
export const A4_CONTENT_WIDTH_MM = 190
export const A4_CONTENT_HEIGHT_MM = 269

/** Extra gap, in millimetres, when a section sets question spacing. Unset keeps the paper's own padding. */
export const QUESTION_SPACE_MM = {
  compact: 0.4,
  normal: 1.1,
  spacious: 3.2,
} as const

/** Space above and below a section heading and its instructions. */
export const SECTION_SPACE_PX = {
  compact: [4, 2],
  normal: [8, 4],
  spacious: [16, 8],
} as const

export type FlowBlock = {
  /** Original worksheet row, when this block is a question. */
  index?: number
  height: number
  top: number
  /** Answer key starts on a fresh sheet. */
  breakBefore?: boolean
  /** Section headings stay with the following question. */
  keepWithNext?: boolean
}

export type PageMark = {
  page: number
  top: number
}

export type PageEstimate = {
  pages: Record<number, number>
  marks: PageMark[]
  reliable: boolean
}

const BANK = { left: 'flex-start', center: 'center', right: 'flex-end' } as const

export function pageHeightForWidth(contentWidthPx: number): number {
  if (!Number.isFinite(contentWidthPx) || contentWidthPx <= 0) return 0
  return (contentWidthPx * A4_CONTENT_HEIGHT_MM) / A4_CONTENT_WIDTH_MM
}

export function pagesSignature(pages: Record<number, number>): string {
  return Object.keys(pages)
    .map(Number)
    .sort((a, b) => a - b)
    .map((index) => `${index}:${pages[index]}`)
    .join('|')
}

/** The saved section style, or nothing when the stored value does not match the schema. */
export function readSectionStyle(item: object | null | undefined): WorksheetSectionStyle | undefined {
  if (!item) return undefined
  return readWorksheetSectionStyle((item as { sectionStyle?: unknown }).sectionStyle)
}

/** CSS variables for one section. Omitted fields keep the worksheet preset. */
export function sectionPaperVars(style: WorksheetSectionStyle | undefined): Record<string, string> | undefined {
  if (!style) return undefined
  const vars: Record<string, string> = {}
  if (style.headingFont) vars['--ws-heading'] = worksheetFont(style.headingFont)
  if (style.bodyFont) vars['--ws-body'] = worksheetFont(style.bodyFont)
  if (style.headingSize) vars['--ws-heading-size'] = `${style.headingSize}pt`
  if (style.bodySize) vars['--ws-body-size'] = `${style.bodySize}pt`
  if (style.alignment) {
    vars['--ws-align'] = style.alignment
    vars['--ws-bank'] = BANK[style.alignment]
  }
  if (style.lineSpacing) vars['--ws-line'] = String(style.lineSpacing)
  if (style.questionSpacing) vars['--ws-qspace'] = `${QUESTION_SPACE_MM[style.questionSpacing]}mm`
  if (style.sectionSpacing) {
    const [above, below] = SECTION_SPACE_PX[style.sectionSpacing]
    vars['--ws-section-above'] = `${above}px`
    vars['--ws-section-below'] = `${below}px`
  }
  if (style.pictureRadius) vars['--ws-picture-radius'] = `${style.pictureRadius}px`
  return Object.keys(vars).length ? vars : undefined
}

function unreliable(): PageEstimate {
  return { pages: {}, marks: [], reliable: false }
}

/**
 * Walk measured blocks down an A4 column. Page numbers start at 1 and are keyed
 * by the original item index. A heading is kept with the next block unless that
 * block already forces a new page.
 */
export function paginateBlocks(blocks: readonly FlowBlock[], pageHeight: number): PageEstimate {
  if (!Number.isFinite(pageHeight) || pageHeight <= 0) return unreliable()
  if (blocks.some((block) => !Number.isFinite(block.height) || block.height < 0 || !Number.isFinite(block.top))) {
    return unreliable()
  }
  if (blocks.some((block) => block.index !== undefined && !Number.isInteger(block.index))) return unreliable()

  const pages: Record<number, number> = {}
  const marks: PageMark[] = []
  let page = 1
  let used = 0

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i]
    const next = blocks[i + 1]
    const keep = Boolean(block.keepWithNext && next && !next.breakBefore)
    const bundle = keep && next ? block.height + next.height : block.height
    const startsPage = (Boolean(block.breakBefore) && used > 0) || (used > 0 && used + bundle > pageHeight + 0.5)
    if (startsPage) {
      page += 1
      used = 0
      marks.push({ page, top: block.top })
    }
    if (Number.isInteger(block.index)) pages[block.index as number] = page
    used += block.height
  }

  return { pages, marks, reliable: true }
}

function cssPx(value: string): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function topWithin(el: HTMLElement, root: HTMLElement): number {
  const rootRect = root.getBoundingClientRect()
  const rect = el.getBoundingClientRect()
  const scale = root.offsetHeight > 0 ? rootRect.height / root.offsetHeight : 1
  if (!(scale > 0) || !Number.isFinite(scale)) return 0
  return Math.max(0, (rect.top - rootRect.top) / scale)
}

/** Row tools sit beside the line on screen. Page count uses the printed line, photo, and section spacing. */
function printedItemHeight(row: HTMLElement, pxPerMm: number): number {
  if (!row.querySelector('.ws-row-tools')) return row.offsetHeight
  const content = Math.max(
    row.querySelector<HTMLElement>('.worksheet-body')?.offsetHeight ?? 0,
    row.querySelector<HTMLElement>('.worksheet-photo')?.offsetHeight ?? 0,
    row.querySelector<HTMLElement>('.worksheet-num')?.offsetHeight ?? 0,
  )
  const raw = getComputedStyle(row).getPropertyValue('--ws-qspace').trim()
  const parsed = raw.endsWith('mm') ? Number.parseFloat(raw) : 1.1
  const qspaceMm = Number.isFinite(parsed) && parsed >= 0 ? parsed : 1.1
  return content + qspaceMm * pxPerMm * 2
}

/** Measure the on-screen paper the same way the page guides do. */
export function measurePaper(root: HTMLElement): PageEstimate {
  const width = root.clientWidth
  // The phone layout reflows text. Its line breaks cannot predict A4 pages.
  if (width < 640) return { pages: {}, marks: [], reliable: true }
  const pageHeight = pageHeightForWidth(width)
  if (!(pageHeight > 0)) return paginateBlocks([], 0)
  const pxPerMm = width / A4_CONTENT_WIDTH_MM
  const blocks: FlowBlock[] = []
  const header = root.querySelector<HTMLElement>('[data-ws-flow="header"]')
  if (header) {
    const style = getComputedStyle(header)
    blocks.push({
      height: header.offsetHeight + cssPx(style.marginTop) + cssPx(style.marginBottom),
      top: topWithin(header, root),
      keepWithNext: true,
    })
  }
  root.querySelectorAll<HTMLElement>('[data-ws-flow="section"]').forEach((section) => {
    if (section.classList.contains('no-print')) return
    const head = section.querySelector<HTMLElement>('[data-ws-flow="head"]')
    const rows = [...section.querySelectorAll<HTMLElement>('[data-ws-index]')]
      .filter((row) => !row.classList.contains('is-held'))
    if (!rows.length) return
    if (head) {
      const headStyle = getComputedStyle(head)
      blocks.push({
        height: cssPx(getComputedStyle(section).marginTop) + head.offsetHeight + cssPx(headStyle.marginBottom),
        top: topWithin(head, root),
        keepWithNext: true,
      })
    }
    rows.forEach((row) => {
      const index = Number(row.dataset.wsIndex)
      if (!Number.isInteger(index)) return
      blocks.push({ index, height: printedItemHeight(row, pxPerMm), top: topWithin(row, root) })
    })
  })
  const key = root.querySelector<HTMLElement>('[data-ws-flow="key"]')
  if (key) {
    blocks.push({ height: key.offsetHeight, top: topWithin(key, root), breakBefore: true })
  }
  const itemBlocks = blocks.filter((block) => typeof block.index === 'number')
  if (itemBlocks.length > 0 && itemBlocks.every((block) => block.height <= 0)) {
    return { pages: {}, marks: [], reliable: false }
  }
  return paginateBlocks(blocks, pageHeight)
}

/** Cuts the paper into A4 slices. A mark starts a page; a slice never runs past one page. */
export function worksheetPageSlices(
  contentHeight: number,
  marks: readonly number[],
  pageHeight: number,
): Array<{ top: number; height: number }> {
  const height = Math.max(0, contentHeight)
  const limit = pageHeight > 0 ? pageHeight : height
  const cuts = [0]
  for (const mark of [...marks].sort((a, b) => a - b)) {
    if (mark > cuts[cuts.length - 1] + 0.5 && mark < height - 0.5) cuts.push(mark)
  }
  if (height > cuts[cuts.length - 1] + 0.5) cuts.push(height)
  const slices: Array<{ top: number; height: number }> = []
  for (let i = 0; i < cuts.length - 1; i += 1) {
    let top = cuts[i]
    const end = cuts[i + 1]
    while (top < end - 0.5) {
      const sliceHeight = Math.min(limit > 0 ? limit : end - top, end - top)
      slices.push({ top, height: sliceHeight })
      top += sliceHeight
    }
  }
  return slices.length ? slices : [{ top: 0, height: Math.min(limit || 1, height || limit || 1) }]
}
