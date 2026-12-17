'use client'

import { useState } from 'react'
import dynamic from 'next/dynamic'
import { ImagePlus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { savePastedQuestionImage } from '@/lib/images/pasted-question-image'
import { validPictureDraft, type PictureDraft } from '@/lib/lesson/picture-round'
import PictureRound from './PictureRound'

const ImageSelectModal = dynamic(() => import('@/components/management_ui/ImageSelectModal'))

export default function WorksheetPictures({ pictures, onChange, suggestions, uploading, setUploading }: {
  pictures: PictureDraft[]
  onChange: (pictures: PictureDraft[]) => void
  suggestions: string[]
  uploading: boolean
  setUploading: (value: boolean) => void
}) {
  const [picking, setPicking] = useState(false)
  const [error, setError] = useState('')

  async function addCustom(url: string, file?: File | null) {
    setPicking(false)
    setError('')
    if (file) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      if (!window.confirm('This picture will be saved in the shared public library. Do you have permission to share it?')) return
      setUploading(true)
      try {
        const saved = await savePastedQuestionImage(file)
        if (saved.imageFile) {
          URL.revokeObjectURL(saved.imageUrl)
          throw new Error('Could not save the image. Try again or use a library picture.')
        }
        url = saved.imageUrl
      } catch (problem) {
        setError(problem instanceof Error ? problem.message : 'Could not upload this image.')
        return
      } finally {
        setUploading(false)
      }
    }
    onChange([...pictures, { imageUrl: url, question: 'Which word matches the picture?', answers: [0, 1, 2].map(i => suggestions[i] ?? ''), correctAnswer: '' }])
  }

  const update = (index: number, patch: Partial<PictureDraft>) => onChange(
    pictures.map((picture, i) => index === i ? { ...picture, ...patch } : picture)
  )

  return (
    <fieldset disabled={uploading} className="mt-4 min-w-0 space-y-3">
      <PictureRound suggestions={suggestions} pictures={pictures} onAdd={items => onChange([...pictures, ...items])} />
      {pictures.map((picture, index) => (
        <details key={picture.imageUrl + index} open={!validPictureDraft(picture)} className="rounded-xl border bg-white p-3 text-sm">
          <summary className="cursor-pointer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={picture.imageUrl} alt="" className="mx-2 inline-block h-14 w-16 object-contain" />
            <b>{picture.correctAnswer || 'Choose the correct answer'}</b>
            <span className="ml-2 text-xs text-slate-500">Edit question</span>
          </summary>
          <div className="mt-3 space-y-2">
            <input aria-label={`Picture question ${index + 1}`} className="w-full rounded border p-2" maxLength={300}
              value={picture.question} onChange={event => update(index, { question: event.target.value })} />
            <p className="font-semibold">Select the correct answer</p>
            {picture.answers.map((answer, position) => (
              <div key={position} className="flex items-center gap-2">
                <input type="radio" name={`picture-${index}`} aria-label={`Mark choice ${position + 1} correct`}
                  disabled={!answer.trim()} checked={!!answer && picture.correctAnswer === answer}
                  onChange={() => update(index, { correctAnswer: answer })} />
                <input className="min-w-0 flex-1 rounded border p-2" maxLength={80} value={answer}
                  placeholder={`Choice ${position + 1}`} aria-label={`Choice ${position + 1}`}
                  onChange={event => {
                    const value = event.target.value
                    update(index, {
                      answers: picture.answers.map((word, i) => i === position ? value : word),
                      correctAnswer: answer && picture.correctAnswer === answer ? value : picture.correctAnswer,
                    })
                  }} />
              </div>
            ))}
            <button type="button" className="flex items-center gap-1 text-red-700" onClick={() => onChange(pictures.filter((_, i) => i !== index))}>
              <Trash2 size={14} /> Remove question
            </button>
          </div>
        </details>
      ))}
      <Button type="button" variant="outline" className="gap-2 px-4 text-sm" disabled={pictures.length >= 6}
        onClick={() => setPicking(true)}>
        <ImagePlus size={16} />{uploading ? 'Saving picture…' : 'Choose my own picture'}
      </Button>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {picking && <ImageSelectModal isOpen onClose={() => setPicking(false)} enableGiphy={false} showQuizSaveHint={false}
        onPasteFile={file => void addCustom('', file)}
        onImageSelect={(url, _metadata, file) => void addCustom(url, file)} />}
    </fieldset>
  )
}
