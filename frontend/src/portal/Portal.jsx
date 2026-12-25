// Puts a sign-in in front of the demo. Used when the site is built with VITE_AUTH=true.
import { useEffect, useState } from 'react'
import App from '../App.jsx'
import Login from './Login.jsx'
import Admin from './Admin.jsx'
import { call, getToken, setToken } from './portalApi'

const VIEW = 'primaops.portal.demo' // set while the admin is looking at the demo

export default function Portal() {
  const [me, setMe] = useState(undefined) // undefined: checking, null: signed out
  const [error, setError] = useState('')
  const [demo, setDemo] = useState(() => sessionStorage.getItem(VIEW) === '1')

  const logout = () => {
    setToken(null)
    sessionStorage.removeItem(VIEW)
    window.location.reload() // the demo screens can only be removed by reloading
  }

  const check = () => {
    setError('')
    call('/me').then(setMe).catch(e => {
      if (e.status === 401) { setToken(null); setMe(null) } else setError(e.message)
    })
  }

  useEffect(() => { if (getToken()) check(); else setMe(null) }, [])

  // A deactivated or deleted user is signed out within a minute.
  useEffect(() => {
    if (!me) return
    const verify = () => call('/me').catch(e => { if (e.status === 401) logout() })
    const timer = setInterval(verify, 60000)
    window.addEventListener('focus', verify)
    return () => { clearInterval(timer); window.removeEventListener('focus', verify) }
  }, [me])

  if (me === undefined) {
    return (
      <div className="po-boot"><div className="box">
        <h1>PrimaOps</h1>
        <p>{error || 'Checking your sign-in…'}</p>
        {error && <button type="button" onClick={check}>Try again</button>}
      </div></div>
    )
  }
  if (me === null) return <Login onDone={setMe} />

  if (me.role === 'admin' && !demo) {
    return <Admin me={me} onLogout={logout} onViewDemo={() => { sessionStorage.setItem(VIEW, '1'); setDemo(true) }} />
  }

  return <>
    <App />
    <div className="po-account">
      {me.role === 'admin' && <button type="button" onClick={() => { sessionStorage.removeItem(VIEW); window.location.reload() }}>Admin page</button>}
      <button type="button" onClick={logout} title={me.email}>Log out</button>
    </div>
  </>
}
