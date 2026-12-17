'use client'

import React, { useEffect, useRef, useState } from 'react'
import type { WorksheetActivity, WorksheetItem } from '@/lib/lesson/assess'
import { applyItemPatch, rowEditorState, toggleAcceptance, type WorksheetItemPatch } from '@/lib/lesson/worksheet-editor'
import { groupExercises } from '@/lib/lesson/worksheet-order'
import { formatSections } from '@/lib/lesson/worksheet-workspace'
import {
  measurePaper,
  pagesSignature,
  readSectionStyle,
  sectionPaperVars,
  type PageMark,
} from '@/lib/lesson/worksheet-page-measure'
import { worksheetLineNumbers } from '@/lib/lesson/worksheet-practice'
import { DEFAULT_WORKSHEET_STYLE, sectionPicture, type WorksheetStyle } from '@/lib/lesson/worksheet-style'
import { signatureFont, worksheetFont } from '@/lib/lesson/worksheet-fonts'
import { AlignCenterVertical, AlignStartVertical } from 'lucide-react'
import WorksheetRowTools from './WorksheetRowTools'
import './WorksheetPaper.css'

const WRITE_ON_LINE = new Set<WorksheetActivity>(['question', 'rewrite', 'practice'])

function wordBank(items: WorksheetItem[]): string[] {
  return items
    .filter(item => !item.held)
    .map((item) => item.bank?.trim() ?? '')
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))
}

function PrintedLine({ line, activity }: { line: string; activity: string }) {
  if (activity !== 'gap' || !line.includes('______')) return <>{line}</>
  const parts = line.split('______')
  return (
    <>
      {parts.map((part, index) => (
        <span key={`${part}-${index}`}>
          {part}
          {index < parts.length - 1 ? <span className="worksheet-blank" /> : null}
        </span>
      ))}
    </>
  )
}

function LineEditor({
  line,
  activity,
  label,
  readOnly,
  maxLength = 500,
  onCommit,
}: {
  line: string
  activity: string
  label: string
  readOnly: boolean
  maxLength?: number
  onCommit: (next: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const cancel = useRef(false)
  if (readOnly) return <PrintedLine line={line} activity={activity} />
  if (draft === null) {
    return (
      <button type="button" className="worksheet-editable" aria-label={`Edit ${label.toLowerCase()} · ${line}`} onClick={() => setDraft(line)}>
        <PrintedLine line={line} activity={activity} />
      </button>
    )
  }
  return (
    <input
      className="worksheet-field"
      aria-label={label}
      value={draft}
      maxLength={maxLength}
      autoFocus
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        const next = draft.trim()
        const skipped = cancel.current
        cancel.current = false
        setDraft(null)
        if (!skipped && next && next !== line) onCommit(next)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur()
        if (event.key === 'Escape') {
          cancel.current = true
          event.currentTarget.blur()
        }
      }}
    />
  )
}

