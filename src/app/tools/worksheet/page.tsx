'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Check, ChevronDown, FileText, Images, Loader2, Pencil, SlidersHorizontal, Sparkles, Tags, X,
} from 'lucide-react'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { TagDrawer } from '@/components/management_ui/TagDrawer'
import WorksheetSetup, { defaultWorksheetSections, type WorksheetPick } from '@/components/lesson/WorksheetSetup'
import WorksheetStart from '@/components/lesson/WorksheetStart'
import WorksheetPictures from '@/components/lesson/WorksheetPictures'
import WorksheetPresets from '@/components/lesson/WorksheetPresets'
import { useWorksheetStyle } from '@/components/lesson/useWorksheetStyle'
import { WorkspaceAction, WorkspaceCard, WorkspacePage, WorkspaceTitle } from '@/components/workspace'
import { ALL_TAG_CATEGORIES } from '@/lib/tags'
import { CEFR_LEVELS, levelFromTags, levelLabelFromId, normalizeCefrLevel, type CefrLevelId } from '@/lib/taxonomy/quiz-taxonomy'
import { generateWithBilling } from '@/lib/billing/client'
import { validPictureDraft, type PictureDraft } from '@/lib/lesson/picture-round'
import { extractPage, looksLikeExample, suggestedPictureWords, worksheetBrief } from '@/lib/lesson/worksheet-brief'

interface SheetSummary {
  id: string
  title: string
  level: string
}

type Choice = { pages: 1 | 2; sections: WorksheetPick[] }
const sectionNames: Record<WorksheetPick, string> = {
  choice: 'multiple choice', gap: 'fill the gaps', circle: 'circle the word',
  unjumble: 'word order', write: 'sentence writing', long: 'long answers',
}

function SavedWorksheets() {
  const [sheets, setSheets] = useState<SheetSummary[]>([])
  const [libraryStatus, setLibraryStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/tools/worksheets', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Could not load saved worksheets.')
        return response.json() as Promise<{ sheets: SheetSummary[] }>
      })
      .then((body) => {
        if (controller.signal.aborted) return
        setSheets(body.sheets)
        setLibraryStatus('ready')
      })
      .catch(() => {
        if (!controller.signal.aborted) setLibraryStatus('error')
      })
    return () => controller.abort()
  }, [])


  return (
    <section id="saved-worksheets" className="tw-section">
      <div className="tw-section-head">
        <WorkspaceTitle as="h2">Saved worksheets</WorkspaceTitle>
        <Link href="/tools/worksheet-runs" className="tw-textlink">Generation reports</Link>
      </div>
      <ul className="tw-sheet-list">
        {sheets.map(sheet => (
          <li key={sheet.id}>
            <Link href={`/tools/worksheet/${sheet.id}`} className="tw-sheet">
              <FileText className="tw-sheet-icon" size={18} />
              <span className="tw-truncate">{sheet.title}</span>
              <span className="tw-sheet-level">{sheet.level.replace('_', '-')}</span>
            </Link>
          </li>
        ))}
      </ul>
      {libraryStatus === 'loading' && <p className="tw-note" role="status">Loading saved worksheets…</p>}
      {libraryStatus === 'error' && <p className="tw-note tw-note-bad" role="status">Could not load saved worksheets.</p>}
      {libraryStatus === 'ready' && !sheets.length && <p className="tw-note">Your first worksheet will appear here.</p>}
    </section>
  )
}

