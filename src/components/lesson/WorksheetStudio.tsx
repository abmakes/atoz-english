'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Copy, FileText, Minus, PenLine, Plus, Redo2, SlidersHorizontal, Trash2, Undo2, X } from 'lucide-react'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { groupExercises } from '@/lib/lesson/worksheet-order'
import { applyItemPatch, toggleAcceptance } from '@/lib/lesson/worksheet-editor'
import { duplicateSection, formatSections, updateSectionText } from '@/lib/lesson/worksheet-workspace'
import { downloadWorksheetFile } from '@/lib/lesson/worksheet-download'
import type { useWorksheetStyle } from './useWorksheetStyle'
import WorksheetAddSection from './WorksheetAddSection'
import WorksheetFormatting from './WorksheetFormatting'
import WorksheetOutline from './WorksheetOutline'
import WorksheetPaper from './WorksheetPaper'
import WorksheetPresets from './WorksheetPresets'
import WorksheetQuestionPanel, { SectionPictureEditor } from './WorksheetQuestionPanel'
import WorksheetToolbar from './WorksheetToolbar'
import './WorksheetStudio.css'

interface Props {
  title: string
  items: WorksheetItem[]
  preferences: ReturnType<typeof useWorksheetStyle>
  onChange: (next: WorksheetItem[]) => void
  onReplace: (index: number) => void
  regenerating: number | null
  disabled: boolean
  preview: boolean
  onPreview: (next: boolean) => void
  withKey: boolean
  printDisabled: boolean
  onPrint: (key: boolean) => void
  add?: { sheetId: string, onAdd: (rows: WorksheetItem[]) => void, disabled: boolean }
  error?: string
  canUndo: boolean
  canRedo: boolean
  onHistory: (direction: 'undo' | 'redo') => void
  children: React.ReactNode
}

type Kind = 'question' | 'section'
type Panel = 'outline' | 'tools'
type Selection = { index: number, kind: Kind }

function SectionText({ text, label, max, onSave }: {
  text: string, label: string, max: number, onSave: (value: string) => void
}) {
  return <label>
    <span className="ws-caption">{label}</span>
    <input className="ws-input w-full" key={text} defaultValue={text} maxLength={max}
      onBlur={event => {
        const field = event.currentTarget
        const value = field.value.trim()
        field.value = value || text
        if (value && value !== text) onSave(value)
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') event.currentTarget.value = text
        if (['Enter', 'Escape'].includes(event.key)) event.currentTarget.blur()
      }} />
  </label>
}

