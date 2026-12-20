import axios from 'axios'

export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')
export const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true'
const TOKEN_KEY = 'primaops.token'

export const api = axios.create({ baseURL: API_URL, timeout: 30000 })

export const getToken = () => { try { return window.sessionStorage.getItem(TOKEN_KEY) } catch (e) { return null } }
export const setToken = t => { try { t ? window.sessionStorage.setItem(TOKEN_KEY, t) : window.sessionStorage.removeItem(TOKEN_KEY) } catch (e) {} }

api.interceptors.request.use(cfg => {
  const t = getToken()
  if (t) cfg.headers.Authorization = 'Bearer ' + t
  return cfg
})

export const enc = s => encodeURIComponent(String(s))

export const PO = {
  bootstrap: () => api.get('/api/bootstrap').then(r => r.data),
  createItem: (name, item, position = 'end') => api.post(`/api/collections/${name}/items`, item, { params: { position } }),
  updateItem: (name, id, item) => api.put(`/api/collections/${name}/items/${enc(id)}`, item),
  deleteItem: (name, id) => api.delete(`/api/collections/${name}/items/${enc(id)}`),
  setOrder: (name, ids) => api.put(`/api/collections/${name}/order`, { ids }),
  replaceAll: (name, items) => api.put(`/api/collections/${name}/items`, { items }),
  putValue: (key, value) => api.put(`/api/state/${enc(key)}`, { value }),
  putSetting: (key, value) => api.put(`/api/settings/${enc(key)}`, { value }),
  deleteSetting: key => api.delete(`/api/settings/${enc(key)}`),
  login: name => api.post('/api/auth/login', { name }).then(r => r.data),
  logout: () => api.post('/api/auth/logout')
}
