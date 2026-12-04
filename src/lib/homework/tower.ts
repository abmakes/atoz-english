import { CHALLENGE_GOAL } from './rules'

export const QUESTIONS_PER_FLOOR = 10

export type TowerHazard = 'none' | 'tomato' | 'crack' | 'smoke' | 'fire' | 'water' | 'bamboo' | 'shake'
export type TowerActor = 'pig' | 'crocodile' | 'both'

type TowerFloor = {
  name: string
  color: string
  landing: number
  hazards: readonly TowerHazard[]
  actor?: TowerActor
}

// Landing heights use the 1024 × 1536 tower artwork's coordinate system.
export const TOWER_FLOORS: readonly TowerFloor[] = [
  { name: 'Front door', color: '#ffd269', landing: 1447, hazards: ['none'] },
  { name: 'Tomato splats', color: '#84c8f4', landing: 1267, hazards: ['tomato'], actor: 'pig' },
  { name: 'Cracked screen', color: '#a9d773', landing: 1147, hazards: ['crack'], actor: 'crocodile' },
  { name: 'Smoke clouds', color: '#f5a0b3', landing: 1027, hazards: ['smoke'], actor: 'pig' },
  { name: 'Flickering flames', color: '#baabed', landing: 914, hazards: ['fire'], actor: 'crocodile' },
  { name: 'Hose spray', color: '#ffc28a', landing: 792, hazards: ['water'], actor: 'pig' },
  { name: 'Bamboo knocks', color: '#8edac2', landing: 677, hazards: ['bamboo'], actor: 'crocodile' },
  { name: 'Shaking tower', color: '#ffa48e', landing: 547, hazards: ['shake'], actor: 'both' },
  { name: 'Rock barrage', color: '#99bffc', landing: 431, hazards: ['crack', 'shake'], actor: 'both' },
  { name: 'Race to the gong', color: '#f3bc5e', landing: 299, hazards: ['fire', 'smoke', 'shake'], actor: 'both' },
]

export type TowerCelebration = { kind: 'fist' | 'aura'; label: string }

export function towerAnswerCelebrations(correct: boolean, correctCount: number, recentTimes: readonly number[], timeUsedMs: number) {
  const celebrations: TowerCelebration[] = []
  if (!correct) return { recentTimes: [], celebrations }

  if (correctCount % 5 === 0) celebrations.push({ kind: 'fist', label: correctCount + ' done' })
  const times = [...recentTimes.slice(-2), timeUsedMs]
  if (times.length === 3 && times.reduce((sum, time) => sum + time, 0) < 5000) {
    celebrations.push({ kind: 'aura', label: 'Super fast!' })
    return { recentTimes: [], celebrations }
  }
  return { recentTimes: times.slice(-2), celebrations }
}

export type TowerScene = { kind: 'intro' | 'climb' | 'finale'; floor: number }

export function floorForCorrect(correct: number): number {
  return Math.min(TOWER_FLOORS.length, Math.max(1, Math.floor(correct / QUESTIONS_PER_FLOOR) + 1))
}

export function sceneAfterCorrect(correct: number): TowerScene | undefined {
  if (correct >= CHALLENGE_GOAL) return { kind: 'finale', floor: TOWER_FLOORS.length }
  if (correct > 0 && correct % QUESTIONS_PER_FLOOR === 0) {
    return { kind: 'climb', floor: floorForCorrect(correct) }
  }
  return undefined
}
