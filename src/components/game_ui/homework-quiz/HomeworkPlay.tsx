'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { displayNameKey, EXTRA_LIFE_AT, frameForCorrect, gradeChallengeTap, shouldShake, type FlameColor } from '@/lib/homework/rules'
import { floorForCorrect, QUESTIONS_PER_FLOOR, QUICK_QUESTIONS_PER_FLOOR, sceneAfterCorrect, towerAnswerCelebrations, TOWER_FLOORS, type TowerCelebration, type TowerScene } from '@/lib/homework/tower'
import { reshuffleAvoiding } from '@/lib/homework/queue'
import { formatDue } from '@/lib/assignments/due'
import { readChallengeTry, rememberChallengeTry, submitChallengeTry } from '@/lib/homework/localChallenge'
import { flushHomeworkTry, readHomeworkTry, rememberHomeworkTry } from '@/lib/homework/localProgress'
import { sceneBackgroundUrl, sceneThemeId } from '@/lib/themes'
import { EndScreen, QuizScreen, sceneShell, screenPalette, StartScreen } from '@/components/game_ui/homework-quiz/HomeworkScreens'
import { TowerCutscene } from './TowerScene'
import { TowerQuizEffects, type TowerReactionKind } from './TowerHazards'
import { CELEBRATION_MS, preloadTowerArt, preloadTowerEntrance } from './towerArt'

const CLIENT_KEY = 'playtoz-homework-client'

type AnswerVerdict = {
  selected: string
  note: string | null
  reaction?: TowerReactionKind
  celebrationLabel?: string
}

type Mode = 'HOMEWORK' | 'CHALLENGE'
type StartMode = Mode | 'QUICK_CHALLENGE'

interface PublicQuestion {
  id: string
  question: string
  imageUrl: string | null
  answers: string[]
  correctAnswer: string
}

interface GradedAnswer {
  questionId: string
  questionText: string
  selectedAnswer: string
  correctAnswer: string
  correct: boolean
  order: number
}

interface PlayState {
  attemptId: string
  mode: Mode
  status: 'IN_PROGRESS' | 'FINISHED'
  studentName: string
  questions: PublicQuestion[]
  selections: { questionId: string; selectedAnswer: string }[]
  currentQuestionId: string | null
  correctCount: number
  answeredCount: number
  livesLeft: number | null
  timeLimitMs: number | null
  questionStartedAt: string | null
  flame: FlameColor | null
  shake: boolean
  percentage: number | null
  durationMs: number
  endReason: 'COMPLETE' | 'WRONG' | 'TIMEOUT' | 'HUNDRED' | null
  reachedHundred: boolean
  timeToHundredMs: number | null
  results: GradedAnswer[] | null
  startedAt: string
  queue: string[]
  extraLifeGranted: boolean
  pendingTowerScene?: TowerScene
  recentAnswerTimes?: number[]
  quick?: boolean
}

interface LeaderRow {
  rank: number
  studentName: string
  correctCount: number
  reachedHundred: boolean
  timeToHundredMs: number | null
}

interface SessionInfo {
  title: string
  dueAt: string
  questionCount: number
  acceptingResponses: boolean
  showLeaderboard: boolean
  leaderboard: LeaderRow[]
  finishedHomework: boolean
  bestPercentage: number | null
  theme: string
  resume: { attemptId: string; mode: Mode; studentName: string } | null
}

function clientKey(): string {
  const existing = window.localStorage.getItem(CLIENT_KEY)
  if (existing) return existing
  const created = crypto.randomUUID()
  window.localStorage.setItem(CLIENT_KEY, created)
  return created
}

async function readJson<T>(response: Response): Promise<T> {
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(typeof payload?.error === 'string' ? payload.error : 'Something went wrong.')
  }
  return (payload.data ?? payload) as T
}

