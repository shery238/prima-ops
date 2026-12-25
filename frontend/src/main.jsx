import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import Portal from './portal/Portal.jsx'
import './legacy/app.css'
import './po.css'

// No StrictMode: the service desk screens run once, and StrictMode would start them twice in development.
createRoot(document.getElementById('root')).render(import.meta.env.VITE_AUTH === 'true' ? <Portal /> : <App />)