function WorksheetCreator() {
  const router = useRouter()
  const preferences = useWorksheetStyle()
  const [notes, setNotes] = useState('')
  const [page, setPage] = useState<ReturnType<typeof extractPage> | null>(null)
  const [manualLevel, setManualLevel] = useState<CefrLevelId | null>(null)
  const [manualTags, setManualTags] = useState<string[]>([])
  const [title, setTitle] = useState('')
  const [grammar, setGrammar] = useState('')
  const [pictures, setPictures] = useState<PictureDraft[]>([])
  const [options, setOptions] = useState<Choice | null>(null)
  const [editingOptions, setEditingOptions] = useState(false)
  const [editingTitle, setEditingTitle] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [writing, setWriting] = useState(false)
  const [personal, setPersonal] = useState<boolean | null>(null)
  const [error, setError] = useState('')
  const picturePanel = useRef<HTMLDetailsElement>(null)
  const submitting = useRef(false)
  const busy = scanning || uploading || writing

  useEffect(() => {
    const controller = new AbortController()
    void fetch('/api/billing/account', { signal: controller.signal, cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(account => { if (typeof account?.personal === 'boolean') setPersonal(account.personal) })
      .catch(() => undefined)
    return () => controller.abort()
  }, [])

  const cost = personal === null ? '1 credit or personal key' : personal ? 'Personal key' : '1 credit'
  const level = manualLevel ?? page?.level ?? 'A1'
  const tags = [...new Set([...manualTags, ...(page?.tags ?? [])])]
  const brief = worksheetBrief({ tags, level, notes, title, grammar, pictures, pageText: page?.text ?? '', vocabulary: page?.vocabulary })
  const suggestions = suggestedPictureWords(notes, page?.vocabulary ?? [])
  const useQuestions = looksLikeExample(notes) && notes.trim().split('\n')[0].endsWith('?')
  const automatic: Choice = { pages: 1, sections: defaultWorksheetSections(level, !!pictures.length || useQuestions) }
  const choice = options ?? automatic
  const includePictures = pictures.length > 0 && choice.sections.includes('choice')
  const invalidPicture = includePictures && pictures.some(picture => !validPictureDraft(picture))
  const toggleTag = (tag: string) => {
    if (normalizeCefrLevel(tag)) {
      setManualLevel(null)
      return
    }
    if (tags.includes(tag)) {
      setManualTags(manualTags.filter(value => value !== tag))
      if (page) setPage({ ...page, tags: page.tags.filter(value => value !== tag) })
    } else setManualTags([...manualTags, tag])
    setError('')
  }

  function changePictures(next: PictureDraft[]) {
    if (options && next.length > pictures.length && !options.sections.includes('choice')) {
      setOptions({ ...options, sections: ['choice', ...options.sections] })
    }
    setPictures(next)
    setError('')
  }

  async function generate() {
    if (busy || submitting.current || !brief.ready || brief.error) return
    if (invalidPicture) {
      if (picturePanel.current) {
        picturePanel.current.open = true
        picturePanel.current.scrollIntoView({ block: 'center' })
      }
      setError('Select one correct answer and give each choice a different name.')
      return
    }
    submitting.current = true
    setWriting(true)
    setError('')
    try {
      const response = await generateWithBilling('/api/tools/worksheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: brief.title, level, source: brief.source, grammar: brief.grammar,
          ...choice, pictures: includePictures ? pictures : [],
        }),
      })
      const body = (await response.json()) as { id?: string; error?: string }
      if (!response.ok || !body.id) throw new Error(body.error || 'Could not write the worksheet.')
      router.push(`/tools/worksheet/${body.id}`)
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'Could not write the worksheet.')
      submitting.current = false
      setWriting(false)
    }
  }

  return (
    <WorkspacePage>
      <header className="tw-top">
        <WorkspaceTitle
          icon={<FileText size={22} />}
          lede="Turn a photo, topic or sample question into exercises with an answer key."
        >
          Make a worksheet
        </WorkspaceTitle>
        <div className="tw-toolbar">
          <a className="tw-textlink" href="#saved-worksheets">My worksheets</a>
          {preferences.failed ? (
            <button type="button" className="tw-textlink" onClick={preferences.retry}>Retry loading presets</button>
          ) : (
            <WorksheetPresets style={preferences.style} canBrand={preferences.canBrand}
              disabled={busy || preferences.loading} onSave={preferences.save} />
          )}
        </div>
      </header>
      <WorkspaceCard as="fieldset" disabled={busy}>
        <WorksheetStart notes={notes} onNotes={text => { setNotes(text); setError('') }}
          scanning={scanning} setScanning={setScanning} cost={cost} hasPage={!!page}
          disabled={writing || uploading || editingOptions}
          onScan={result => { setPage(extractPage(result)); setError('') }} />
        {page && (
          <div className="tw-status">
            <div className="tw-status-head">
              <span role="status" className="tw-status-label"><Check size={17} /> Page scanned · {levelLabelFromId(page.level)} suggested</span>
              <button type="button" aria-label="Remove scanned page" className="tw-icon" onClick={() => setPage(null)}><X size={16} /></button>
            </div>
            <p className="tw-status-line tw-break">{page.text.split('\n')[0]}</p>
            {page.vocabulary.length > 0 && (
              <div className="tw-tags">
                {page.vocabulary.map((word, index) => <button type="button" key={index}
                  className="tw-tag"
                  aria-label={`Remove word ${word}`}
                  onClick={() => setPage({ ...page, vocabulary: page.vocabulary.filter((_, i) => i !== index) })}>
                  <span className="tw-break">{word}</span><X size={12} />
                </button>)}
              </div>
            )}
            <details className="tw-fold">
              <summary className="tw-fold-summary">Edit extracted notes</summary>
              <textarea className="tw-textarea" rows={5} aria-label="Extracted lesson notes"
                value={page.text} onChange={event => setPage({ ...page, text: event.target.value })} />
            </details>
          </div>
        )}
        <div className="tw-row tw-block">
          <TagDrawer allTags={ALL_TAG_CATEGORIES} selectedTags={[levelLabelFromId(level), ...tags]}
            onTagToggle={toggleTag}
            onSelectedTagsChange={next => setManualLevel(levelFromTags(next) ?? level)}
            title="Topics and grammar" description="Pick a topic, a grammar point or both. You can generate from these choices alone."
            triggerElement={
              <WorkspaceAction tone="quiet">
                <Tags size={16} /> Topics &amp; grammar
              </WorkspaceAction>
            } />
          {tags.map(tag => (
            <button key={tag} type="button" className="tw-tag"
              aria-label={`Remove ${tag}`} onClick={() => toggleTag(tag)}>
              <span className="tw-break">{tag}</span><X size={14} />
            </button>
          ))}
          {!tags.length && <span className="tw-hint">Choose from the list instead of typing.</span>}
        </div>
        <div className="tw-level-row">
          <div role="group" aria-label="English level" className="tw-row">
            <span className="tw-level-name">Level</span>
            {CEFR_LEVELS.map(item => (
              <button key={item.id} type="button" title={item.description} aria-pressed={level === item.id}
                className="tw-chip"
                onClick={() => setManualLevel(item.id)}>{item.label}</button>
            ))}
          </div>
          <WorkspaceAction tone="quiet" className="tw-action-wrap"
            onClick={() => setEditingOptions(true)} aria-label="Customize length and exercises">
            <SlidersHorizontal size={16} />{choice.pages === 1 ? '1 page' : '2 pages'} · {options ? `${choice.sections.length} exercise types` : 'Mixed practice'}<ChevronDown size={15} />
          </WorkspaceAction>
        </div>
        <details ref={picturePanel} className="tw-details">
          <summary className="tw-summary">
            <Images className="tw-sheet-icon" size={18} />
            <span className="tw-summary-label">
              {pictures.length ? `${pictures.length} picture question${pictures.length === 1 ? '' : 's'}` :
                suggestions.length >= 3 ? `Find pictures for ${suggestions.length} lesson words` : 'Add picture questions'}
            </span>
            <span className="tw-summary-note">{pictures.length ? 'Edit' : 'Optional'}</span>
            <ChevronDown className="tw-chevron" size={15} />
          </summary>
          <WorksheetPictures pictures={pictures} onChange={changePictures} suggestions={suggestions}
            uploading={uploading} setUploading={setUploading} />
        </details>
        {!!pictures.length && !includePictures && <p role="status" className="tw-warn">Select Multiple choice in exercise settings to include your pictures.</p>}
        {editingTitle && (
          <div className="tw-split">
            <label className="tw-label">Worksheet title
              <input className="tw-input" maxLength={160} value={title} placeholder={brief.title}
                onChange={event => setTitle(event.target.value)} />
            </label>
            <label className="tw-label">Additional grammar
              <input className="tw-input" maxLength={500} value={grammar} placeholder="e.g. irregular past tense verbs"
                onChange={event => setGrammar(event.target.value)} />
            </label>
          </div>
        )}
        {(error || brief.error) && <p className="tw-alert" role="alert">{brief.error || error}</p>}
        <div className="tw-footer">
          <div className="tw-footer-copy">
            <button type="button" aria-expanded={editingTitle} className="tw-edit" onClick={() => setEditingTitle(!editingTitle)}>
              <span className="tw-truncate">{brief.ready ? brief.title : 'Title & extra details'}</span><Pencil size={14} />
            </button>
            <p className="tw-sub">{choice.sections.map(section => sectionNames[section]).join(' · ')}</p>
          </div>
          <WorkspaceAction onClick={() => void generate()} disabled={busy || !brief.ready || !!brief.error}>
            {writing ? <><Loader2 className="animate-spin" size={18} /> Writing worksheet…</> : <>
              <Sparkles size={18} /> Make worksheet <span className="tw-cost">{personal ? 'Personal key' : personal === null ? '1 credit / key' : '1 credit'}</span>
            </>}
          </WorkspaceAction>
        </div>
      </WorkspaceCard>
      <p className="tw-fineprint">Leave out student names and personal details. Scans extract lesson content. Choose worksheet pictures separately.</p>
      <Dialog open={editingOptions} onOpenChange={setEditingOptions}>
        <DialogContent className="teacher-workspace max-h-[88dvh] w-[94vw] max-w-2xl overflow-y-auto rounded-2xl border-slate-200">
          <DialogTitle className="sr-only">Worksheet settings</DialogTitle>
          <DialogDescription className="sr-only">Choose the page count and exercise types.</DialogDescription>
          <WorksheetSetup level={level} hasPictures={!!pictures.length} busy={busy} appearance="workspace" initialChoice={options ?? (useQuestions ? automatic : undefined)}
            actionLabel="Apply settings" onBack={() => setEditingOptions(false)}
            onWrite={next => { setOptions(next); setEditingOptions(false); setError('') }} />
          {options && <button className="tw-textlink tw-reset" type="button" onClick={() => { setOptions(null); setEditingOptions(false) }}>Reset to automatic choices</button>}
        </DialogContent>
      </Dialog>
      <SavedWorksheets />
    </WorkspacePage>
  )
}

export default function WorksheetToolPage() {
  return <ProtectedRoute><WorksheetCreator /></ProtectedRoute>
}
