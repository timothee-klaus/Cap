import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { BrowserRouter } from 'react-router-dom'
import { GoogleSessionProvider } from './integrations/google/GoogleSessionProvider'
import { AccountGate } from './features/auth/AccountGate'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <GoogleSessionProvider>
        <AccountGate>
          <App />
        </AccountGate>
      </GoogleSessionProvider>
    </BrowserRouter>
  </StrictMode>,
)
