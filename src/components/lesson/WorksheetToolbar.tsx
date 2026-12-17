'use client'

import React, { useEffect, useRef, useState } from 'react'
import { ArrowDown, CheckCheck, ChevronDown, Download, Eye, FileText, PanelLeft, PanelRight, Pencil, Printer } from 'lucide-react'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { isUnresolved } from '@/lib/lesson/worksheet-editor'
import { acceptAll } from '@/lib/lesson/worksheet-workspace'

type Props = {
  items: WorksheetItem[]
  editing?: boolean
  preview: boolean
  onPreview: (next: boolean) => void
  onChange: (items: WorksheetItem[]) => void
  disabled: boolean
  printDisabled: boolean
  onPrint: (key: boolean) => void
  onDownload: (kind: 'pdf' | 'docx') => void
  docxEnabled: boolean
  children: React.ReactNode
  onReview: (index: number) => void
  outline: boolean
  tools: boolean
  toggleOutline: () => void
  toggleTools: () => void
}

export default function WorksheetToolbar({
  items, editing, preview, onPreview, onChange, disabled, printDisabled, onPrint, onDownload, docxEnabled, children,
  onReview, outline, tools, toggleOutline, toggleTools,
}: Props) {
  const visible = items.filter(row => !row.held)
  const hasKey = visible.some(item => !item.example && item.answer?.trim())
  const accepted = visible.filter(row => row.accepted).length
  const flagged = visible.filter(isUnresolved).length
  const last = useRef<HTMLElement | null>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [printOpen, setPrintOpen] = useState(false)

  useEffect(() => {
    if (!printOpen) return
    function close(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setPrintOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setPrintOpen(false)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [printOpen])

  function reviewNext() {
    const rows = Array.from(document.querySelectorAll<HTMLElement>('.worksheet-item[data-ws-index]'))
    const start = last.current ? rows.indexOf(last.current) + 1 : 0
    const target = [...rows.slice(start), ...rows.slice(0, start)].find(row => {
      const item = items[Number(row.dataset.wsIndex)]
      return item && !item.held && isUnresolved(item)
    })
    if (!target) return
    last.current = target
    onReview(Number(target.dataset.wsIndex))
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'center' })
  }

  return (
    <div className="ws-toolbar no-print">
      <div className="ws-bar-group">{children}</div>
      {!preview && (
        <div className="ws-bar-group">
          <span role="status" className="text-xs font-medium tabular-nums text-slate-600">
            {accepted} of {visible.length} accepted
            {items.length > visible.length && <span className="ws-desktop-label"> · {items.length - visible.length} left off</span>}
          </span>
          <button type="button" className="ws-command ws-accept-all" disabled={disabled || !visible.length || (!editing && accepted === visible.length)}
            title="Accept every question included in the worksheet. Undo reverses this action."
            onClick={() => {
              const next = acceptAll(items)
              if (next !== items) onChange(next)
            }}>
            <CheckCheck size={16} /> Accept all
          </button>
          {/* Keep the approval button still as an edit commits on blur. */}
          {(flagged > 0 || editing) && <button type="button" disabled={disabled || !flagged} onClick={reviewNext}
            className="ws-command ws-review">
            Review next ({flagged}) <ArrowDown size={13} />
          </button>}
        </div>
      )}
      <div className="ws-bar-group">
        {!preview && <>
          <button type="button" className="ws-command" aria-label="Outline" title="Outline" aria-pressed={outline} onClick={toggleOutline}>
            <PanelLeft size={17} /><span className="ws-show-wide">Outline</span>
          </button>
          <button type="button" className="ws-command" aria-label="Properties" title="Properties" aria-pressed={tools} onClick={toggleTools}>
            <PanelRight size={17} /><span className="ws-show-wide">Properties</span>
          </button>
        </>}
        <button type="button" className="ws-command" aria-label={preview ? 'Back to editing' : 'Preview'} title={preview ? 'Back to editing' : 'Preview'} aria-pressed={preview} disabled={disabled || (!preview && !visible.length)}
          onClick={() => onPreview(!preview)}>
          {preview ? <><Pencil size={16} /> Back to editing</> : <><Eye size={16} /> <span className="ws-desktop-label">Preview</span></>}
        </button>
        <div className="ws-print-menu" ref={menu}>
          <button type="button" className="ws-command ws-print" aria-label="Print options" aria-expanded={printOpen} aria-haspopup="menu" disabled={printDisabled}
            onClick={() => setPrintOpen((open) => !open)}>
            <Printer size={16} /> <span className="ws-desktop-label">Print</span> <ChevronDown size={14} />
          </button>
          {printOpen && (
            <div className="ws-print-pop" role="menu">
              <button type="button" role="menuitem" disabled={printDisabled} onClick={() => { setPrintOpen(false); onPrint(false) }}>
                <Printer size={15} /> Print
              </button>
              <button type="button" role="menuitem" disabled={printDisabled || !hasKey} onClick={() => { setPrintOpen(false); onPrint(true) }}>
                <FileText size={15} /> Print with key
              </button>
              <button type="button" role="menuitem" disabled={printDisabled} onClick={() => { setPrintOpen(false); onDownload('pdf') }}>
                <Download size={15} /> Download PDF
              </button>
              <button type="button" role="menuitem" disabled={printDisabled || !docxEnabled} title={docxEnabled ? 'Download a Word file' : 'Word download is part of a paid plan'}
                onClick={() => { setPrintOpen(false); onDownload('docx') }}>
                <Download size={15} /> Download Word{docxEnabled ? '' : ' · Premium'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
