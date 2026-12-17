'use client'

import { useCallback, useRef } from 'react'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { recordEdit, undoEdit, type UndoStack } from '@/lib/lesson/worksheet-editor'

/** Both editors render the returned rows and save them through their own queue. */
export function useWorksheetHistory() {
  const stack = useRef<UndoStack>({ past: [], present: [] })
  const future = useRef<WorksheetItem[][]>([])

  const reset = useCallback((items: WorksheetItem[]) => {
    stack.current = { past: [], present: items }
    future.current = []
  }, [])

  function record(items: WorksheetItem[]) {
    const next = recordEdit(stack.current, items)
    if (next !== stack.current) future.current = []
    stack.current = next
    return next.present
  }

  function step(direction: 'undo' | 'redo') {
    if (direction === 'undo') {
      if (!stack.current.past.length) return
      future.current.push(stack.current.present)
      stack.current = undoEdit(stack.current)
    } else {
      const next = future.current.pop()
      if (!next) return
      stack.current = recordEdit(stack.current, next)
    }
    return stack.current.present
  }

  return { reset, record, step, canUndo: !!stack.current.past.length, canRedo: !!future.current.length }
}
