import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'

export interface Settings {
  weeklyGoalHours: number
  minMinutesForStreak: number
  restWeekdays: number[]
  weekStart: number // 6 = Saturday
  intervals: { understand: number[]; memorize: number[]; practice: number[] }
  focusMinutes: number
  shortBreak: number
  longBreak: number
  numerals: 'arab' | 'latn'
  theme: 'light' | 'dark' | 'auto'
  showHijri: boolean
  hijriOffset: number
  reviewDailyLimit: number
  notify: { enabled: boolean; start: boolean; late: boolean; review: boolean; goal: boolean }
  lastBackupAt: number | null
  compressImages: boolean
  sound: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  weeklyGoalHours: 10,
  minMinutesForStreak: 15,
  restWeekdays: [],
  weekStart: 6,
  intervals: { understand: [1, 7, 30], memorize: [1, 3, 7, 14, 30], practice: [2, 7, 21] },
  focusMinutes: 25,
  shortBreak: 5,
  longBreak: 15,
  numerals: 'arab',
  theme: 'auto',
  showHijri: true,
  hijriOffset: 0,
  reviewDailyLimit: 0,
  notify: { enabled: false, start: true, late: true, review: true, goal: true },
  lastBackupAt: null,
  compressImages: true,
  sound: true,
}

let cache: Settings = DEFAULT_SETTINGS

function merge(v: Partial<Settings> | undefined): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...(v || {}),
    intervals: { ...DEFAULT_SETTINGS.intervals, ...(v?.intervals || {}) },
    notify: { ...DEFAULT_SETTINGS.notify, ...(v?.notify || {}) },
  }
}

export async function loadSettings(): Promise<Settings> {
  const row = await db.kv.get('settings')
  cache = merge(row?.value as Partial<Settings>)
  return cache
}

export function getSettings(): Settings {
  return cache
}

export async function saveSettings(patch: Partial<Settings>) {
  cache = merge({ ...cache, ...patch })
  await db.kv.put({ key: 'settings', value: cache })
}

export function useSettings(): Settings {
  const row = useLiveQuery(() => db.kv.get('settings'), [])
  if (row) cache = merge(row.value as Partial<Settings>)
  return cache
}
