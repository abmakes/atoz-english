'use client'

import { AlignCenter, AlignLeft, AlignRight, RotateCcw } from 'lucide-react'
import type { WorksheetItem } from '@/lib/lesson/assess'
import { WORKSHEET_FONTS, WORKSHEET_BODY_SIZES, WORKSHEET_HEADING_SIZES,
  WORKSHEET_LINE_SPACINGS, WORKSHEET_QUESTION_SPACINGS, WORKSHEET_SECTION_SPACINGS,
  type WorksheetSectionStyle, type WorksheetStyle } from '@/lib/lesson/worksheet-style'
import { formatSections } from '@/lib/lesson/worksheet-workspace'
import { worksheetFont } from '@/lib/lesson/worksheet-fonts'

interface Props {
  defaults: WorksheetStyle
  items: WorksheetItem[]
  index: number | null
  disabled: boolean
  onChange: (items: WorksheetItem[]) => void
}

export default function WorksheetFormatting({ defaults, items, index, disabled, onChange }: Props) {
  const rows = index === null ? items : [items[index]]
  function read<K extends keyof WorksheetSectionStyle>(key: K, fallback: NonNullable<WorksheetSectionStyle[K]>) {
    const first = rows[0]?.sectionStyle?.[key] ?? fallback
    return rows.every(row => (row.sectionStyle?.[key] ?? fallback) === first) ? first : undefined
  }
  function apply(patch: WorksheetSectionStyle | null) {
    onChange(formatSections(items, index, patch))
  }
  const alignment = read('alignment', 'left')
  const spacing = read('questionSpacing', 'normal')
  const storedGap = rows[0]?.sectionStyle?.sectionSpacing
  const sectionGap = rows.every(row => row.sectionStyle?.sectionSpacing === storedGap) ? storedGap : undefined
  const line = read('lineSpacing', 1.4)
  return (
    <fieldset className="ws-format" disabled={disabled || !rows.length}>
      <legend className="sr-only">{index === null ? 'Layout for every section' : 'Layout'}</legend>
      {(['heading', 'body'] as const).map(key => {
        const family = key === 'heading' ? 'headingFont' : 'bodyFont'
        const size = key === 'heading' ? 'headingSize' : 'bodySize'
        const name = key === 'heading' ? 'Heading' : 'Body'
        const font = read(family, defaults[family])
        const points = read(size, defaults[size])
        return <div key={key}>
          <span className="ws-caption">{name}</span>
          <div className="flex gap-2">
            <select className="ws-input min-w-0 flex-1" aria-label={name + ' font'} style={{ fontFamily: worksheetFont(font || 'Inter') }}
              value={font ?? ''} onChange={e => apply({ [family]: e.target.value })}>
              {!font && <option disabled value="">Mixed</option>}
              {WORKSHEET_FONTS.map(f => <option key={f} style={{ fontFamily: worksheetFont(f) }}>{f}</option>)}
            </select>
            <select className="ws-input w-[4.7rem]" aria-label={name + ' size'} value={points ?? ''}
              onChange={e => apply({ [size]: Number(e.target.value) })}>
              {!points && <option disabled value="">Mixed</option>}
              {(key === 'heading' ? WORKSHEET_HEADING_SIZES : WORKSHEET_BODY_SIZES).map(pt => <option key={pt} value={pt}>{pt} pt</option>)}
            </select>
          </div>
        </div>
      })}
      <div>
        <span className="ws-caption">Alignment</span>
        <div className="ws-choice">
          {([['left', AlignLeft], ['center', AlignCenter], ['right', AlignRight]] as const).map(([value, Icon]) =>
            <button key={value} type="button" aria-label={'Align ' + value} aria-pressed={alignment === value}
              onClick={() => apply({ alignment: value })}><Icon size={16} /></button>)}
        </div>
      </div>
      <label className="flex items-center justify-between gap-2">Line spacing
        <select className="ws-input w-24" value={line ?? ''} onChange={e => apply({ lineSpacing: Number(e.target.value) })}>
          {!line && <option disabled value="">Mixed</option>}
          {WORKSHEET_LINE_SPACINGS.map(n => <option key={n}>{n}</option>)}
        </select>
      </label>
      <div>
        <span className="ws-caption">Question spacing</span>
        <div className="ws-choice">
          {WORKSHEET_QUESTION_SPACINGS.map(value => <button key={value} type="button"
            aria-pressed={spacing === value} onClick={() => apply({ questionSpacing: value })}>{value[0].toUpperCase() + value.slice(1)}</button>)}
        </div>
      </div>
      <div>
        <span className="ws-caption">Section spacing</span>
        <div className="ws-choice">
          {WORKSHEET_SECTION_SPACINGS.map(value => <button key={value} type="button"
            aria-pressed={sectionGap === value} onClick={() => apply({ sectionSpacing: value })}>{value[0].toUpperCase() + value.slice(1)}</button>)}
        </div>
      </div>
      <button type="button" disabled={!rows.some(row => row.sectionStyle)} className="ws-command"
        onClick={() => apply(null)}><RotateCcw size={14} /> Reset to my presets</button>
    </fieldset>
  )
}
