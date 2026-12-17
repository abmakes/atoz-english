'use client'

import { useId, useRef, useState } from 'react'
import { Loader2, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  DEFAULT_WORKSHEET_STYLE,
  WORKSHEET_FONTS,
  WORKSHEET_BODY_SIZES,
  WORKSHEET_HEADING_SIZES,
  type WorksheetStyle,
} from '@/lib/lesson/worksheet-style'
import { signatureFont, worksheetFont } from '@/lib/lesson/worksheet-fonts'

const SIGNATURE_MAX = 40
const FREE_SIGNATURE = 'Made with PlaytoZ'

export type WorksheetPresetsProps = {
  style: WorksheetStyle
  canBrand: boolean
  disabled?: boolean
  onSave: (next: WorksheetStyle) => Promise<void>
}

function copyStyle(style: WorksheetStyle): WorksheetStyle {
  return {
    headingFont: style.headingFont,
    bodyFont: style.bodyFont,
    headingSize: style.headingSize,
    bodySize: style.bodySize,
    signature: style.signature.slice(0, SIGNATURE_MAX),
  }
}

function fontNames(current: string): readonly string[] {
  const listed = WORKSHEET_FONTS as readonly string[]
  return listed.includes(current) ? listed : [current, ...listed]
}

function errorMessage(problem: unknown): string {
  if (problem instanceof Error && problem.message.trim()) return problem.message.trim()
  if (typeof problem === 'string' && problem.trim()) return problem.trim()
  return 'Could not save your presets. Try again.'
}