export default function WorksheetStudio({
  title, items, preferences, onChange, onReplace, regenerating, disabled, preview,
  onPreview, withKey, printDisabled, onPrint, add, error, children, canUndo, canRedo, onHistory,
}: Props) {
  const [selected, setSelected] = useState<Selection | null>(null)
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const [writing, setWriting] = useState(false)
  const [downloadError, setDownloadError] = useState('')
  const [panels, setPanels] = useState({ outline: true, tools: true })
  const [compact, setCompact] = useState(false)
  const [drawer, setDrawer] = useState<Panel | null>(null)
  const [pages, setPages] = useState<Record<number, number>>({})
  const [zoom, setZoom] = useState<number | null>(null)
  const [fit, setFit] = useState(1)
  const canvas = useRef<HTMLDivElement>(null)
  const properties = useRef<HTMLElement>(null)
  const locked = disabled || writing
  const index = selected && items[selected.index] ? selected.index : null
  const groups = groupExercises(items)
  const group = index === null ? undefined : groups.find(g => g.items.some(e => e.index === index))
  const capacity = add ? 40 : 60
  const kind = group && selected ? selected.kind : null
  const outline = !preview && (compact ? drawer === 'outline' : panels.outline)
  const tools = !preview && (writing || (compact ? drawer === 'tools' : panels.tools))
  const pageCount = items.length ? Math.max(0, ...Object.values(pages)) : 0
  const scale = zoom ?? fit

  useEffect(() => {
    const small = window.matchMedia('(max-width: 1099px)')
    const sync = () => setCompact(small.matches)
    sync()
    small.addEventListener('change', sync)
    return () => small.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    const area = canvas.current
    if (!area) return
    const observer = new ResizeObserver(([entry]) => {
      // Preserve the paper's natural width on laptops. Reflow for small touchscreens.
      const width = entry.contentRect.width
      setFit(window.innerWidth < 640 ? 1 : Math.min(1, width / (210 * 96 / 25.4)))
    })
    observer.observe(area)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (properties.current) properties.current.scrollTop = 0
  }, [index, kind, adding])

  useEffect(() => {
    if (locked || preview || adding) return
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable], [role=dialog]')) return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      const redo = event.shiftKey || key === 'y'
      if (redo ? canRedo : canUndo) onHistory(redo ? 'redo' : 'undo')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [locked, preview, adding, canUndo, canRedo, onHistory])

  useEffect(() => {
    if (!compact || !drawer || writing) return
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role=dialog]')) setDrawer(null)
    }
    window.addEventListener('keydown', dismiss)
    return () => window.removeEventListener('keydown', dismiss)
  }, [drawer, compact, writing])

  function toggle(panel: Panel) {
    if (writing) return
    if (compact) setDrawer(drawer === panel ? null : panel)
    else setPanels(prev => ({ ...prev, [panel]: !prev[panel] }))
  }

  function showTools() {
    setPanels(prev => ({ ...prev, tools: true }))
    setDrawer(compact ? 'tools' : null)
  }

  function select(i: number, target: Kind, jump = false) {
    if (writing) return
    setAdding(false)
    setSelected({ index: i, kind: target })
    if (jump) {
      requestAnimationFrame(() => {
        const row = canvas.current?.querySelector<HTMLElement>(`[data-ws-index="${i}"]`)
        const element = target === 'section' ? row?.closest('.worksheet-exercise') : row
        element?.scrollIntoView({ block: target === 'section' ? 'start' : 'center' })
      })
      setDrawer(null)
    }
    if (!compact) showTools()
    else if (!jump) {
      // Let inline text editing focus its input without opening a drawer over it.
      requestAnimationFrame(() => {
        if (!canvas.current?.querySelector('.worksheet-field:focus')) showTools()
      })
    }
  }

  function editHeading(field: 'exercise' | 'instruction', value: string) {
    if (index === null) return
    const position = groups.flatMap(g => g.items).findIndex(entry => entry.index === index)
    onChange(updateSectionText(items, index, field, value))
    setSelected({ index: position, kind: 'section' })
  }

  function startAdding() {
    if (!add || locked || items.length >= 40) return
    setAdding(true)
    setSelected(null)
    showTools()
  }

  function changeOne(i: number, item: WorksheetItem) {
    onChange(items.map((row, idx) => idx === i ? item : row))
  }

  const panelTitle = adding ? 'Add section' : kind === 'question' ? 'Question' : kind === 'section' ? 'Section' : 'Worksheet'
  const backToSheet = () => { setAdding(false); setSelected(null) }
  return (
    <div className="print-page ws-studio">
      <WorksheetToolbar editing={editing} items={items} onChange={onChange} preview={preview} onPreview={next => { setDrawer(null); onPreview(next) }}
        disabled={locked} printDisabled={printDisabled || writing} onPrint={onPrint}
        docxEnabled={preferences.canBrand}
        onDownload={(kind) => {
          setDownloadError('')
          void downloadWorksheetFile(kind, title, items).catch(() => {
            setDownloadError(kind === 'docx' ? 'Could not download the Word file.' : 'Could not download the PDF.')
          })
        }}
        outline={outline} tools={tools} toggleOutline={() => toggle('outline')} toggleTools={() => toggle('tools')}
        onReview={i => select(i, 'question', true)}>
        <fieldset className="ws-bar-group" disabled={writing}>
          {children}
          {!preview && <>
            <button type="button" className="ws-command" disabled={locked || !canUndo}
              title="Undo (Ctrl+Z)" aria-label="Undo" onClick={() => onHistory('undo')}><Undo2 size={16} /> Undo</button>
            <button type="button" className="ws-command" disabled={locked || !canRedo}
              title="Redo (Ctrl+Shift+Z)" aria-label="Redo" onClick={() => onHistory('redo')}><Redo2 size={16} /></button>
          </>}
        </fieldset>
      </WorksheetToolbar>
      {error && <p role="alert" className="no-print bg-red-50 px-4 py-2 text-sm text-red-800">{error}</p>}
      {downloadError && <p role="alert" className="no-print bg-red-50 px-4 py-2 text-sm text-red-800">{downloadError}</p>}
      {preferences.failed && <p role="alert" className="no-print bg-amber-50 px-4 py-2 text-sm text-amber-900">
        Couldn’t load your presets. Showing defaults. <button type="button" className="underline" onClick={preferences.retry}>Retry</button>
      </p>}
      <div className="ws-board" onChange={event => {
        // Inline edits commit on blur, just before the toolbar click.
        if (event.target instanceof HTMLInputElement && event.target.matches('.worksheet-field, [data-ws-answer]')) setEditing(true)
      }} onBlur={() => setEditing(false)}>
        {outline && <aside className="ws-outline no-print" aria-label="Document outline">
          <WorksheetOutline items={items} selectedIndex={index} onSelect={(i, target) => select(i, target, true)}
            onChange={next => { backToSheet(); onChange(next) }} onAdd={add ? startAdding : undefined}
            disabled={locked} pages={pages} />
        </aside>}
        <div className="ws-canvas" ref={canvas} onClick={event => {
          if (event.target === event.currentTarget && !writing) backToSheet()
        }}>
          {!!items.length ? <div className="ws-zoom" style={{ '--ws-zoom': scale } as React.CSSProperties}>
            <WorksheetPaper items={items} title={title} regenerating={regenerating} preview={preview}
              style={preferences.style} canBrand={preferences.canBrand} withKey={withKey}
              busy={locked} onReplace={onReplace} onChange={next => {
                if (next.length !== items.length) backToSheet()
                onChange(next)
              }} selectedIndex={preview ? null : index} selectionKind={preview ? null : kind}
              onSelect={preview ? undefined : select} onPages={setPages} />
          </div> : <div className="mx-auto max-w-xl rounded-xl bg-white p-8 text-center text-sm text-slate-600">
            {add ? 'Add a section or undo your last change to get started.' : 'Approve worksheet questions in your lesson or undo your last change.'}
          </div>}
          {!preview && add && <button type="button" disabled={locked || items.length >= 40} onClick={startAdding}
            className="ws-end-add no-print"><Plus size={17} /> {items.length >= 40 ? 'Worksheet full' : 'Add section'}</button>}
        </div>
        {(tools || adding) && <aside hidden={!tools} className="ws-properties no-print" aria-label="Editing tools" ref={properties}>
          <div className="ws-panel-head">
            {(adding || kind) && <button type="button" className="ws-command" aria-label="Worksheet settings" disabled={writing}
              onClick={backToSheet}><ArrowLeft size={16} /></button>}
            <h2 className="flex-1 text-sm font-semibold">{panelTitle}</h2>
            <button type="button" className="ws-command" aria-label="Close properties" disabled={writing}
              onClick={() => toggle('tools')}><X size={16} /></button>
          </div>
          <div className="ws-panel-body">
            {adding && add ? <WorksheetAddSection sheetId={add.sheetId} remaining={Math.max(0, 40 - items.length)}
              disabled={disabled || add.disabled} onBusyChange={setWriting}
              onCancel={() => { backToSheet(); setDrawer(null) }}
              onAdd={rows => {
                add.onAdd(rows)
                setWriting(false)
                setAdding(false)
                setSelected({ index: items.length, kind: 'section' })
                setDrawer(null)
              }} /> : kind === 'question' && index !== null ?
              <>
                <button className="ws-command max-w-full" type="button" onClick={() => select(group?.items[0]?.index ?? index, 'section')}>
                  <FileText size={14} /><span className="truncate">Edit section · {group?.title}</span>
                </button>
                <WorksheetQuestionPanel key={index} item={items[index]} disabled={locked}
                  onPatch={patch => changeOne(index, applyItemPatch(items[index], patch))}
                  onAccept={() => changeOne(index, toggleAcceptance(items[index]))}
                  onReplace={() => onReplace(index)}
                  onRemove={() => {
                    onChange(items.filter((_, i) => i !== index))
                    backToSheet()
                    setDrawer(null)
                  }} />
              </> :
              <>
                {kind === 'section' && group && index !== null ?
                  <section className="ws-band ws-band-content">
                    <h3 className="ws-band-title"><PenLine size={14} aria-hidden /> Content</h3>
                    <fieldset className="grid min-w-0 gap-3" disabled={locked}>
                      <SectionText label="Section title" max={80} text={group.title.replace(/^[A-Z]{1,2}\.\s+/, '')}
                        onSave={text => editHeading('exercise', text)} />
                      <SectionText label="Instructions" max={200} text={group.instruction}
                        onSave={text => editHeading('instruction', text)} />
                    </fieldset>
                  </section> :
                  <>
                    <div className="break-words text-sm font-medium">{title}</div>
                    <p className="text-xs leading-5 text-slate-600">Select a heading to edit that section. Select a question to edit its wording.</p>
                  </>}
                {kind === 'section' && group && index !== null && group.activity !== 'choice' && (
                  <section className="ws-band ws-band-layout">
                    <h3 className="ws-band-title"><SlidersHorizontal size={14} aria-hidden /> Section picture</h3>
                    <SectionPictureEditor
                      query={group.title}
                      style={group.items[0]?.item.sectionStyle}
                      disabled={locked}
                      onChange={patch => onChange(formatSections(items, index, patch))}
                    />
                  </section>
                )}
                <section className="ws-band ws-band-layout">
                  <h3 className="ws-band-title"><SlidersHorizontal size={14} aria-hidden /> Layout</h3>
                  {kind !== 'section' && (
                    <WorksheetPresets style={preferences.style} canBrand={preferences.canBrand}
                      disabled={locked || preferences.loading || preferences.failed} onSave={preferences.save} />
                  )}
                  <WorksheetFormatting defaults={preferences.style} items={items} index={index}
                    disabled={locked || preferences.loading} onChange={onChange} />
                </section>
                {group && index !== null && <div className="grid gap-1 border-t border-slate-200 pt-3">
                  <button type="button" className="ws-command" disabled={locked || items.length + group.items.length > capacity}
                    onClick={() => {
                      const copy = duplicateSection(items, index, capacity)
                      if (!copy) return
                      onChange(copy.items)
                      select(copy.first, 'section', true)
                    }}><Copy size={14} /> Duplicate section</button>
                  <button type="button" className="ws-command" disabled={locked}
                    onClick={() => {
                      const remove = new Set(group.items.map(e => e.index))
                      onChange(items.filter((_, i) => !remove.has(i)))
                      backToSheet()
                      setDrawer(null)
                    }}><Trash2 size={14} className="text-red-600" /> Remove section</button>
                </div>}
              </>}
          </div>
        </aside>}
      </div>
      <div className="ws-status no-print">
        <span>{pageCount ? `A4 · ~${pageCount} ${pageCount === 1 ? 'page' : 'pages'}` : 'A4'}</span>
        <button className="ws-command" type="button" aria-label="Zoom out" disabled={scale <= .5} onClick={() => setZoom(Math.max(.5, scale - .1))}><Minus size={14} /></button>
        <span className="w-10 text-center tabular-nums">{Math.round(scale * 100)}%</span>
        <button className="ws-command" type="button" aria-label="Zoom in" disabled={scale >= 1.6} onClick={() => setZoom(Math.min(1.6, scale + .1))}><Plus size={14} /></button>
        <button type="button" className="ws-command" aria-pressed={zoom === null} onClick={() => setZoom(null)}>Fit width</button>
      </div>
    </div>
  )
}
