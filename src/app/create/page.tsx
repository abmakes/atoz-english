'use client'

import QuizEditor from "@/components/management_ui/QuizEditor"
import ProtectedRoute from "@/components/auth/ProtectedRoute"
import { useRouter, useSearchParams } from "next/navigation"
import { Suspense } from "react"
import CreateLoading from "./loading"
import { QuestionType } from "@/types/question_types"
import { savedQuizHref } from "@/lib/structured-question"

function CreateEditor() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const resumeDraftId = searchParams.get('draft') || undefined
  const from = searchParams.get('from')
  const creationMethod = from === 'ai' || from === 'spreadsheet' || from === 'prompt' ? from : undefined
  const initialQuizType = searchParams.get('type') === 'sorting' ? QuestionType.SORTING : undefined

  return (
    <QuizEditor
      key={resumeDraftId ?? `${creationMethod ?? 'manual'}:${initialQuizType ?? 'default'}`}
      mode="create"
      resumeDraftId={resumeDraftId}
      creationMethod={creationMethod}
      initialQuizType={initialQuizType}
      onSuccess={(quizId, quizType) => {
        router.push(savedQuizHref(quizId, quizType))
      }}
    />
  )
}

export default function CreatePage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={<CreateLoading />}
      >
        <CreateEditor />
      </Suspense>
    </ProtectedRoute>
  )
}