function sectionLetter(index: number): string {
  return (index >= 26 ? sectionLetter(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26)
}

function sameMarks(current: PageMark[] | null, next: PageMark[]): boolean {
  if (!current || current.length !== next.length) return false
  return current.every((mark, index) => mark.page === next[index]?.page && Math.abs(mark.top - next[index].top) < 0.5)
}

function groupVars(item: WorksheetItem | undefined): React.CSSProperties | undefined {
  const vars = sectionPaperVars(readSectionStyle(item))
  return vars as React.CSSProperties | undefined
}

export default function WorksheetPaper({
  title, items, withKey, busy = false, preview = false, regenerating,
  style = DEFAULT_WORKSHEET_STYLE, canBrand = false, onChange, onReplace,
  selectedIndex = null, selectionKind = null, onSelect, onPages,
}: {
  title: string
  items: WorksheetItem[]
  withKey: boolean
  busy?: boolean
  preview?: boolean
  regenerating?: number | null
  style?: WorksheetStyle
  canBrand?: boolean
  onChange: (next: WorksheetItem[]) => void
  onReplace?: (index: number) => void
  selectedIndex?: number | null
  selectionKind?: 'section' | 'question' | null
  onSelect?: (index: number, kind: 'section' | 'question') => void
  onPages?: (pages: Record<number, number>) => void
}) {
  const contentRef = useRef<HTMLDivElement>(null)
  const onPagesRef = useRef(onPages)
  const pagesSig = useRef('')
  const [breaks, setBreaks] = useState<PageMark[] | null>(null)
  onPagesRef.current = onPages
  const layoutKey = JSON.stringify([
    title, preview, withKey, style.headingFont, style.headingSize, style.bodyFont, style.bodySize,
    items.map((item) => [
      item.line, item.choices.join('\u0001'), item.held ? 1 : 0, item.example ? 1 : 0,
      item.imageUrl ?? '', item.activity ?? '', item.task ?? '', item.example ? (item.answer ?? '') : '',
      item.exercise ?? '', item.instruction ?? '', item.bank ?? '', item.sectionId ?? '',
      JSON.stringify(readSectionStyle(item) ?? null),
    ]),
  ])

  useEffect(() => {
    const root = contentRef.current
    if (!root) return
    let stopped = false
    const run = () => {
      if (stopped) return
      const estimate = measurePaper(root)
      if (!estimate.reliable) {
        setBreaks((current) => (current && current.length > 0 ? [] : current))
        return
      }
      const signature = pagesSignature(estimate.pages)
      if (signature !== pagesSig.current) {
        pagesSig.current = signature
        onPagesRef.current?.(estimate.pages)
      }
      setBreaks((current) => (sameMarks(current, estimate.marks) ? current : estimate.marks))
    }
    run()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(run)
    observer?.observe(root)
    const onLoad = (event: Event) => {
      if (event.target instanceof HTMLImageElement) run()
    }
    root.addEventListener('load', onLoad, true)
    let cancelFonts = false
    document.fonts?.ready.then(() => {
      if (!cancelFonts) run()
    }).catch(() => undefined)
    return () => {
      stopped = true
      cancelFonts = true
      observer?.disconnect()
      root.removeEventListener('load', onLoad, true)
    }
  }, [layoutKey])

  function replaceRow(index: number, next: WorksheetItem) {
    onChange(items.map((row, i) => i === index ? next : row))
  }
  function update(index: number, patch: WorksheetItemPatch) {
    replaceRow(index, applyItemPatch(items[index], patch))
  }
  // The same visible sections and numbering drive the paper and its answer key.
  let visible = 0
  const groups = groupExercises(items).map(group => {
    const held = group.items.every(({ item }) => item.held)
    const name = group.title.replace(/^[A-Z]{1,2}\.\s+/, '')
    const heading = held ? name : `${sectionLetter(visible++)}. ${name}`
    return { ...group, held, heading }
  })
  const signature = canBrand && style.signature.trim()
  const fonts = {
    '--ws-body': worksheetFont(style.bodyFont),
    '--ws-heading': worksheetFont(style.headingFont),
    '--ws-body-size': style.bodySize + 'pt',
    '--ws-heading-size': style.headingSize + 'pt',
  } as React.CSSProperties

  return (
    <div className={`worksheet ${preview ? 'ws-preview' : 'ws-edit'}`} style={fonts}>
      <div className="worksheet-pages">
        <div className="worksheet-content" ref={contentRef}>
          {breaks && breaks.length > 0 ? (
            <div className="worksheet-page-breaks no-print" aria-hidden="true">
              {breaks.map((mark) => (
                <div key={`page-${mark.page}`} className="worksheet-page-break" style={{ top: mark.top }}>
                  <span>Est. p. {mark.page}</span>
                </div>
              ))}
            </div>
          ) : null}
          <header className="worksheet-head" data-ws-flow="header">
            <h1>{title}</h1>
            <div className="worksheet-meta">Name <span />Date <span /></div>
          </header>
          {groups.map(group => {
            if (preview && group.held) return null
            const sectionIndex = group.items[0].index
            const sectionSelected = selectionKind === 'section' && selectedIndex === sectionIndex
            const numbers = worksheetLineNumbers(group.items.map(({ item }) => Boolean(item.held)))
            const bank = group.activity === 'gap' ? wordBank(group.items.map(entry => entry.item)) : []
            const picture = group.activity === 'choice' ? null : sectionPicture(group.items[0]?.item.sectionStyle)
            return (
              <section
                key={group.id}
                data-ws-flow="section"
                style={groupVars(group.items[0].item)}
                className={`worksheet-exercise is-${group.activity}${picture ? ` has-section-picture is-picture-${picture.size} is-picture-${picture.side}${picture.align === 'center' ? ' is-picture-align-center' : ''}` : ''}${group.held ? ' no-print' : ''}`}
              >
                {picture ? (
                  <figure className="worksheet-section-picture">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={picture.url}
                      alt=""
                      className={`worksheet-section-photo${onSelect ? ' cursor-pointer' : ''}`}
                      onClick={onSelect ? () => onSelect(sectionIndex, 'section') : undefined}
                    />
                    {onSelect && sectionSelected ? (
                      <div className="worksheet-picture-tools no-print">
                        <button type="button" aria-label="Align picture to the top" aria-pressed={picture.align !== 'center'}
                          onClick={() => onChange(formatSections(items, sectionIndex, { pictureAlign: 'top' }))}>
                          <AlignStartVertical size={15} aria-hidden />
                        </button>
                        <button type="button" aria-label="Center picture vertically" aria-pressed={picture.align === 'center'}
                          onClick={() => onChange(formatSections(items, sectionIndex, { pictureAlign: 'center' }))}>
                          <AlignCenterVertical size={15} aria-hidden />
                        </button>
                        <label>
                          Corners
                          <input
                            type="range"
                            min={0}
                            max={24}
                            step={2}
                            aria-label="Rounded corners"
                            value={picture.radius}
                            onChange={(event) => onChange(formatSections(items, sectionIndex, { pictureRadius: Number(event.target.value) }))}
                          />
                        </label>
                      </div>
                    ) : null}
                  </figure>
                ) : null}
                <div className="worksheet-section-main">
                <div
                  className={`worksheet-section-head${sectionSelected ? ' is-selected' : ''}${onSelect ? ' is-selectable' : ''}`}
                  data-ws-flow="head"
                  role={onSelect ? 'button' : undefined}
                  tabIndex={onSelect ? 0 : undefined}
                  aria-pressed={onSelect ? sectionSelected : undefined}
                  onClick={onSelect ? () => onSelect(sectionIndex, 'section') : undefined}
                  onKeyDown={onSelect ? (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    onSelect(sectionIndex, 'section')
                  } : undefined}
                >
                  <h2>{group.heading}</h2>
                  {group.instruction && <p className="worksheet-instruction">{group.instruction}</p>}
                  {bank.length > 0 && (
                    <ul className="worksheet-bank">
                      {bank.map((word, index) => <li key={index}>{word}</li>)}
                    </ul>
                  )}
                </div>
                <ol className="worksheet-items">
                  {group.items.map(({ item, index }, position) => {
                    if (preview && item.held) return null
                    const editor = rowEditorState(item, busy)
                    const questionSelected = selectionKind === 'question' && selectedIndex === index
                    return (
                      <li
                        key={index}
                        data-ws-index={index}
                        tabIndex={preview ? undefined : -1}
                        aria-current={questionSelected ? 'true' : undefined}
                        onClick={onSelect ? (event) => {
                          const target = event.target
                          if (target instanceof Element && target.closest('.ws-row-tools')) return
                          onSelect(index, 'question')
                        } : undefined}
                        onKeyDown={onSelect ? (event) => {
                          if (event.target !== event.currentTarget || event.key !== 'Enter') return
                          onSelect(index, 'question')
                        } : undefined}
                        className={`worksheet-item is-${group.activity}${item.held ? ' is-held' : ''}${item.accepted ? ' is-accepted' : ''}${item.example ? ' is-example' : ''}${questionSelected ? ' is-selected' : ''}${onSelect ? ' is-selectable' : ''}`}
                      >
                        <span className="worksheet-num">{numbers[position] ?? ''}</span>
                        {editor.printImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={editor.printImage} alt="Picture clue" className="worksheet-photo" />
                        ) : null}
                        <div className="worksheet-body">
                          <p className="worksheet-line">
                            <LineEditor
                              line={item.line}
                              readOnly={preview || busy}
                              activity={group.activity}
                              label={`Question ${numbers[position] ?? ''}`}
                              onCommit={(line) => update(index, { line })}
                            />
                            {item.example && item.answer ? <span className="worksheet-example-answer"> {item.answer}</span> : null}
                          </p>
                          {WRITE_ON_LINE.has(group.activity) && !item.example ? <div className="worksheet-write" /> : null}
                          {group.activity === 'choice' && item.choices.length > 0 ? (
                            <ul className={`worksheet-choices${item.choices.length === 3 ? ' is-three' : ''}`}>
                              {item.choices.map((choice, choiceIndex) => (
                                <li key={choiceIndex} className={item.example && choice === item.answer ? 'is-key' : ''}>
                                  <span className="worksheet-circle" />
                                  <LineEditor
                                    line={choice}
                                    readOnly={preview || busy}
                                    maxLength={200}
                                    activity="choice"
                                    label={`Answer ${choiceIndex + 1}`}
                                    onCommit={(next) => {
                                      const choices = item.choices.map((value, valueIndex) => (valueIndex === choiceIndex ? next : value))
                                      update(index, { choices, answer: item.answer === choice ? next : item.answer })
                                    }}
                                  />
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>
                        {!preview && (
                          <WorksheetRowTools
                            item={item} number={numbers[position] ?? position + 1}
                            disabled={busy} regenerating={regenerating === index}
                            onPatch={patch => update(index, patch)}
                            onAccept={() => replaceRow(index, toggleAcceptance(item))}
                            onRemove={() => onChange(items.filter((_, i) => i !== index))}
                            onReplace={onReplace ? () => onReplace(index) : undefined}
                            onEdit={onSelect ? () => onSelect(index, 'question') : undefined}
                          />
                        )}
                      </li>
                    )
                  })}
                </ol>
                </div>
              </section>
            )
          })}
          {withKey && items.some(item => !item.held && !item.example && item.answer?.trim()) ? (
            <section className="worksheet-key" data-ws-flow="key">
              <h2>Answer key</h2>
              {groups.map((group) => {
                const numbers = worksheetLineNumbers(group.items.map((entry) => Boolean(entry.item.held)))
                const answers = group.items.flatMap((entry, position) => {
                  const number = numbers[position]
                  if (entry.item.held || entry.item.example || !entry.item.answer || number === null) return []
                  return [{ number, answer: entry.item.answer, line: entry.item.line }]
                })
                if (answers.length === 0) return null
                return (
                  <div key={group.id} className="worksheet-key-group" style={groupVars(group.items[0].item)}>
                    <h3>{group.heading}</h3>
                    <ol>
                      {answers.map((entry) => (
                        <li key={`${group.id}-${entry.number}`} value={entry.number}>
                          {entry.answer}
                        </li>
                      ))}
                    </ol>
                  </div>
                )
              })}
            </section>
          ) : null}
        </div>
      </div>
      <div className="worksheet-footer-space" aria-hidden="true"><div /></div>
      {(!canBrand || signature) && (
        <footer className="worksheet-footer">
          {signature ? <span style={{ fontFamily: signatureFont }}>{signature}</span> : 'Made with PlaytoZ'}
        </footer>
      )}
      <style>{`
        @media print {
          @page { size: A4 portrait; margin: 10mm 10mm 5mm; }
        }
      `}</style>
    </div>
  )
}
