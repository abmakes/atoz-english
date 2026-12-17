'use client'

import { useState } from 'react'
import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd'
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { WorksheetItem } from '@/lib/lesson/assess'
import {
  applyWorksheetOrder,
  assignSectionIds,
  groupExercises,
  moveWithin,
  type ExerciseGroup,
} from '@/lib/lesson/worksheet-order'

const SECTION_LIST = 'worksheet-sections'

function rowDroppableId(sectionId: string): string {
  return `rows:${sectionId}`
}

function OrderButtons({
  label,
  index,
  count,
  onMove,
}: {
  label: string
  index: number
  count: number
  onMove: (from: number, to: number) => void
}) {
  return (
    <div className="flex shrink-0 gap-1">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8 border-violet-200 text-violet-800 hover:bg-violet-100"
        aria-label={`Move ${label} up`}
        disabled={index === 0}
        onClick={() => onMove(index, index - 1)}
      >
        <ArrowUp size={16} />
      </Button>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-8 w-8 border-violet-200 text-violet-800 hover:bg-violet-100"
        aria-label={`Move ${label} down`}
        disabled={index >= count - 1}
        onClick={() => onMove(index, index + 1)}
      >
        <ArrowDown size={16} />
      </Button>
    </div>
  )
}

export default function WorksheetOrder({
  items,
  onChange,
  disabled = false,
}: {
  items: WorksheetItem[]
  onChange: (items: WorksheetItem[]) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [groups, setGroups] = useState<ExerciseGroup[]>([])

  const onOpenChange = (next: boolean) => {
    if (next) setGroups(assignSectionIds(groupExercises(items)))
    setOpen(next)
  }

  const moveSections = (from: number, to: number) => {
    setGroups((current) => moveWithin(current, from, to))
  }

  const moveRows = (sectionId: string, from: number, to: number) => {
    setGroups((current) => current.map((group) => {
      if (group.id !== sectionId) return group
      const nextItems = moveWithin(group.items, from, to)
      return nextItems === group.items ? group : { ...group, items: [...nextItems] }
    }))
  }

  const onDragEnd = (result: DropResult) => {
    const destination = result.destination
    if (!destination) return
    if (result.type === 'section') {
      moveSections(result.source.index, destination.index)
      return
    }
    if (result.type !== 'row' || destination.droppableId !== result.source.droppableId) return
    const sectionId = result.source.droppableId.slice('rows:'.length)
    moveRows(sectionId, result.source.index, destination.index)
  }

  const apply = () => {
    if (disabled) return
    onChange(applyWorksheetOrder(groups))
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" disabled={disabled} className="no-print bg-violet-700 text-white hover:bg-violet-800">
          Reorder
        </Button>
      </DialogTrigger>
      {/* The drag library uses fixed positioning. A transformed dialog would offset the dragged item. */}
      <DialogContent style={{ inset: 0, margin: 'auto', height: 'fit-content', transform: 'none', translate: 'none', animation: 'none' }}
        className="flex max-h-[85vh] w-[calc(100%-1.5rem)] max-w-xl flex-col gap-4 overflow-hidden border-violet-200 bg-white p-4 sm:p-6">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="text-violet-950">Reorder the worksheet</DialogTitle>
          <DialogDescription className="text-sky-900">
            Drag a section or a question, or use the up and down buttons. Apply saves this as one change you can undo.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          {groups.length === 0 ? (
            <p className="rounded-xl border border-dashed border-violet-200 bg-violet-50/70 px-3 py-6 text-center text-sm text-violet-900">
              This worksheet has no questions yet.
            </p>
          ) : (
            <DragDropContext onDragEnd={onDragEnd}>
              <Droppable droppableId={SECTION_LIST} type="section">
                {(sectionDrop) => (
                  <div ref={sectionDrop.innerRef} {...sectionDrop.droppableProps} className="space-y-3">
                    {groups.map((group, sectionIndex) => {
                      const name = group.title.replace(/^[A-Z]{1,2}\.\s+/, '')
                      const sectionLabel = `section ${sectionIndex + 1}, ${name}`
                      return (
                        <Draggable key={group.id} draggableId={`section:${group.id}`} index={sectionIndex}>
                          {(sectionDrag) => (
                            <section
                              ref={sectionDrag.innerRef}
                              {...sectionDrag.draggableProps}
                              className="rounded-xl border border-violet-200 bg-violet-50/60 p-3 shadow-sm"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  {...sectionDrag.dragHandleProps}
                                  aria-label={`Drag ${sectionLabel}`}
                                  className="inline-flex cursor-grab rounded-md p-1 text-violet-700 active:cursor-grabbing"
                                >
                                  <GripVertical size={18} aria-hidden />
                                </span>
                                <h3 className="min-w-0 flex-1 text-sm font-bold text-violet-950">{name}</h3>
                                <OrderButtons label={sectionLabel} index={sectionIndex} count={groups.length} onMove={moveSections} />
                              </div>
                              {group.instruction ? <p className="mt-1 pl-8 text-xs leading-5 text-sky-900">{group.instruction}</p> : null}
                              <Droppable droppableId={rowDroppableId(group.id)} type="row">
                                {(rowDrop) => (
                                  <div ref={rowDrop.innerRef} {...rowDrop.droppableProps} className="mt-2 space-y-2">
                                    {group.items.map((entry, rowIndex) => {
                                      const rowLabel = `question ${rowIndex + 1} in ${name}`
                                      return (
                                        <Draggable key={entry.index} draggableId={`row:${entry.index}`} index={rowIndex}>
                                          {(rowDrag) => (
                                            <div
                                              ref={rowDrag.innerRef}
                                              {...rowDrag.draggableProps}
                                              className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-white px-2 py-2"
                                            >
                                              <span
                                                {...rowDrag.dragHandleProps}
                                                aria-label={`Drag ${rowLabel}`}
                                                className="inline-flex cursor-grab rounded-md p-1 text-sky-700 active:cursor-grabbing"
                                              >
                                                <GripVertical size={16} aria-hidden />
                                              </span>
                                              <p className="min-w-0 flex-1 truncate text-sm text-slate-800" title={entry.item.line}>
                                                {entry.item.line}
                                              </p>
                                              <OrderButtons
                                                label={rowLabel}
                                                index={rowIndex}
                                                count={group.items.length}
                                                onMove={(from, to) => moveRows(group.id, from, to)}
                                              />
                                            </div>
                                          )}
                                        </Draggable>
                                      )
                                    })}
                                    {rowDrop.placeholder}
                                  </div>
                                )}
                              </Droppable>
                            </section>
                          )}
                        </Draggable>
                      )
                    })}
                    {sectionDrop.placeholder}
                  </div>
                )}
              </Droppable>
            </DragDropContext>
          )}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" className="border-violet-200 text-violet-900 hover:bg-violet-50" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={disabled} className="bg-violet-700 text-white hover:bg-violet-800" onClick={apply}>
            Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
