import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

// StrictMode is intentionally off: it would create and tear down the GPU device twice in development.
createRoot(document.getElementById('root')!).render(<App />)
