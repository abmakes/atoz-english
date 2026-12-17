'use client'

import React, { useEffect, useId, useState, type KeyboardEvent } from 'react'
import {
  DragDropContext,
  Draggable,
  Droppable,
  type DraggableChildrenFn,
  type DraggableProvidedDragHandleProps,
  type DropResult,
} from '@hello-pangea/dnd'
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronRight, CircleAlert, GripVertical, Plus } from 'lucide-react'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { isUnresolved } from '@/lib/lesson/worksheet-editor'
import {
  applyWorksheetOrder,
  assignSectionIds,
  groupExercises,
  moveWithin,
  type ExerciseGroup,
} from '@/lib/lesson/worksheet-order'
import { worksheetLineNumbers } from '@/lib/lesson/worksheet-practice'

/** Same sequence as the printed paper. Held groups do not take a letter. */
function sectionLetter(index: number): string {
  return (index >= 26 ? sectionLetter(Math.floor(index / 26) - 1) : '') + String.fromCharCode(65 + index % 26)
}

export const OUTLINE_SECTION_LIST = 'outline-sections'
export const OUTLINE_ROW_PREFIX = 'outline-rows:'

export type OutlineMove =
  | { type: 'section', from: number, to: number }
  | { type: 'question', sectionId: string, from: number, to: number }

export interface OutlineQuestion {
  index: number
  number: number | null
  line: string
  held: boolean
  accepted: boolean
  review: boolean
  page: number | null
  pageLabel: string | null
}

export interface OutlineSection {
  id: string
  letter: string | null
  name: string
  held: boolean
  accepted: number
  review: number
  pageLabel: string | null
  firstIndex: number
  questions: OutlineQuestion[]
}

export type WorksheetOutlineProps = {
  items: WorksheetItem[]
  selectedIndex: number | null
  onSelect: (index: number, kind: 'section' | 'question') => void
  onChange: (items: WorksheetItem[]) => void
  onAdd?: () => void
  disabled: boolean
  pages?: Record<number, number>
}

function pageNumber(pages: Record<number, number> | undefined, index: number): number | null {
  if (!pages) return null
  const page = pages[index]
  return typeof page === 'number' && Number.isFinite(page) ? page : null
}

function pageLabel(pages: Array<number | null>): string | null {
  const found = pages.filter((page): page is number => page !== null)
  if (found.length === 0) return null
  const min = Math.min(...found)
  const max = Math.max(...found)
  return min === max ? `p. ${min}` : `p. ${min}\u2013${max}`
}

export function outlineHeading(section: Pick<OutlineSection, 'letter' | 'name'>): string {
  return section.letter ? `${section.letter}. ${section.name}` : section.name
}

/** Letters, numbers, and counts follow the paper. Ids stay the ones already stored. */
export function buildOutline(items: readonly WorksheetItem[], pages?: Record<number, number>): OutlineSection[] {
  let visible = 0
  return groupExercises(items as WorksheetItem[]).map((group) => {
    const held = group.items.every(({ item }) => item.held)
    const letter = held ? null : sectionLetter(visible++)
    const numbers = worksheetLineNumbers(group.items.map(({ item }) => Boolean(item.held)))
    const questions = group.items.map((entry, position): OutlineQuestion => {
      const page = pageNumber(pages, entry.index)
      return {
        index: entry.index,
        number: numbers[position] ?? null,
        line: entry.item.line,
        held: Boolean(entry.item.held),
        accepted: entry.item.accepted === true && !entry.item.held,
        review: isUnresolved(entry.item),
        page,
        pageLabel: page === null ? null : `p. ${page}`,
      }
    })
    return {
      id: group.id,
      letter,
      name: group.title.replace(/^[A-Z]{1,2}\.\s+/, ''),
      held,
      accepted: questions.filter((question) => question.accepted).length,
      review: questions.filter((question) => question.review).length,
      pageLabel: pageLabel(group.items.map((entry) => pageNumber(pages, entry.index))),
      firstIndex: group.items[0].index,
      questions,
    }
  })
}

function movedGroups(groups: ExerciseGroup[], move: OutlineMove): ExerciseGroup[] | null {
  if (move.type === 'section') {
    const next = moveWithin(groups, move.from, move.to)
    return next === groups ? null : next
  }
  let changed = false
  const next = groups.map((group) => {
    if (group.id !== move.sectionId) return group
    const rows = moveWithin(group.items, move.from, move.to)
    if (rows === group.items) return group
    changed = true
    return { ...group, items: [...rows] }
  })
  return changed ? next : null
}

