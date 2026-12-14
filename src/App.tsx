import { lazy, Suspense, useEffect } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import Dashboard from './pages/Dashboard'
import Subjects from './pages/Subjects'
import SubjectDetail from './pages/SubjectDetail'
import LessonDetail from './pages/LessonDetail'
import Schedule from './pages/Schedule'
import Library from './pages/Library'
import TimerPage from './pages/TimerPage'
import Reviews from './pages/Reviews'
import Streak from './pages/Streak'
import Stats from './pages/Stats'
import Goals from './pages/Goals'
import Search from './pages/Search'
import Settings from './pages/Settings'
import Trash from './pages/Trash'
import More from './pages/More'
import Exams from './pages/Exams'
import { useSettings } from './lib/settings'
import { tick } from './lib/timer'
import { checkReminders } from './lib/notify'

const FileViewer = lazy(() => import('./pages/FileViewer'))
const ExamImport = lazy(() => import('./pages/ExamImport'))

function useTheme() {
  const { theme } = useSettings()
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'auto' && mq.matches)
      document.documentElement.classList.toggle('dark', dark)
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#151918' : '#2f6f62')
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
}

export default function App() {
  useTheme()
  useEffect(() => {
    const t = setInterval(tick, 1000)
    const r = setInterval(checkReminders, 30000)
    checkReminders()
    const vis = () => { if (document.visibilityState === 'visible') { tick(); checkReminders() } }
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(t); clearInterval(r); document.removeEventListener('visibilitychange', vis) }
  }, [])
  return (
    <HashRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/subjects" element={<Subjects />} />
          <Route path="/subjects/:id" element={<SubjectDetail />} />
          <Route path="/lessons/:id" element={<LessonDetail />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/library" element={<Library />} />
          <Route path="/timer" element={<TimerPage />} />
          <Route path="/reviews" element={<Reviews />} />
          <Route path="/streak" element={<Streak />} />
          <Route path="/stats" element={<Stats />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/search" element={<Search />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/trash" element={<Trash />} />
          <Route path="/more" element={<More />} />
          <Route path="/exams" element={<Exams />} />
          <Route path="/exams/import" element={<Suspense fallback={null}><ExamImport /></Suspense>} />
          <Route path="/file/:id" element={<Suspense fallback={<div className="fixed inset-0 bg-stone-800" />}><FileViewer /></Suspense>} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
