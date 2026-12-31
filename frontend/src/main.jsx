import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { Toaster } from 'sonner'
import { initTheme, getTheme } from './lib/theme.js'
import { Provider } from 'react-redux'
import { PersistGate } from "redux-persist/integration/react";
import store from './redux/store.js'
import persistStore from 'redux-persist/es/persistStore'
import { registerServiceWorker } from './lib/push.js'
import axios from 'axios'
import { setAuthUser } from './redux/authSlice'

// Register the push service worker only where it can actually work:
// production builds (HTTPS) or localhost dev. Best-effort — never blocks boot.
if (navigator.serviceWorker && (import.meta.env.PROD || location.hostname === 'localhost')) {
  registerServiceWorker();
}

// Apply the saved theme before first paint (no light/dark flash)
initTheme()

// Toasts follow the app theme (updates live when the toggle fires)
// eslint-disable-next-line react-refresh/only-export-components -- the entry file exports nothing and is never hot-swapped
function ThemedToaster() {
  const [theme, setTheme] = useState(getTheme())
  useEffect(() => {
    const onChange = (e) => setTheme(e.detail)
    window.addEventListener('sastagram-theme', onChange)
    return () => window.removeEventListener('sastagram-theme', onChange)
  }, [])
  return <Toaster theme={theme} />
}

// A session can end on the server (password changed or reset on another
// device, account deleted). When the API says 401, forget the saved user so
// the pages that need one send the visitor to the login page.
const SIGN_IN_PATHS = /\/api\/v1\/user\/(login|register|demo-login|password\/(forgot|reset|change)|account)$/
axios.interceptors.response.use(undefined, (error) => {
  const url = error.config?.url || ''
  if (error.response?.status === 401 && url.startsWith('/api/v1/') && !SIGN_IN_PATHS.test(url) && store.getState().auth.user) {
    store.dispatch(setAuthUser(null))
  }
  return Promise.reject(error)
})

let persistor = persistStore(store)
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Provider store={store}>
      <PersistGate loading={null} persistor={persistor}>
      <App />
      <ThemedToaster />
      </PersistGate>
    </Provider>
  </StrictMode>,
)
