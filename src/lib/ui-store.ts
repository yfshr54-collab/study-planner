import { useSyncExternalStore } from 'react'
import type { StudySession } from '../db/db'

export interface StartRequest {
  subjectId?: string
  lessonId?: string | null
  plannedId?: string | null
  reviewId?: string | null
}

interface UIState {
  start: StartRequest | null
  ended: StudySession | null
}

let state: UIState = { start: null, ended: null }
const ls = new Set<() => void>()
const set = (p: Partial<UIState>) => {
  state = { ...state, ...p }
  ls.forEach((l) => l())
}

export const openStart = (r: StartRequest = {}) => set({ start: r })
export const closeStart = () => set({ start: null })
export const showEnded = (s: StudySession | null) => set({ ended: s })
export const useUI = () =>
  useSyncExternalStore(
    (l) => {
      ls.add(l)
      return () => ls.delete(l)
    },
    () => state,
  )
