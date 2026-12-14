import { db } from '../db/db'
import { dayKey, minutesOfDay, nowMinutes, today, weekStartKey } from './dates'
import { getSettings } from './settings'
import { dueReviews } from './reviews'

let audioCtx: AudioContext | null = null

export function beep(times = 1) {
  try {
    audioCtx = audioCtx || new AudioContext()
    const ctx = audioCtx
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'sine'
      o.frequency.value = 660
      const t0 = ctx.currentTime + i * 0.45
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.03)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.35)
      o.connect(g).connect(ctx.destination)
      o.start(t0)
      o.stop(t0 + 0.4)
    }
  } catch {
    /* ignore */
  }
}

export function notificationsSupported() {
  return 'Notification' in window
}

export async function requestNotifications(): Promise<boolean> {
  if (!notificationsSupported()) return false
  const r = await Notification.requestPermission()
  return r === 'granted'
}

export async function notify(title: string, body: string, tag?: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  if (!getSettings().notify.enabled) return
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    const opts = { body, tag, icon: './icon-192.png', badge: './icon-192.png', lang: 'ar', dir: 'rtl' } as NotificationOptions
    if (reg) await reg.showNotification(title, opts)
    else new Notification(title, opts)
  } catch {
    /* ignore */
  }
}

function once(key: string): boolean {
  const k = 'notified:' + key
  if (localStorage.getItem(k)) return false
  localStorage.setItem(k, '1')
  return true
}

/** Runs periodically while the app is open or in the background. */
export async function checkReminders() {
  const st = getSettings()
  if (!st.notify.enabled) return
  const t = today()
  const subjects = new Map((await db.subjects.toArray()).map((s) => [s.id, s]))
  const planned = await db.planned.where('date').equals(t).toArray()
  const now = nowMinutes()
  for (const p of planned) {
    if (p.status !== 'planned') continue
    const name = subjects.get(p.subjectId)?.name || 'المذاكرة'
    const start = minutesOfDay(p.start)
    if (st.notify.start && now >= start && now < start + 15 && once(`start:${p.id}`)) {
      notify(`حان موعد ${name} 📚`, `جلسة ${p.duration} دقيقة. ابدأ الآن من خطة اليوم.`, `start:${p.id}`)
    }
    if (st.notify.late && now >= start + 30 && once(`late:${p.id}`)) {
      notify(`جلسة متأخرة: ${name}`, 'يمكنك البدء الآن أو تأجيلها لوقت آخر.', `late:${p.id}`)
    }
  }
  if (st.notify.review && once(`review:${t}`)) {
    const due = await dueReviews()
    if (due.length) notify('مراجعة اليوم 🔁', `لديك ${due.length} درس يحتاج إلى مراجعة اليوم.`, 'review')
    else localStorage.removeItem(`notified:review:${t}`)
  }
  if (st.notify.goal && st.weeklyGoalHours > 0) {
    const ws = weekStartKey(t)
    const sessions = await db.sessions.where('date').between(ws, dayKey(new Date(Date.now() + 86400000)), true, true).toArray()
    const mins = sessions.reduce((a, s) => a + s.focusSeconds, 0) / 60
    if (mins >= st.weeklyGoalHours * 60 && once(`goal:${ws}`)) {
      notify('حققت هدفك الأسبوعي 🎉', `أتممت ${st.weeklyGoalHours} ساعات هذا الأسبوع. عمل رائع.`, 'goal')
    }
  }
}
