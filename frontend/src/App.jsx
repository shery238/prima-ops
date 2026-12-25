import { useEffect, useRef, useState } from 'react'
import { PO, API_URL, DEMO_MODE } from './api'
import { install } from './store'
import { loadDemoBootstrap } from './demo'
import bodyHtml from './legacy/body.html?raw'
import script1 from './legacy/script1.js?raw'
import script2 from './legacy/script2.js?raw'
import script3 from './legacy/script3.js?raw'
import script4 from './legacy/script4.js?raw'

const SCRIPTS = [script1, script2, script3, script4]
const GATED = import.meta.env.VITE_AUTH === 'true'

function runScreens() {
  if (window.__poStarted) return
  window.__poStarted = true
  for (const code of SCRIPTS) {
    const el = document.createElement('script')
    el.textContent = code
    document.body.appendChild(el)
  }
}

export default function App() {
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const host = useRef(null)

  const load = () => {
    setStatus('loading')
    const bootstrap = DEMO_MODE ? Promise.resolve(loadDemoBootstrap()) : PO.bootstrap()
    bootstrap
      .then(b => { install(b); setStatus('ready') })
      .catch(e => { setError(e.message || String(e)); setStatus('error') })
  }

  useEffect(load, [])
  useEffect(() => {
    if (status !== 'ready' || !host.current) return
    window.PO_GATED = GATED
    runScreens()
    // Behind the sign-in (src/portal), the demo opens on "pick an account".
    if (GATED) window.showSignin()
  }, [status])

  if (status === 'loading') {
    return <div className="po-boot"><div className="box"><h1>PrimaOps</h1><p>Loading the service desk…</p></div></div>
  }
  if (status === 'error') {
    return (
      <div className="po-boot"><div className="box">
        <h1>{DEMO_MODE ? "Can't load the demo data" : "Can't reach the PrimaOps API"}</h1>
        {!DEMO_MODE && <p>The service desk loads its data from <code>{API_URL}</code>, and that didn't answer ({error}).</p>}
        {DEMO_MODE
          ? <p>The bundled sample data could not be loaded ({error}). Check the frontend build.</p>
          : <p>Start the backend with <code>uvicorn main:app --reload</code> in the <code>backend</code> folder, and check MongoDB is running and you've run <code>python seed.py</code>.</p>}
        <button type="button" onClick={load}>Try again</button>
      </div></div>
    )
  }
  return <>
    {DEMO_MODE && <div className="po-demo-banner">Demo mode · sample data · changes reset on reload</div>}
    <div ref={host} style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: bodyHtml }} />
  </>
}
