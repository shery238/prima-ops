// Calls to the login and users backend (api/index.py). Same address as the site, so no CORS.
const KEY = 'primaops.portal'

export const getToken = () => { try { return sessionStorage.getItem(KEY) } catch (e) { return null } }
export const setToken = t => { try { t ? sessionStorage.setItem(KEY, t) : sessionStorage.removeItem(KEY) } catch (e) {} }

export async function call(path, { method = 'GET', body } = {}) {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  const token = getToken()
  if (token) headers.Authorization = 'Bearer ' + token
  let res
  try {
    res = await fetch('/api/portal' + path, { method, headers, body: body && JSON.stringify(body) })
  } catch (e) {
    throw Object.assign(new Error("Can't reach the server. Check your connection and try again."), { status: 0 })
  }
  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok || data === null) {
    const detail = data && typeof data.detail === 'string' ? data.detail : null
    throw Object.assign(new Error(detail || (res.status === 422 ? 'Check the details you entered' : `Server error (${res.status})`)), { status: res.status })
  }
  return data
}