function FontField({
  id,
  label,
  value,
  disabled,
  onChange,
}: {
  id: string
  label: string
  value: string
  disabled: boolean
  onChange: (value: string) => void
}) {
  return (
    <div className="min-w-0">
      <Label htmlFor={id} className="text-[#114257]">{label}</Label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 h-10 w-full rounded-xl border border-sky-200 bg-white px-3 text-sm text-[#114257] outline-none focus-visible:ring-2 focus-visible:ring-violet-600 disabled:cursor-not-allowed disabled:opacity-60"
        style={{ fontFamily: worksheetFont(value) }}
      >
        {fontNames(value).map((name) => (
          <option key={name} value={name} style={{ fontFamily: worksheetFont(name) }}>
            {name}
          </option>
        ))}
      </select>
    </div>
  )
}

function SizeField({
  legend,
  name,
  value,
  options,
  disabled,
  onChange,
}: {
  legend: string
  name: string
  value: number
  options: readonly number[]
  disabled: boolean
  onChange: (value: number) => void
}) {
  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend className="text-sm font-medium text-[#114257]">{legend}</legend>
      <div className="mt-1.5 flex rounded-full border border-sky-200 bg-sky-50 p-0.5">
        {options.map((size) => {
          const selected = value === size
          return (
            <label
              key={size}
              className={`flex min-h-9 min-w-0 flex-1 cursor-pointer items-center justify-center rounded-full px-1 text-sm font-semibold focus-within:ring-2 focus-within:ring-violet-600 focus-within:ring-offset-1 ${
                selected ? 'bg-violet-700 text-white shadow-sm' : 'text-sky-950 hover:bg-white'
              } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
            >
              <input
                className="sr-only"
                type="radio"
                name={name}
                value={size}
                checked={selected}
                onChange={() => onChange(size)}
              />
              <span aria-hidden="true">{size}</span>
              <span className="sr-only">{size} point</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function LiveSample({ draft, signature }: { draft: WorksheetStyle; signature: string }) {
  return (
    <div
      role="region"
      aria-label="Live worksheet sample"
      className="flex h-full min-h-44 w-full flex-col rounded-xl border border-sky-200 bg-white p-3.5 shadow-[3px_3px_0_0_#ddd6fe]"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-sky-700">Preview</p>
      <p
        className="mt-2 font-bold leading-tight text-[#114257]"
        style={{ fontFamily: worksheetFont(draft.headingFont), fontSize: `${draft.headingSize}pt` }}
      >
        At the zoo
      </p>
      <div className="mt-2 h-px bg-sky-100" />
      <p
        className="mt-2 leading-snug text-slate-800"
        style={{ fontFamily: worksheetFont(draft.bodyFont), fontSize: `${draft.bodySize}pt` }}
      >
        1. The lion is bigger than the cat.
      </p>
      <p
        className="mt-auto break-words pt-4 text-right leading-tight text-slate-600"
        style={signature === FREE_SIGNATURE ? { fontFamily: worksheetFont('Inter'), fontSize: '9pt' } : { fontFamily: signatureFont, fontSize: '15pt' }}
      >
        {signature}
      </p>
    </div>
  )
}

export default function WorksheetPresets({ style, canBrand, disabled = false, onSave }: WorksheetPresetsProps) {
  const baseId = useId()
  const savingLock = useRef(false)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<WorksheetStyle>(() => copyStyle(style))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const busy = disabled || saving
  const previewSignature = canBrand ? draft.signature.trim() : FREE_SIGNATURE

  const changeOpen = (next: boolean) => {
    if (savingLock.current) return
    if (next) {
      setDraft(copyStyle(style))
      setError('')
    }
    setOpen(next)
  }

  const update = (patch: Partial<WorksheetStyle>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setError('')
  }

  const save = async () => {
    if (savingLock.current || disabled) return
    savingLock.current = true
    setSaving(true)
    setError('')
    const next: WorksheetStyle = {
      headingFont: draft.headingFont,
      bodyFont: draft.bodyFont,
      headingSize: draft.headingSize,
      bodySize: draft.bodySize,
      signature: canBrand ? draft.signature.trim().slice(0, SIGNATURE_MAX) : '',
    }
    try {
      await onSave(next)
      setOpen(false)
    } catch (problem) {
      setError(errorMessage(problem))
    } finally {
      savingLock.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className="h-9 gap-2 border-sky-200 px-3 text-sm font-semibold text-[#114257] hover:border-violet-300 hover:bg-sky-50 focus-visible:ring-violet-600"
        >
          <SlidersHorizontal aria-hidden="true" size={16} />
          My presets
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-2xl border-sky-100 text-[#114257] sm:rounded-2xl"
        onEscapeKeyDown={(event) => { if (savingLock.current) event.preventDefault() }}
        onPointerDownOutside={(event) => { if (savingLock.current) event.preventDefault() }}
      >
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="grandstander text-xl text-[#114257]">My presets</DialogTitle>
          <DialogDescription className="text-sm text-slate-600">
            These settings apply to every worksheet you open or create with this account.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_13.5rem]">
            <div className="order-2 grid gap-4 sm:order-1">
              <div className="grid gap-3 sm:grid-cols-2">
                <FontField
                  id={`${baseId}-heading-font`}
                  label="Heading font"
                  value={draft.headingFont}
                  disabled={busy}
                  onChange={(headingFont) => update({ headingFont })}
                />
                <FontField
                  id={`${baseId}-body-font`}
                  label="Body font"
                  value={draft.bodyFont}
                  disabled={busy}
                  onChange={(bodyFont) => update({ bodyFont })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <SizeField
                  legend="Heading size (pt)"
                  name={`${baseId}-heading-size`}
                  value={draft.headingSize}
                  options={WORKSHEET_HEADING_SIZES}
                  disabled={busy}
                  onChange={(headingSize) => update({ headingSize })}
                />
                <SizeField
                  legend="Text size (pt)"
                  name={`${baseId}-text-size`}
                  value={draft.bodySize}
                  options={WORKSHEET_BODY_SIZES}
                  disabled={busy}
                  onChange={(bodySize) => update({ bodySize })}
                />
              </div>
              {canBrand ? (
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <Label htmlFor={`${baseId}-signature`} className="text-[#114257]">Signature</Label>
                    <span className="text-xs tabular-nums text-slate-500">
                      <span className="sr-only">{draft.signature.length} of {SIGNATURE_MAX} characters</span>
                      <span aria-hidden="true">{draft.signature.length}/{SIGNATURE_MAX}</span>
                    </span>
                  </div>
                  <Input
                    id={`${baseId}-signature`}
                    value={draft.signature}
                    maxLength={SIGNATURE_MAX}
                    disabled={busy}
                    placeholder="Teacher Peter"
                    autoComplete="off"
                    aria-describedby={`${baseId}-signature-hint`}
                    onChange={(event) => update({ signature: event.target.value.slice(0, SIGNATURE_MAX) })}
                    className="mt-1.5 rounded-xl border-sky-200 text-sm text-[#114257] focus-visible:ring-violet-600 md:text-sm"
                    style={{ fontFamily: signatureFont }}
                  />
                  <p id={`${baseId}-signature-hint`} className="mt-1 text-xs text-slate-500">
                    Printed at the bottom of each page. Leave blank for no signature.
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-sm font-medium text-[#114257]">Signature</p>
                  <p
                    className="mt-1.5 rounded-xl border border-dashed border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-950"
                  >
                    {FREE_SIGNATURE}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">Paid plans can replace this line with a personal signature.</p>
                </div>
              )}
            </div>
            <div className="order-1 flex sm:order-2">
              <LiveSample draft={draft} signature={previewSignature} />
            </div>
          </div>
          {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
          <div className="flex flex-col-reverse gap-2 border-t border-sky-100 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setDraft(copyStyle(DEFAULT_WORKSHEET_STYLE))
                setError('')
              }}
              className="text-sky-800 hover:bg-sky-50 hover:text-sky-950"
            >
              Reset default
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => changeOpen(false)}
                className="flex-1 border-sky-200 text-[#114257] hover:bg-sky-50 sm:flex-none"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busy}
                aria-busy={saving}
                className="flex-1 gap-2 bg-violet-700 text-white hover:bg-violet-800 focus-visible:ring-violet-600 sm:flex-none"
              >
                {saving ? <Loader2 aria-hidden="true" className="animate-spin" size={16} /> : null}
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
          <p className="sr-only" role="status">{saving ? 'Saving presets' : ''}</p>
        </form>
      </DialogContent>
    </Dialog>
  )
}
