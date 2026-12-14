import { useEffect, useState, useSyncExternalStore } from 'react'
import { db, uid, type StudySession } from '../db/db'
import { dayKey } from './dates'
import { markPlannedIfComplete } from './plan'
import { getSettings } from './settings'
import { beep, notify } from './notify'

export type Phase = 'focus' | 'roundDone' | 'break' | 'breakDone'

export interface TimerState {
  id: string
  subjectId: string
  lessonId: string | null
  plannedId: string | null
  mode: 'free' | 'focus'
  startedAt: number
  focusAccMs: number
  runStart: number | null // running focus segment start
  pausedAt: number | null
  pauseMs: number
  roundMinutes: number
  roundStartAccMs: number
  rounds: number
  phase: Phase
  breakStart: number | null
  breakMinutes: number
  breakMs: number
}

const KEY = 'activeTimer'
let state: TimerState | null = read()
const listeners = new Set<() => void>()

function read(): TimerState | null {
  try {
    const v = localStorage.getItem(KEY)
    return v ? (JSON.parse(v) as TimerState) : null
  } catch {
    return null
  }
}

function write(s: TimerState | null) {
  state = s
  if (s) localStorage.setItem(KEY, JSON.stringify(s))
  else localStorage.removeItem(KEY)
  listeners.forEach((l) => l())
}

export function getTimer() {
  return state
}

export function focusMs(s: TimerState, now = Date.now()): number {
  const raw = s.focusAccMs + (s.runStart ? now - s.runStart : 0)
  if (s.mode === 'focus') return Math.min(raw, s.roundStartAccMs + s.roundMinutes * 60000)
  return raw
}

export function roundRemainingMs(s: TimerState, now = Date.now()) {
  return s.roundStartAccMs + s.roundMinutes * 60000 - focusMs(s, now)
}

export function breakRemainingMs(s: TimerState, now = Date.now()) {
  if (!s.breakStart) return 0
  return s.breakStart + s.breakMinutes * 60000 - now
}

export function startTimer(opts: { subjectId: string; lessonId?: string | null; plannedId?: string | null; mode: 'free' | 'focus'; roundMinutes?: number }) {
  const now = Date.now()
  write({
    id: uid(), subjectId: opts.subjectId, lessonId: opts.lessonId ?? null, plannedId: opts.plannedId ?? null,
    mode: opts.mode, startedAt: now, focusAccMs: 0, runStart: now, pausedAt: null, pauseMs: 0,
    roundMinutes: opts.roundMinutes || getSettings().focusMinutes, roundStartAccMs: 0, rounds: 0,
    phase: 'focus', breakStart: null, breakMinutes: 0, breakMs: 0,
  })
}

export function updateTimer(patch: Partial<TimerState>) {
  if (state) write({ ...state, ...patch })
}

export function pauseTimer() {
  if (!state || !state.runStart) return
  const now = Date.now()
  write({ ...state, focusAccMs: focusMs(state, now), runStart: null, pausedAt: now })
}

export function resumeTimer() {
  if (!state || state.runStart || state.phase !== 'focus') return
  const now = Date.now()
  write({ ...state, runStart: now, pauseMs: state.pauseMs + (state.pausedAt ? now - state.pausedAt : 0), pausedAt: null })
}

export function switchMode(mode: 'free' | 'focus', roundMinutes?: number) {
  if (!state) return
  const now = Date.now()
  const acc = focusMs(state, now)
  write({ ...state, mode, focusAccMs: acc, runStart: state.runStart ? now : null, roundStartAccMs: acc, roundMinutes: roundMinutes || state.roundMinutes, phase: 'focus' })
}

export function startBreak() {
  if (!state) return
  const st = getSettings()
  const long = state.rounds > 0 && state.rounds % 4 === 0
  write({ ...state, phase: 'break', breakStart: Date.now(), breakMinutes: long ? st.longBreak : st.shortBreak, runStart: null })
}

export function nextRound() {
  if (!state) return
  const now = Date.now()
  const breakMs = state.breakStart ? now - state.breakStart : 0
  write({ ...state, phase: 'focus', runStart: now, pausedAt: null, roundStartAccMs: state.focusAccMs, breakStart: null, breakMs: state.breakMs + breakMs })
}

/** Called every second: moves focus rounds/breaks forward even after the app was closed. */
export function tick() {
  if (!state) return
  const now = Date.now()
  if (state.mode === 'focus' && state.phase === 'focus' && state.runStart && roundRemainingMs(state, now) <= 0) {
    const acc = state.roundStartAccMs + state.roundMinutes * 60000
    write({ ...state, focusAccMs: acc, runStart: null, pausedAt: null, rounds: state.rounds + 1, phase: 'roundDone' })
    if (getSettings().sound) beep(3)
    notify('انتهت جولة التركيز 🎯', 'أحسنت! خذ استراحة قصيرة ثم تابع.', 'round')
  } else if (state.phase === 'break' && breakRemainingMs(state, now) <= 0) {
    write({ ...state, phase: 'breakDone', breakMs: state.breakMs + state.breakMinutes * 60000, breakStart: null })
    if (getSettings().sound) beep(2)
    notify('انتهت الاستراحة', 'جاهز للجولة التالية؟', 'break')
  }
}

export function discardTimer() {
  write(null)
}

/** Finish: stores the session and returns it so the end dialog can add notes. */
export async function finishTimer(): Promise<StudySession | null> {
  if (!state) return null
  const now = Date.now()
  const f = focusMs(state, now)
  const pause = state.pauseMs + (state.pausedAt ? now - state.pausedAt : 0)
  const s: StudySession = {
    id: state.id, date: dayKey(new Date(state.startedAt)), subjectId: state.subjectId, lessonId: state.lessonId,
    plannedId: state.plannedId, startedAt: state.startedAt, endedAt: now, focusSeconds: Math.round(f / 1000),
    pauseSeconds: Math.round((pause + state.breakMs) / 1000), mode: state.mode, rounds: state.rounds, notes: '',
  }
  write(null)
  if (s.focusSeconds < 30) return s
  await db.sessions.put(s)
  if (s.plannedId) await markPlannedIfComplete(s.plannedId)
  return s
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useTimer() {
  return useSyncExternalStore(subscribe, () => state)
}

/** Re-render every second while mounted. */
export function useNow(active = true, ms = 1000) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const i = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(i)
  }, [active, ms])
  return now
}

window.addEventListener('storage', (e) => {
  if (e.key === KEY) {
    state = read()
    listeners.forEach((l) => l())
  }
})
