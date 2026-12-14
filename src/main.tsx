import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import App from './App'
import { loadSettings } from './lib/settings'
import { purgeTrash, requestPersist } from './lib/backup'

registerSW({ immediate: true })

loadSettings().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  requestPersist()
  purgeTrash().catch(() => {})
})
