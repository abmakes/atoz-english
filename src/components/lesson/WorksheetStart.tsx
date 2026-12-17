'use client'

import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Loader2, ScanLine, Upload, X } from 'lucide-react'
import { validateLessonImageFile } from '@/lib/ai/lesson-image'
import type { LessonImageAnalysis } from '@/lib/ai/generation-brief'
import { generateWithBilling } from '@/lib/billing/client'
import { readClipboardImage } from '@/lib/images/pasted-question-image'
import { looksLikeExample, worksheetStarters } from '@/lib/lesson/worksheet-brief'
import { WorkspaceAction } from '@/components/workspace/WorkspaceAction'

type Props = {
  notes: string
  onNotes: (notes: string) => void
  onScan: (analysis: LessonImageAnalysis) => void
  scanning: boolean
  setScanning: (busy: boolean) => void
  hasPage: boolean
  disabled: boolean
  cost: string
}

export default function WorksheetStart({ notes, onNotes, onScan, scanning, setScanning, hasPage, disabled, cost }: Props) {
  const field = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const zone = useRef<HTMLDivElement>(null)
  const inFlight = useRef(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')

  async function scan(file: File) {
    if (disabled || scanning || inFlight.current) return
    const validation = validateLessonImageFile(file)
    if (!validation.ok) {
      setError(validation.error)
      return
    }
    inFlight.current = true
    setScanning(true)
    setError('')
    try {
      const body = new FormData()
      body.append('image', file)
      const response = await generateWithBilling('/api/ai/analyze-lesson-image', { method: 'POST', body })
      const result: { success?: boolean; analysis?: LessonImageAnalysis; error?: string } = await response.json()
      if (!response.ok || !result.success || !result.analysis) throw new Error(result.error || 'Could not read this page. Try a clearer photo.')
      onScan(result.analysis)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not read this page. You can still use a topic or example.')
    } finally {
      setScanning(false)
      inFlight.current = false
    }
  }

  // Accept a page on arrival or in the writing area. Leave other editors and dialogs alone.
  useEffect(() => {
    function paste(event: ClipboardEvent) {
      if (event.defaultPrevented || disabled || scanning || document.querySelector('[role="dialog"]')) return
      if (event.target !== document.body && !zone.current?.contains(event.target as Node)) return
      const file = Array.from(event.clipboardData?.files ?? []).find(entry => entry.type.startsWith('image/'))
      if (!file) return
      event.preventDefault()
      void scan(file)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  })

  async function pasteImage() {
    const file = await readClipboardImage()
    if (file) return scan(file)
    field.current?.focus()
    setError('Copy a page image, then paste here with Ctrl + V or ⌘ + V. You can also upload a photo.')
  }

  return (
    <div ref={zone}
      onDragOver={event => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={event => {
        if (!event.dataTransfer.files.length) return
        event.preventDefault()
        setDragging(false)
        void scan(event.dataTransfer.files[0])
      }}>
      <div className="tw-start">
        <div className="tw-notes-panel">
          <div className="tw-notes-head">
            <label htmlFor="worksheet-notes" className="tw-notes-label">What are you teaching?</label>
            {notes && <button aria-label="Clear notes" type="button" className="tw-icon" onClick={() => { onNotes(''); field.current?.focus() }}><X size={15} /></button>}
          </div>
          <textarea id="worksheet-notes" ref={field} rows={3} value={notes} disabled={disabled || scanning}
            onChange={event => { onNotes(event.target.value); setError('') }}
            placeholder={'Try “Can a crocodile fly?” or “past tense verbs”.\nYou can also paste lesson notes here.'}
            className="tw-notes" />
          {notes.length > 3500 && <p className="tw-count">{notes.length} / 4,000</p>}
        </div>
        <div className={dragging ? 'tw-drop is-over' : 'tw-drop'}>
          {scanning ? <p role="status" className="tw-drop-status"><Loader2 className="animate-spin" size={20} /> Reading your page…</p> : <>
            <div className="tw-drop-title"><ScanLine size={21} />{hasPage ? 'Replace scanned page' : 'Use a lesson page'}</div>
            <p className="tw-drop-copy">Drop an image or press Ctrl + V<br />Scan · {cost}</p>
            <div className="tw-drop-actions">
              <WorkspaceAction tone="ai" disabled={disabled} onClick={() => void pasteImage()}>
                <ClipboardPaste size={15} />Paste
              </WorkspaceAction>
              <WorkspaceAction tone="quiet" disabled={disabled} onClick={() => fileInput.current?.click()}>
                <Upload size={15} />Upload
              </WorkspaceAction>
            </div>
          </>}
          <input type="file" className="hidden" ref={fileInput} accept="image/jpeg,image/png,image/webp" aria-label="Upload lesson page"
            onChange={event => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void scan(file)
            }} />
        </div>
      </div>
      {error && <p role="alert" className="tw-alert">{error}</p>}
      {looksLikeExample(notes) && (
        <div className="tw-inline">
          <span className="tw-pattern">We’ll write new exercises using this pattern.</span>
          <button type="button" className="tw-textlink"
            onClick={() => {
              onNotes(notes.trimEnd() + '\n')
              field.current?.focus()
              requestAnimationFrame(() => {
                const area = field.current
                if (area) area.setSelectionRange(area.value.length, area.value.length)
              })
            }}>+ Add another example</button>
        </div>
      )}
      {!notes.trim() && !hasPage && (
        <div className="tw-inline">
          <span className="tw-inline-label">Try an example</span>
          {worksheetStarters.map(item => (
            <button type="button" key={item.label} title={item.example} disabled={scanning || disabled}
              className="tw-chip"
              onClick={() => { onNotes(item.example); setError(''); field.current?.focus() }}>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
