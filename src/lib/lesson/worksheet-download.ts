'use client'

import { Document, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from 'docx'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { worksheetExportBlocks, type WorksheetExportBlock } from '@/lib/lesson/worksheet-export'
import { measurePaper, pageHeightForWidth, worksheetPageSlices } from '@/lib/lesson/worksheet-page-measure'

function fileName(title: string, extension: string) {
  const slug = title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)
  return `${slug || 'worksheet'}.${extension}`
}

function save(bytes: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

async function rasterize(url: string): Promise<{ data: Uint8Array; width: number; height: number } | null> {
  try {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('image'))
      image.src = url
    })
    const width = Math.min(image.naturalWidth || 640, 1200)
    const height = Math.max(1, Math.round(((image.naturalHeight || 480) / (image.naturalWidth || 640)) * width))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(image, 0, 0, width, height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return null
    return { data: new Uint8Array(await blob.arrayBuffer()), width, height }
  } catch {
    return null
  }
}

async function wordFile(blocks: readonly WorksheetExportBlock[], title: string) {
  const pictures = new Map<string, { data: Uint8Array; width: number; height: number }>()
  for (const block of blocks) {
    if (block.kind === 'picture' && !pictures.has(block.url)) {
      const image = await rasterize(block.url)
      if (image) pictures.set(block.url, image)
    }
  }
  const children: Paragraph[] = []
  for (const block of blocks) {
    if (block.kind === 'title') {
      children.push(new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(block.text)] }))
    } else if (block.kind === 'heading' || block.kind === 'key-heading') {
      children.push(new Paragraph({
        heading: HeadingLevel.HEADING_1,
        children: [new TextRun(block.kind === 'key-heading' ? 'Answer key' : block.text)],
      }))
    } else if (block.kind === 'note') {
      children.push(new Paragraph({ children: [new TextRun({ text: block.text, italics: true })] }))
    } else if (block.kind === 'picture') {
      const image = pictures.get(block.url)
      const display = block.size === 'half' ? 320 : 210
      if (image) {
        const height = Math.max(40, Math.round(display * (image.height / image.width)))
        children.push(new Paragraph({
          children: [new ImageRun({
            type: 'png',
            data: image.data,
            transformation: { width: display, height },
            altText: { title: 'Section picture', description: 'Section picture', name: 'Section picture' },
          })],
        }))
      } else {
        children.push(new Paragraph({ children: [new TextRun(`[Picture on the ${block.side}]`)] }))
      }
    } else if (block.kind === 'question') {
      children.push(new Paragraph({ children: [new TextRun(`${block.number}. ${block.line}`)] }))
      block.choices.forEach((choice, index) => {
        children.push(new Paragraph({ children: [new TextRun(`${String.fromCharCode(65 + index)}. ${choice}`)] }))
      })
    } else {
      children.push(new Paragraph({ children: [new TextRun(`${block.heading} ${block.number}. ${block.answer}`)] }))
    }
  }
  const document = new Document({ sections: [{ children }] })
  return { blob: await Packer.toBlob(document), name: fileName(title, 'docx') }
}

function preparePrintSheet(source: HTMLElement) {
  const host = document.createElement('div')
  host.className = 'ws-pdf-host'
  host.setAttribute('aria-hidden', 'true')
  const sheet = source.cloneNode(true) as HTMLElement
  sheet.classList.remove('ws-edit', 'ws-preview')
  sheet.classList.add('ws-pdf')
  sheet.querySelectorAll('.no-print').forEach((node) => node.remove())
  sheet.querySelectorAll('.is-held').forEach((node) => node.remove())
  sheet.querySelectorAll('img').forEach((image) => {
    image.crossOrigin = 'anonymous'
  })
  host.append(sheet)
  document.body.append(host)
  return { host, sheet }
}

