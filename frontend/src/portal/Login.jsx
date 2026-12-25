import { useState } from 'react'
import { call, setToken } from './portalApi'

export default function Login({ onDone }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async e => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const r = await call('/login', { method: 'POST', body: { email, password } })
      setToken(r.token)
      onDone(r.user)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="po-portal center">
      <form className="po-card" onSubmit={submit}>
        <h1>PrimaOps</h1>
        <p>Sign in to view the demo.</p>
        <label>Email<input type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required autoFocus /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required /></label>
        {error && <p className="po-err" role="alert">{error}</p>}
        <button type="submit" className="po-btn pri" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  )
}