function formatClock(ms: number | null): string {
  if (ms === null) return '—'
  const seconds = Math.max(0, Math.round(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

export default function HomeworkPlay({ token }: { token: string }) {
  const [session, setSession] = useState<SessionInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [phase, setPhase] = useState<'loading' | 'name' | 'play' | 'tower' | 'homework-results' | 'challenge-results'>('loading')
  const [play, setPlay] = useState<PlayState | null>(null)
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [verdict, setVerdict] = useState<AnswerVerdict | null>(null)
  const [clockMs, setClockMs] = useState<number | null>(null)
  const playRef = useRef<PlayState | null>(null)
  const indexRef = useRef(0)
  const timeoutRef = useRef<() => void>(() => undefined)
  const answerInFlight = useRef(false)
  const completingCutscene = useRef(false)
  playRef.current = play
  indexRef.current = index

  const loadSession = useCallback(async () => {
    const key = clientKey()
    const info = await readJson<SessionInfo>(
      await fetch(`/api/homework-session/${token}?clientKey=${key}`, { cache: 'no-store' })
    )
    setSession(info)
    return info
  }, [token])

  useEffect(() => {
    void (async () => {
      try {
        const info = await loadSession()
        const local = readHomeworkTry<PlayState>(token, clientKey())
        if (local && !local.paused && info.acceptingResponses) {
          setName(local.play.studentName)
          setPlay(local.play)
          const open = local.play.questions.findIndex(
            (question) => !local.play.selections.some((selection) => selection.questionId === question.id)
          )
          setIndex(open < 0 ? 0 : open)
          setPhase('play')
          return
        }
        const localChallenge = readChallengeTry<PlayState>(token, clientKey())
        if (localChallenge && info.acceptingResponses) {
          setName(localChallenge.play.studentName)
          if (localChallenge.play.pendingTowerScene) {
            setPlay(localChallenge.play)
            setPhase('tower')
            return
          }
          if (localChallenge.play.status === 'FINISHED') {
            setPlay(localChallenge.play)
            setPhase('challenge-results')
            setBusy(true)
            void submitChallengeTry<PlayState>(token, clientKey())
              .then(async (saved) => {
                if (!saved) return
                setPlay(saved)
                await loadSession()
              })
              .catch((reason: unknown) => {
                setError(reason instanceof Error ? reason.message : 'That challenge could not be saved.')
              })
              .finally(() => setBusy(false))
            return
          }
          const resumed = { ...localChallenge.play, questionStartedAt: new Date().toISOString() }
          rememberChallengeTry(token, resumed, localChallenge.events, clientKey())
          setPlay(resumed)
          setPhase('play')
          return
        }
        if (local?.paused) {
          setName(local.play.studentName)
          setPhase('name')
          return
        }
        if (!info.resume || !info.acceptingResponses || info.resume.mode === 'CHALLENGE') {
          setPhase('name')
          return
        }
        const state = await readJson<PlayState>(
          await fetch(
            `/api/homework-session/${token}/attempts/${info.resume.attemptId}?clientKey=${clientKey()}`,
            { cache: 'no-store' }
          )
        )
        setName(state.studentName)
        if (state.mode === 'HOMEWORK') rememberHomeworkTry(token, state, clientKey(), false)
        setPlay(state)
        const open = state.questions.findIndex(
          (question) => !state.selections.some((selection) => selection.questionId === question.id)
        )
        setIndex(open < 0 ? 0 : open)
        setPhase('play')
      } catch (reason: unknown) {
        setError(reason instanceof Error ? reason.message : 'This homework is not available.')
        setPhase('name')
      }
    })()
  }, [loadSession, token])

  useEffect(() => {
    if (session?.finishedHomework) preloadTowerEntrance()
  }, [session?.finishedHomework])

  useEffect(() => {
    if (phase !== 'play' || !play) return
    const upcoming = play.mode === 'HOMEWORK'
      ? play.questions[index + 1]
      : play.questions.find((question) => question.id === play.queue[1])
    if (!upcoming?.imageUrl) return
    const image = new Image()
    image.src = upcoming.imageUrl
  }, [index, phase, play])

  useEffect(() => {
    if (phase !== 'play' || busy || play?.mode !== 'CHALLENGE' || !play.questionStartedAt || !play.timeLimitMs) return
    const startedAt = Date.parse(play.questionStartedAt)
    const startedIso = play.questionStartedAt
    const questionId = play.currentQuestionId
    const limit = play.timeLimitMs
    const tick = () => {
      const left = limit - (Date.now() - startedAt)
      setClockMs(left)
      const sameQuestion = playRef.current?.currentQuestionId === questionId && playRef.current.questionStartedAt === startedIso
      if (left <= 0 && sameQuestion) {
        timeoutRef.current()
      }
    }
    const timer = window.setInterval(tick, 100)
    tick()
    return () => window.clearInterval(timer)
  }, [busy, phase, play?.mode, play?.questionStartedAt, play?.timeLimitMs, play?.currentQuestionId])

  useEffect(() => {
    if (phase !== 'play') return
    const flush = () => {
      if (playRef.current?.mode !== 'HOMEWORK') return
      void flushHomeworkTry(token, clientKey(), false).catch(() => undefined)
    }
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [phase, token])

  function leavePractice() {
    const current = playRef.current
    if (current?.mode !== 'HOMEWORK' || busy || answerInFlight.current) return
    const key = clientKey()
    const local = readHomeworkTry<PlayState>(token, key)
    if (local) rememberHomeworkTry(token, local.play, key, local.dirty, true)
    setVerdict(null)
    setPhase('name')
  }

  async function start(mode: StartMode) {
    setBusy(true)
    setError(null)
    if (mode !== 'HOMEWORK') preloadTowerArt()
    try {
      const key = clientKey()
      const local = mode === 'HOMEWORK' ? readHomeworkTry<PlayState>(token, key) : null
      const practice = local && displayNameKey(local.play.studentName) === displayNameKey(name) ? local : null
      const state = practice?.play ?? await readJson<PlayState>(
        await fetch(`/api/homework-session/${token}/attempts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentName: name.trim(), clientKey: key, mode }),
        })
      )
      if (state.mode === 'HOMEWORK' && state.status === 'IN_PROGRESS') {
        rememberHomeworkTry(token, state, key, practice?.dirty ?? false)
      }
      if (state.mode === 'CHALLENGE' && state.status === 'IN_PROGRESS') {
        const entrance: PlayState = { ...state, questionStartedAt: null, pendingTowerScene: { kind: 'intro', floor: 1 } }
        if (!entrance.quick) rememberChallengeTry(token, entrance, [], key)
        setPlay(entrance)
        setClockMs(null)
        setPhase('tower')
        return
      }
      setPlay(state)
      if (state.status === 'FINISHED' && state.mode === 'HOMEWORK') {
        setPhase('homework-results')
        return
      }
      if (state.status === 'FINISHED') {
        setPhase('challenge-results')
        return
      }
      const open = state.questions.findIndex(
        (question) => !state.selections.some((selection) => selection.questionId === question.id)
      )
      setIndex(open < 0 ? 0 : open)
      setPhase('play')
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'Could not start.')
    } finally {
      setBusy(false)
    }
  }

  function recordChallenge(current: PlayState, question: PublicQuestion, selectedAnswer: string, timedOut: boolean) {
    const questionsPerFloor = current.quick ? QUICK_QUESTIONS_PER_FLOOR : QUESTIONS_PER_FLOOR
    const currentFloor = floorForCorrect(current.correctCount, questionsPerFloor)
    const limit = current.timeLimitMs ?? frameForCorrect((currentFloor - 1) * QUESTIONS_PER_FLOOR).timeLimitMs
    const grade = gradeChallengeTap({
      correctCount: current.correctCount,
      livesLeft: current.livesLeft ?? 1,
      extraLifeGranted: current.extraLifeGranted,
      runStartedAtMs: Date.parse(current.startedAt),
      questionStartedAtMs: Date.parse(current.questionStartedAt ?? current.startedAt),
      timeLimitMs: limit,
      nowMs: Date.now(),
      timedOut,
      selectedAnswer,
      correctAnswer: question.correctAnswer,
      extraLifeAt: EXTRA_LIFE_AT / QUESTIONS_PER_FLOOR * questionsPerFloor,
    })
    const pendingTowerScene: TowerScene | undefined = grade.correct ? sceneAfterCorrect(grade.correctCount, questionsPerFloor)
      : grade.endReason ? { kind: 'caught', floor: currentFloor } : undefined
    const endReason = current.quick && pendingTowerScene?.kind === 'finale' ? 'COMPLETE' : grade.endReason
    let queue = current.queue.slice(1)
    if (!endReason && queue.length === 0) {
      queue = reshuffleAvoiding(
        current.questions.map((item) => item.id),
        question.id
      )
    }
    const nextFloor = floorForCorrect(grade.correctCount, questionsPerFloor)
    const frame = frameForCorrect((nextFloor - 1) * QUESTIONS_PER_FLOOR)
    const { recentTimes, celebrations } = towerAnswerCelebrations(
      grade.correct, grade.correctCount, current.recentAnswerTimes ?? [], grade.timeUsedMs,
    )
    const next: PlayState = {
      ...current,
      selections: [...current.selections, { questionId: question.id, selectedAnswer: grade.timedOut ? '' : selectedAnswer }],
      currentQuestionId: endReason ? current.currentQuestionId : (queue[0] ?? null),
      correctCount: grade.correctCount,
      answeredCount: current.answeredCount + 1,
      livesLeft: grade.livesLeft,
      extraLifeGranted: grade.extraLifeGranted,
      queue,
      timeLimitMs: endReason ? current.timeLimitMs : frame.timeLimitMs,
      flame: frame.flame,
      shake: frame.shake,
      durationMs: grade.durationMs,
      status: endReason ? 'FINISHED' : 'IN_PROGRESS',
      endReason,
      reachedHundred: grade.reachedHundred,
      timeToHundredMs: grade.timeToHundredMs,
      questionStartedAt: null,
      pendingTowerScene,
      recentAnswerTimes: recentTimes,
    }
    if (!current.quick) {
      const key = clientKey()
      const events = [
        ...(readChallengeTry<PlayState>(token, key)?.events ?? []),
        {
          questionId: question.id,
          selectedAnswer: grade.timedOut ? '' : selectedAnswer,
          timedOut: grade.timedOut,
          timeUsedMs: grade.timeUsedMs,
        },
      ]
      rememberChallengeTry(token, next, events, key)
    }
    return { next, celebrations }
  }

  async function revealChallenge(nextPlay: PlayState) {
    setVerdict(null)
    if (nextPlay.pendingTowerScene) {
      setPlay(nextPlay)
      setClockMs(null)
      setPhase('tower')
      return
    }
    if (nextPlay.status === 'FINISHED') {
      setPlay(nextPlay)
      setPhase('challenge-results')
      if (nextPlay.quick) return
      const saved = await submitChallengeTry<PlayState>(token, clientKey())
      if (saved) {
        setPlay(saved)
        await loadSession()
      }
      return
    }
    const revealed = { ...nextPlay, questionStartedAt: new Date().toISOString() }
    if (!revealed.quick) {
      const key = clientKey()
      const events = readChallengeTry<PlayState>(token, key)?.events ?? []
      rememberChallengeTry(token, revealed, events, key)
    }
    setClockMs(revealed.timeLimitMs)
    playRef.current = revealed
    setPlay(revealed)
    setPhase('play')
  }

  async function finishTowerScene() {
    const current = playRef.current
    if (!current?.pendingTowerScene || completingCutscene.current) return
    completingCutscene.current = true
    setBusy(true)
    try {
      const next = { ...current, pendingTowerScene: undefined }
      if (next.status === 'FINISHED' && !next.quick) {
        const events = readChallengeTry<PlayState>(token, clientKey())?.events ?? []
        rememberChallengeTry(token, next, events, clientKey())
      }
      await revealChallenge(next)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'The tower progress could not be saved.')
      setPlay({ ...current, pendingTowerScene: undefined })
      setPhase(current.status === 'FINISHED' ? 'challenge-results' : 'name')
    } finally {
      completingCutscene.current = false
      setBusy(false)
    }
  }

  async function choose(answer: string) {
    const current = playRef.current
    if (!current || busy || answerInFlight.current || current.pendingTowerScene) return
    const questionIndex = indexRef.current
    const question = current.mode === 'HOMEWORK' ? current.questions[questionIndex] : current.questions.find((item) => item.id === current.currentQuestionId)
    if (!question) return
    answerInFlight.current = true
    setBusy(true)
    let nextPlay = current
    let celebrations: TowerCelebration[] = []
    try {
      if (current.mode === 'HOMEWORK') {
        nextPlay = {
          ...current,
          selections: [
            ...current.selections.filter((selection) => selection.questionId !== question.id),
            { questionId: question.id, selectedAnswer: answer },
          ],
        }
        rememberHomeworkTry(token, nextPlay, clientKey(), true)
        playRef.current = nextPlay
      } else {
        const recorded = recordChallenge(current, question, answer, false)
        nextPlay = recorded.next
        celebrations = recorded.celebrations
        playRef.current = nextPlay
      }
      const challenge = current.mode === 'CHALLENGE'
      const correct = challenge ? nextPlay.correctCount > current.correctCount : answer === question.correctAnswer
      const late = challenge && nextPlay.selections.at(-1)?.selectedAnswer === ''
      const selected = late ? '' : answer
      const note = late ? 'Time’s up' : correct ? 'Correct!' : `Not quite. ${question.correctAnswer}`
      const blip = new Audio(correct ? '/audio/default/correct-sound.mp3' : '/audio/default/incorrect-sound.mp3')
      blip.volume = 0.5
      void blip.play().catch(() => undefined)
      if (celebrations.length) {
        for (const { kind, label } of celebrations) {
          setVerdict({ selected, note: null, reaction: kind, celebrationLabel: label })
          await wait(CELEBRATION_MS)
        }
      } else {
        const caught = nextPlay.pendingTowerScene?.kind === 'caught'
        setVerdict({ selected, note, reaction: challenge && !correct && !caught ? 'scared' : undefined })
        await wait(correct || caught ? 420 : 700)
      }
      setVerdict(null)
      if (current.mode === 'HOMEWORK') {
        const nextIndex = questionIndex + 1
        if (nextIndex >= current.questions.length) {
          const finished = await flushHomeworkTry<PlayState>(token, clientKey(), true)
          if (!finished) throw new Error('That homework could not be saved.')
          setPlay(finished)
          setPhase('homework-results')
          await loadSession()
        } else {
          setPlay(nextPlay)
          setIndex(nextIndex)
        }
      } else {
        await revealChallenge(nextPlay)
      }
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'That answer was not saved.')
      setVerdict(null)
      if (nextPlay.status === 'FINISHED') {
        setPlay(nextPlay)
        setPhase('challenge-results')
      }
    } finally {
      answerInFlight.current = false
      setBusy(false)
    }
  }
  async function timeout() {
    const current = playRef.current
    if (!current || current.mode !== 'CHALLENGE' || !current.currentQuestionId || busy || answerInFlight.current || current.pendingTowerScene) return
    const question = current.questions.find((item) => item.id === current.currentQuestionId)
    if (!question) return
    answerInFlight.current = true
    setBusy(true)
    try {
      const { next: nextPlay } = recordChallenge(current, question, '', true)
      setVerdict({ selected: '', note: 'Time’s up', reaction: nextPlay.pendingTowerScene?.kind === 'caught' ? undefined : 'scared' })
      playRef.current = nextPlay
      await wait(420)
      await revealChallenge(nextPlay)
    } catch (reason: unknown) {
      setError(reason instanceof Error ? reason.message : 'The clock could not be saved.')
      setVerdict(null)
    } finally {
      answerInFlight.current = false
      setBusy(false)
    }
  }
  timeoutRef.current = () => {
    void timeout()
  }

  const scene = sceneThemeId(session?.theme)
  const background = sceneBackgroundUrl(scene)
  const questionsPerFloor = play?.quick ? QUICK_QUESTIONS_PER_FLOOR : QUESTIONS_PER_FLOOR
  const towerFloor = phase === 'play' && play?.mode === 'CHALLENGE' ? floorForCorrect(play.correctCount, questionsPerFloor) : null
  const towerLevel = towerFloor === null ? null : TOWER_FLOORS[towerFloor - 1]
  const towerSky = sceneBackgroundUrl('default')
  const palette = screenPalette(towerLevel ? 'default' : scene)
  const pageBackground = sceneShell(towerLevel ? towerSky : background)
  const question = play
    ? play.mode === 'HOMEWORK'
      ? play.questions[index]
      : play.questions.find((item) => item.id === play.currentQuestionId)
    : undefined
  const correctFeedback = verdict?.selected && verdict.selected === question?.correctAnswer
  const correctOnFloor = play?.mode === 'CHALLENGE'
    ? play.correctCount % questionsPerFloor + (correctFeedback ? 1 : 0)
    : 0
  const leaderboard = session?.showLeaderboard
    ? session.leaderboard.map((row) => ({
        name: row.studentName,
        detail: row.reachedHundred ? `${row.correctCount} - ${formatClock(row.timeToHundredMs)}` : `${row.correctCount}`,
      }))
    : null

  return (
    <div className="min-h-screen" style={pageBackground}>
      {error ? <p className="mx-auto mt-3 max-w-md rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {phase === 'loading' || !session ? <p className="px-5 pt-16 text-center font-semibold" style={{ color: palette.ink }}>Loading…</p> : null}
      {phase === 'name' && session ? (
        <StartScreen
          palette={palette}
          title={session.title}
          dueLabel={formatDue(session.dueAt)}
          questionCount={session.questionCount}
          name={name}
          closed={!session.acceptingResponses}
          busy={busy}
          canChallenge={session.finishedHomework}
          onName={setName}
          onStartQuiz={() => void start('HOMEWORK')}
          onStartChallenge={() => void start('CHALLENGE')}
          onStartQuickChallenge={() => void start('QUICK_CHALLENGE')}
        />
      ) : null}
      {phase === 'tower' && play?.pendingTowerScene ? (
        <TowerCutscene
          key={`${play.attemptId}:${play.pendingTowerScene.kind}:${play.pendingTowerScene.floor}`}
          scene={play.pendingTowerScene}
          sky={play.pendingTowerScene.kind === 'intro' ? background : towerSky}
          onComplete={() => void finishTowerScene()}
        />
      ) : null}
      {phase === 'play' && session && play && question ? (
        <QuizScreen
          palette={palette}
          title={session.title}
          dueLabel={formatDue(session.dueAt)}
          progressLabel={play.mode === 'HOMEWORK' ? `${index + 1}/${play.questions.length}` : `${correctOnFloor}/${questionsPerFloor} correct`}
          filled={play.mode === 'HOMEWORK' ? index + 1 : correctOnFloor}
          total={play.mode === 'HOMEWORK' ? play.questions.length : questionsPerFloor}
          imageUrl={question.imageUrl}
          question={question.question}
          answers={question.answers}
          selected={verdict?.selected || null}
          correctAnswer={verdict ? question.correctAnswer : null}
          note={verdict?.note ?? null}
          lives={play.mode === 'CHALLENGE' ? play.livesLeft : null}
          timerRatio={play.mode === 'CHALLENGE' && play.timeLimitMs ? Math.max(0, (clockMs ?? play.timeLimitMs) / play.timeLimitMs) : null}
          shake={Boolean(towerLevel?.hazards.includes('shake') && play.timeLimitMs && shouldShake(play.timeLimitMs / 1000) && !busy)}
          busy={busy}
          tower={towerLevel && towerFloor !== null ? {
            number: towerFloor,
            color: towerLevel.color,
            name: towerLevel.name,
            effects: (
              <TowerQuizEffects
                key={towerFloor}
                floor={towerFloor}
                reaction={verdict?.reaction ?? null}
                label={verdict?.celebrationLabel}
              />
            ),
          } : undefined}
          onBack={play.mode === 'HOMEWORK' ? leavePractice : undefined}
          onChoose={(answer) => void choose(answer)}
        />
      ) : null}
      {(phase === 'homework-results' || phase === 'challenge-results') && session && play ? (
        <EndScreen
          palette={palette}
          title={session.title}
          dueLabel={formatDue(session.dueAt)}
          score={phase === 'homework-results' ? quizPercent(play.percentage) : String(play.correctCount)}
          scoreGoal={play.quick ? TOWER_FLOORS.length * questionsPerFloor : undefined}
          mode={phase === 'homework-results' ? 'homework' : 'challenge'}
          misses={phase === 'homework-results' ? (play.results ?? []).filter((answer) => !answer.correct) : []}
          canRetry={session.acceptingResponses}
          busy={busy}
          onAgain={() => void start('HOMEWORK')}
          onChallenge={() => void start(play.quick ? 'QUICK_CHALLENGE' : 'CHALLENGE')}
          onQuickChallenge={phase === 'homework-results' ? () => void start('QUICK_CHALLENGE') : undefined}
          onBack={play.quick ? () => setPhase('name') : undefined}
          leaderboard={play.quick ? null : leaderboard}
        />
      ) : null}
    </div>
  )
}

function quizPercent(value: number | null): string {
  const amount = Math.round((value ?? 0) * 10) / 10
  return `${Number.isInteger(amount) ? amount : amount.toFixed(1)}%`
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms)
  })
}
