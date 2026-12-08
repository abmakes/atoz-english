'use client'

import { use } from 'react'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import HomeworkReport from '@/components/management_ui/HomeworkReport'

export default function HomeworkAssignmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return (
    <ProtectedRoute>
      <div className="mx-auto w-full max-w-7xl px-2 pb-12 pt-4 sm:px-6 sm:pt-6">
        <HomeworkReport key={id} assignmentId={id} />
      </div>
    </ProtectedRoute>
  )
}