function paintPage(
  content: HTMLCanvasElement,
  footer: HTMLCanvasElement | null,
  slice: { top: number; height: number },
  layout: { scaleX: number; scaleY: number; padLeft: number; padTop: number; pageWidth: number; pageHeight: number; footerWidth: number; footerHeight: number },
) {
  const page = document.createElement('canvas')
  page.width = layout.pageWidth
  page.height = layout.pageHeight
  const context = page.getContext('2d')
  if (!context) throw new Error('Could not draw the PDF page.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, page.width, page.height)
  const sourceY = Math.round(slice.top * layout.scaleY)
  const sourceHeight = Math.min(Math.round(slice.height * layout.scaleY), content.height - sourceY)
  if (sourceHeight > 0) {
    context.drawImage(
      content,
      0, sourceY, content.width, sourceHeight,
      Math.round(layout.padLeft), Math.round(layout.padTop), content.width, sourceHeight,
    )
  }
  if (footer && layout.footerHeight > 0) {
    const y = page.height - Math.round(layout.pageWidth * (5 / 210)) - layout.footerHeight
    context.drawImage(footer, Math.round(layout.padLeft), y, layout.footerWidth, layout.footerHeight)
  }
  return page
}

/** A PDF of the designed paper: the same type, rules, and pictures as the sheet. */
async function designedPdf(title: string) {
  const source = document.querySelector<HTMLElement>('.ws-canvas .worksheet')
  if (!source) throw new Error('The worksheet is not on the page.')
  const { host, sheet } = preparePrintSheet(source)
  try {
    if (document.fonts) await document.fonts.ready
    await Promise.all([...sheet.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined)))
    const content = sheet.querySelector<HTMLElement>('.worksheet-content')
    const footer = sheet.querySelector<HTMLElement>('.worksheet-footer')
    if (!content || content.clientWidth < 1) throw new Error('The worksheet has no pages to download.')
    const estimate = measurePaper(content)
    const pageHeight = pageHeightForWidth(content.clientWidth)
    const slices = worksheetPageSlices(content.scrollHeight, estimate.reliable ? estimate.marks.map((mark) => mark.top) : [], pageHeight)
    const { default: html2canvas } = await import('html2canvas')
    const { jsPDF } = await import('jspdf')
    const captureScale = 2
    const paint = {
      scale: captureScale,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      width: content.scrollWidth,
      height: content.scrollHeight,
      windowWidth: Math.max(sheet.scrollWidth, content.scrollWidth),
      windowHeight: Math.max(sheet.scrollHeight, content.scrollHeight),
      scrollX: 0,
      scrollY: 0,
    }
    const contentCanvas = await html2canvas(content, paint)
    const footerCanvas = footer
      ? await html2canvas(footer, { scale: captureScale, backgroundColor: '#ffffff', useCORS: true, logging: false })
      : null
    const scaleX = contentCanvas.width / content.offsetWidth
    const scaleY = contentCanvas.height / content.offsetHeight
    const sheetRect = sheet.getBoundingClientRect()
    const contentRect = content.getBoundingClientRect()
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
    pdf.setProperties({ title: title.trim() || 'Worksheet' })
    slices.forEach((slice, index) => {
      if (index > 0) pdf.addPage()
      const page = paintPage(contentCanvas, footerCanvas, slice, {
        scaleX,
        scaleY,
        padLeft: (contentRect.left - sheetRect.left) * scaleX,
        padTop: (contentRect.top - sheetRect.top) * scaleY,
        pageWidth: Math.round(sheet.offsetWidth * captureScale),
        pageHeight: Math.round(sheet.offsetWidth * (297 / 210) * captureScale),
        footerWidth: footerCanvas?.width ?? 0,
        footerHeight: footerCanvas?.height ?? 0,
      })
      pdf.addImage(page, 'PNG', 0, 0, 210, 297)
    })
    save(pdf.output('arraybuffer'), fileName(title, 'pdf'), 'application/pdf')
  } finally {
    host.remove()
  }
}

export async function downloadWorksheetFile(
  kind: 'pdf' | 'docx',
  title: string,
  items: readonly WorksheetItem[],
) {
  if (kind === 'pdf') {
    await designedPdf(title)
    return
  }
  const word = await wordFile(worksheetExportBlocks(title, items), title)
  save(word.blob, word.name, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
}
