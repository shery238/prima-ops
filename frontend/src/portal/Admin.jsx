import { useEffect, useState } from 'react'
import { call } from './portalApi'

const day = ms => (ms ? new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never')

function newPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
  return [...crypto.getRandomValues(new Uint32Array(12))].map(n => chars[n % chars.length]).join('')
}

const EMPTY = { name: '', email: '', password: '' }

export default function Admin({ me, onViewDemo, onLogout }) {
  const [users, setUsers] = useState(null)
  const [form, setForm] = useState(EMPTY)
  const [error, setError] = useState('')
  const [share, setShare] = useState(null)
  const [busy, setBusy] = useState(false)

  const run = async fn => {
    setBusy(true)
    setError('')
    try {
      await fn()
      setUsers(await call('/users'))
    } catch (err) {
      if (err.status === 401) return onLogout()
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => { run(async () => {}) }, [])

  const set = key => e => setForm({ ...form, [key]: e.target.value })
  const path = u => '/users/' + encodeURIComponent(u.email)

  const create = e => {
    e.preventDefault()
    run(async () => {
      const u = await call('/users', { method: 'POST', body: form })
      setShare({ email: u.email, password: form.password })
      setForm(EMPTY)
    })
  }

  const toggle = u => run(() => call(path(u), { method: 'PATCH', body: { active: !u.active } }))

  const reset = u => {
    const password = newPassword()
    if (!window.confirm(`Give ${u.email} a new password? The old one will stop working.`)) return
    run(async () => {
      await call(path(u), { method: 'PATCH', body: { password } })
      setShare({ email: u.email, password })
    })
  }

  const remove = u => {
    if (!window.confirm(`Delete ${u.email}? This can't be undone.`)) return
    run(async () => {
      await call(path(u), { method: 'DELETE' })
      if (share && share.email === u.email) setShare(null)
    })
  }

  const details = share && `Link: ${window.location.origin}\nEmail: ${share.email}\nPassword: ${share.password}`

  return (
    <div className="po-portal">
      <header className="po-head">
        <b>PrimaOps admin</b>
        <span>{me.email}</span>
        <button type="button" className="po-btn" onClick={onViewDemo}>View demo</button>
        <button type="button" className="po-btn" onClick={onLogout}>Log out</button>
      </header>
      <main>
        <section className="po-card wide">
          <h2>Add a user</h2>
          <form className="po-row" onSubmit={create}>
            <label>Name<input value={form.name} onChange={set('name')} required maxLength={100} /></label>
            <label>Email<input type="email" value={form.email} onChange={set('email')} required maxLength={200} autoComplete="off" /></label>
            <label>Password (8 or more)<input value={form.password} onChange={set('password')} required minLength={8} maxLength={200} autoComplete="off" /></label>
            <button type="button" className="po-btn" onClick={() => setForm({ ...form, password: newPassword() })}>Generate</button>
            <button type="submit" className="po-btn pri" disabled={busy}>Add user</button>
          </form>
          {share && (
            <div className="po-share">
              <p>Send these to the user now. The password isn't shown again.</p>
              <pre>{details}</pre>
              <button type="button" className="po-btn" onClick={() => navigator.clipboard.writeText(details)}>Copy</button>
              <button type="button" className="po-btn" onClick={() => setShare(null)}>Done</button>
            </div>
          )}
          {error && <p className="po-err" role="alert">{error}</p>}
        </section>

        <section className="po-card wide">
          <h2>Users</h2>
          {users === null && <p>{error ? 'Not loaded.' : 'Loading…'}</p>}
          {users && !users.length && <p>No users yet.</p>}
          {users && users.length > 0 && (
            <div className="po-scroll">
              <table>
                <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Last sign-in</th><th>Actions</th></tr></thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u.email}>
                      <td>{u.name}</td>
                      <td>{u.email}</td>
                      <td><span className={u.active ? 'po-tag on' : 'po-tag'}>{u.active ? 'Active' : 'Deactivated'}</span></td>
                      <td>{day(u.last_login)}</td>
                      <td className="acts">
                        <button type="button" className="po-btn" disabled={busy} onClick={() => toggle(u)}>{u.active ? 'Deactivate' : 'Activate'}</button>
                        <button type="button" className="po-btn" disabled={busy} onClick={() => reset(u)}>New password</button>
                        <button type="button" className="po-btn danger" disabled={busy} onClick={() => remove(u)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  )
}