/**
 * One new sheet, or null when nothing moves.
 * assignSectionIds stamps stable ids, then applyWorksheetOrder keeps those ids.
 * The parent records that single list as one undo step.
 */
export function commitOutlineMove(
  items: readonly WorksheetItem[],
  move: OutlineMove,
  createId?: () => string,
): WorksheetItem[] | null {
  const next = movedGroups(groupExercises(items as WorksheetItem[]), move)
  if (!next) return null
  return applyWorksheetOrder(assignSectionIds(next, createId), createId)
}

/** Questions stay in their section. A drop outside that list is ignored. */
export function outlineMoveFromDrop(result: DropResult): OutlineMove | null {
  const destination = result.destination
  if (!destination || destination.droppableId !== result.source.droppableId) return null
  if (result.type === 'section' && result.source.droppableId === OUTLINE_SECTION_LIST) {
    return { type: 'section', from: result.source.index, to: destination.index }
  }
  if (result.type === 'row' && result.source.droppableId.startsWith(OUTLINE_ROW_PREFIX)) {
    return {
      type: 'question',
      sectionId: result.source.droppableId.slice(OUTLINE_ROW_PREFIX.length),
      from: result.source.index,
      to: destination.index,
    }
  }
  return null
}

function sectionLabel(section: OutlineSection): string {
  const parts = [outlineHeading(section)]
  if (section.held) parts.push('off the page')
  if (section.accepted > 0 || section.review > 0) parts.push(`${section.accepted} accepted`)
  if (section.review > 0) parts.push(`${section.review} to review`)
  return parts.join(', ')
}

function questionLabel(question: OutlineQuestion, heading: string): string {
  const parts = [question.number ? `Question ${question.number} in ${heading}` : `Question off the page in ${heading}`]
  if (question.review) parts.push('needs review')
  else if (question.accepted) parts.push('accepted')
  parts.push(question.line)
  return parts.join(', ')
}

function PageMark({ page }: { page: number }) {
  const continued = page > 1
  return (
    <div className="mx-1 my-1.5 flex items-center gap-2" role="separator">
      {continued && <span className="h-px flex-1 border-t border-dashed border-[#49C8FF]" aria-hidden />}
      <span className="text-[11px] font-bold text-[#1F6E91]">Page {page}</span>
      <span className={`h-px flex-1 ${continued ? 'border-t border-dashed border-[#49C8FF]' : 'bg-[#49C8FF]'}`} aria-hidden />
    </div>
  )
}

function Counts({ accepted, review }: { accepted: number, review: number }) {
  if (accepted === 0 && review === 0) return null
  return (
    <span className="flex shrink-0 items-center gap-1 text-xs font-medium tabular-nums" aria-hidden>
      {accepted > 0 && (
        <span className="inline-flex items-center gap-0.5 text-emerald-700">
          <Check size={12} />
          {accepted}
        </span>
      )}
      {review > 0 && (
        <span className="inline-flex items-center gap-0.5 text-amber-800">
          <CircleAlert size={12} />
          {review}
        </span>
      )}
    </span>
  )
}

