import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import { requestPersistentStorage } from './db/deviceStorage'
import './i18n/i18n'
import './index.css'
import App from './App.tsx'

registerSW({ immediate: true })

// Ask the browser to protect the ledger from eviction. Safe to call before
// render: it never throws and the app works if the request is denied.
void requestPersistentStorage()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