function Grip({ handle, label }: { handle: DraggableProvidedDragHandleProps | null, label: string }) {
  return (
    <span
      {...handle}
      aria-label={handle ? label : undefined}
      aria-hidden={handle ? undefined : true}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 ${handle ? 'cursor-grab active:cursor-grabbing' : ''}`}
    >
      <GripVertical size={14} aria-hidden />
    </span>
  )
}

function MoveArrows({
  label, index, count, disabled, onMove,
}: {
  label: string
  index: number
  count: number
  disabled: boolean
  onMove: (from: number, to: number) => void
}) {
  const button = 'inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-800 disabled:cursor-default'
  return (
    <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center bg-inherit pr-0.5 opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
      <button type="button" className={button} aria-label={`Move ${label} up`} disabled={disabled || index === 0} onClick={() => onMove(index, index - 1)}>
        <ArrowUp size={12} aria-hidden />
      </button>
      <button type="button" className={button} aria-label={`Move ${label} down`} disabled={disabled || index >= count - 1} onClick={() => onMove(index, index + 1)}>
        <ArrowDown size={12} aria-hidden />
      </button>
    </span>
  )
}

function questionClone(section: OutlineSection): DraggableChildrenFn {
  return function QuestionPreview(provided, _snapshot, rubric) {
    const question = section.questions[rubric.source.index]
    if (!question) return null
    return (
      <div
        ref={provided.innerRef}
        {...provided.draggableProps}
        {...provided.dragHandleProps}
        className="truncate rounded-md bg-white px-2 py-1 text-[13px] text-slate-700 shadow-md"
      >
        {question.number ? `${question.number}. ` : ''}{question.line}
      </div>
    )
  }
}

export default function WorksheetOutline({
  items, selectedIndex, onSelect, onChange, onAdd, disabled, pages,
}: WorksheetOutlineProps) {
  const titleId = useId()
  const outline = buildOutline(items, pages)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set())
  const selectedSectionId = outline.find((section) => section.questions.some((question) => question.index === selectedIndex))?.id ?? null

  useEffect(() => {
    if (!selectedSectionId) return
    setCollapsed((current) => {
      if (!current.has(selectedSectionId)) return current
      const next = new Set(current)
      next.delete(selectedSectionId)
      return next
    })
  }, [selectedSectionId])

  function publish(move: OutlineMove) {
    if (disabled) return
    const next = commitOutlineMove(items, move)
    if (next) onChange(next)
  }

  function onDragEnd(result: DropResult) {
    const move = outlineMoveFromDrop(result)
    if (move) publish(move)
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const target = event.target
    if (!(target instanceof HTMLElement) || !target.hasAttribute('data-outline-select')) return
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-outline-select]')]
    const at = buttons.indexOf(target as HTMLButtonElement)
    const next = buttons[at + (event.key === 'ArrowDown' ? 1 : -1)]
    if (!next) return
    event.preventDefault()
    next.focus()
    next.click()
  }

  const renderSectionClone: DraggableChildrenFn = (provided, _snapshot, rubric) => {
    const section = outline[rubric.source.index]
    if (!section) return null
    const open = !collapsed.has(section.id)
    return (
      <div
        ref={provided.innerRef}
        {...provided.draggableProps}
        {...provided.dragHandleProps}
        className="rounded-md bg-white text-[13px] text-slate-800 shadow-md"
      >
        <div className="truncate px-2 py-1 font-semibold">{outlineHeading(section)}</div>
        {open && section.questions.map((question) => (
          <div key={question.index} className="truncate px-2 py-0.5 pl-6 font-normal text-slate-600">
            {question.number ? `${question.number}. ` : ''}{question.line}
          </div>
        ))}
      </div>
    )
  }

  const sectionBreaks = new Map<string, number>()
  const questionBreaks = new Map<number, number>()
  let seenPage: number | null = null
  for (const section of outline) {
    let opened = false
    for (const question of section.questions) {
      if (question.page === null) continue
      if (!opened) {
        opened = true
        if (question.page !== seenPage) {
          sectionBreaks.set(section.id, question.page)
          seenPage = question.page
        }
        continue
      }
      if (question.page !== seenPage) {
        questionBreaks.set(question.index, question.page)
        seenPage = question.page
      }
    }
  }

  return (
    <nav
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
      className="no-print box-border flex h-full min-h-0 w-full flex-col bg-white text-[13px] text-slate-800"
    >
      <h2 id={titleId} className="shrink-0 border-b border-slate-200 bg-white px-3 py-2 text-sm font-semibold">
        Outline
      </h2>
      {/* Clones portal to the document. Ancestors here stay free of CSS transforms so that fixed drag position is not offset. */}
      <DragDropContext onDragEnd={onDragEnd}>
        <Droppable droppableId={OUTLINE_SECTION_LIST} type="section" isDropDisabled={disabled} renderClone={renderSectionClone}>
          {(sectionDrop) => (
            <div
              ref={sectionDrop.innerRef}
              {...sectionDrop.droppableProps}
              className="min-h-0 w-full min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain p-1.5"
            >
              {outline.length === 0 && (
                <p className="px-2 py-6 text-center text-xs text-slate-500">No sections yet.</p>
              )}
              {outline.map((section, sectionIndex) => {
                const heading = outlineHeading(section)
                const open = !collapsed.has(section.id)
                const contains = selectedIndex !== null && section.questions.some((question) => question.index === selectedIndex)
                const pageBreak = sectionBreaks.get(section.id)
                return (
                  <Draggable key={section.id} draggableId={`outline-section:${section.id}`} index={sectionIndex} isDragDisabled={disabled}>
                    {(sectionDrag) => (
                      <div
                        ref={sectionDrag.innerRef}
                        {...sectionDrag.draggableProps}
                        data-current={contains ? 'true' : undefined}
                        className={`min-w-0 rounded-md border-l-2 ${contains ? 'border-[#0d9488]' : 'border-transparent'}`}
                      >
                        {pageBreak ? <PageMark page={pageBreak} /> : null}
                        <div className="group relative flex min-w-0 items-center gap-0.5 bg-white">
                          <button
                            type="button"
                            aria-expanded={open}
                            aria-label={`${open ? 'Collapse' : 'Expand'} ${heading}`}
                            onClick={() => setCollapsed((current) => {
                              const next = new Set(current)
                              if (next.has(section.id)) next.delete(section.id)
                              else next.add(section.id)
                              return next
                            })}
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                          >
                            {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
                          </button>
                          <Grip handle={sectionDrag.dragHandleProps} label={`Drag section ${heading}`} />
                          <button
                            type="button"
                            data-outline-select=""
                            data-outline-heading={heading}
                            onClick={() => onSelect(section.firstIndex, 'section')}
                            aria-label={sectionLabel(section)}
                            className="flex min-w-0 flex-1 items-center gap-1 py-1 pr-1 text-left"
                          >
                            <span className="min-w-0 flex-1 truncate font-semibold">{heading}</span>
                            {section.held && <span className="shrink-0 text-xs font-normal text-slate-400">Off page</span>}
                            <Counts accepted={section.accepted} review={section.review} />
                          </button>
                          <MoveArrows
                            label={`section ${heading}`}
                            index={sectionIndex}
                            count={outline.length}
                            disabled={disabled}
                            onMove={(from, to) => publish({ type: 'section', from, to })}
                          />
                        </div>
                        {open && (
                          <Droppable droppableId={`${OUTLINE_ROW_PREFIX}${section.id}`} type="row" isDropDisabled={disabled} renderClone={questionClone(section)}>
                            {(rowDrop) => (
                              <div ref={rowDrop.innerRef} {...rowDrop.droppableProps} className="min-w-0">
                                {section.questions.map((question, rowIndex) => {
                                  const selected = question.index === selectedIndex
                                  const pageBreak = questionBreaks.get(question.index)
                                  return (
                                    <Draggable key={question.index} draggableId={`outline-row:${question.index}`} index={rowIndex} isDragDisabled={disabled}>
                                      {(rowDrag) => (
                                        <div ref={rowDrag.innerRef} {...rowDrag.draggableProps} className="min-w-0">
                                        {pageBreak ? <PageMark page={pageBreak} /> : null}
                                        <div
                                          className={`group relative flex min-w-0 items-center rounded-md pl-6 ${selected ? 'bg-[#e6f6ff] text-[#114257]' : 'bg-white text-slate-700'}`}
                                        >
                                          <Grip handle={rowDrag.dragHandleProps} label={`Drag question ${question.number ?? 'off the page'} in ${heading}`} />
                                          <button
                                            type="button"
                                            data-outline-select=""
                                            data-outline-index={question.index}
                                            aria-current={selected ? 'true' : undefined}
                                            aria-label={questionLabel(question, heading)}
                                            onClick={() => onSelect(question.index, 'question')}
                                            className="flex min-w-0 flex-1 items-center gap-1 py-1 pr-1 text-left"
                                          >
                                            <span className="w-5 shrink-0 text-xs tabular-nums text-slate-400">{question.number ?? ''}</span>
                                            {question.review && <CircleAlert size={12} className="shrink-0 text-amber-800" aria-hidden />}
                                            {question.accepted && <Check size={12} className="shrink-0 text-emerald-700" aria-hidden />}
                                            <span className={`min-w-0 flex-1 truncate ${question.held ? 'text-slate-400' : ''}`}>{question.line}</span>
                                          </button>
                                          <MoveArrows
                                            label={`question ${question.number ?? 'off the page'} in ${heading}`}
                                            index={rowIndex}
                                            count={section.questions.length}
                                            disabled={disabled}
                                            onMove={(from, to) => publish({ type: 'question', sectionId: section.id, from, to })}
                                          />
                                        </div>
                                        </div>
                                      )}
                                    </Draggable>
                                  )
                                })}
                                {rowDrop.placeholder}
                              </div>
                            )}
                          </Droppable>
                        )}
                      </div>
                    )}
                  </Draggable>
                )
              })}
              {sectionDrop.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>
      {onAdd && (
        <button
          type="button"
          onClick={onAdd}
          disabled={disabled}
          className="flex w-full shrink-0 items-center gap-1.5 border-t border-violet-200 bg-violet-700 px-3 py-2 text-left text-[13px] font-semibold text-white hover:bg-violet-800 disabled:cursor-default disabled:bg-violet-300"
        >
          <Plus size={14} aria-hidden />
          Add section
        </button>
      )}
    </nav>
  )
}
