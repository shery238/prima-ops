// Connects the service desk screens to the FastAPI backend.
//
// 1. PO_STORE stands in for the browser's localStorage. Settings the screens save
//    (menu layout, absences, renamed groups...) are read from and written to /api/settings.
// 2. PO_SYNC.hydrate(S) swaps the screens' data (tickets, assets, knowledge, ...) for the
//    records that came from MongoDB, before the first screen is drawn.
// 3. Every two seconds PO_SYNC.flush() sends what changed: new records are POSTed,
//    edited ones PUT, removed ones DELETEd, and single values PUT to /api/state.
import { DEMO_MODE, PO, setToken } from './api'
import C from './collections.json'

const DROP = new Set(['_t', '_i'])
// Assets, licences and the licence log are loaded by the screens themselves, just after the first screen is drawn
const KIT = new Set(['assets', 'lic', 'licLog'])

export function ser(v, depth = 0) {
  if (depth > 60) return null
  if (v === undefined || typeof v === 'function') return undefined
  if (v === null || typeof v !== 'object') return typeof v === 'number' && !isFinite(v) ? null : v
  if (v instanceof Set) return { __set: [...v].map(x => ser(x, depth + 1)) }
  if (v instanceof Map) return { __map: [...v].map(([k, x]) => [ser(k, depth + 1), ser(x, depth + 1)]) }
  if (v instanceof Date) return { __date: v.getTime() }
  if (typeof Node !== 'undefined' && v instanceof Node) return undefined
  if (Array.isArray(v)) return v.map(x => { const s = ser(x, depth + 1); return s === undefined ? null : s })
  const o = {}
  for (const k of Object.keys(v)) {
    if (DROP.has(k)) continue
    const s = ser(v[k], depth + 1)
    if (s !== undefined) o[k] = s
  }
  return o
}

export function rev(v) {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(rev)
  const keys = Object.keys(v)
  if (keys.length === 1) {
    if (keys[0] === '__set') return new Set(v.__set.map(rev))
    if (keys[0] === '__map') return new Map(v.__map.map(([k, x]) => [rev(k), rev(x)]))
    if (keys[0] === '__date') return new Date(v.__date)
  }
  const o = {}
  for (const k of keys) o[k] = rev(v[k])
  return o
}

let boot = null
let S = null
const last = { items: {}, order: {}, values: {}, counters: '' }
let busy = false
let failed = false
const settingQueue = new Map()
let settingTimer = null

function setSaveError(on) {
  if (on === failed) return
  failed = on
  let el = document.getElementById('po-save')
  if (on && !el) {
    el = document.createElement('div')
    el.id = 'po-save'
    el.className = 'po-save'
    el.textContent = "Can't save to the server. Changes will be sent when it's back."
    document.body.appendChild(el)
  } else if (!on && el) el.remove()
}

function queueSetting(k, v) {
  if (DEMO_MODE) return
  settingQueue.set(k, v)
  clearTimeout(settingTimer)
  settingTimer = setTimeout(sendSettings, 400)
}

async function sendSettings() {
  const batch = [...settingQueue]
  settingQueue.clear()
  for (const [k, v] of batch) {
    try {
      if (v === null) await PO.deleteSetting(k).catch(e => { if (!e.response || e.response.status !== 404) throw e })
      else await PO.putSetting(k, v)
      setSaveError(false)
    } catch (e) {
      if (!settingQueue.has(k)) settingQueue.set(k, v)
      setSaveError(true)
    }
  }
  if (settingQueue.size) settingTimer = setTimeout(sendSettings, 5000)
}

const cur = name => (S && Array.isArray(S[name]) ? S[name] : (boot.items[name] || []))

export function install(b) {
  boot = b
  const kv = new Map(Object.entries(b.settings || {}))
  // These three keys are how the screens used to keep tickets, kit and offices in the browser.
  // They now come from the MongoDB collections instead.
  const virtual = {
    'sd.data.v2': {
      get: () => JSON.stringify(ser({ t: cur('tickets'), c: cur('changes'), d: (S && S.drafts) || b.state.drafts || [], sc: (b.state.counters || {}).sc || 0, rn: (b.state.counters || {}).rn || 0 })),
      set: j => {
        try {
          const o = JSON.parse(j)
          const c = { sc: o.sc || 0, rn: o.rn || 0 }
          const s = JSON.stringify(c)
          if (s !== last.counters) {
            last.counters = s
            if (!DEMO_MODE) PO.putValue('counters', c).catch(() => { last.counters = '' })
          }
        } catch (e) { /* ignore */ }
      }
    },
    // Assets and licences load a moment after the first screen, the same as in the preview.
    // Until then the screens get the records straight from MongoDB.
    'sd.kit.v1': {
      get: () => (S && S._kitReady)
        ? JSON.stringify(ser({ a: cur('assets'), l: cur('lic'), ll: S.licLog || [] }))
        : JSON.stringify({ a: b.items.assets || [], l: b.items.lic || [], ll: b.state.licLog || [] }),
      set: () => {}
    },
    'sd.offices.v1': { get: () => JSON.stringify(ser(cur('offices'))), set: () => {} }
  }
  last.counters = JSON.stringify({ sc: (b.state.counters || {}).sc || 0, rn: (b.state.counters || {}).rn || 0 })

  window.PO_STORE = {
    getItem(k) { k = String(k); if (virtual[k]) return virtual[k].get(); return kv.has(k) ? kv.get(k) : null },
    setItem(k, v) { k = String(k); v = String(v); if (virtual[k]) return virtual[k].set(v); if (kv.get(k) === v) return; kv.set(k, v); queueSetting(k, v) },
    removeItem(k) { k = String(k); if (virtual[k] || !kv.has(k)) return; kv.delete(k); queueSetting(k, null) },
    key(i) { return [...kv.keys()][i] ?? null },
    get length() { return kv.size },
    clear() { for (const k of [...kv.keys()]) this.removeItem(k) }
  }

  window.PO_SYNC = { hydrate, flush }

  // Downloads (reports, scripts, CSV files) save straight to the computer.
  window.claude = {
    use: async what => what === 'downloads' ? {
      save: async ({ filename, data }) => {
        const blob = data instanceof Blob ? data : new Blob([data], { type: /\.csv$/i.test(filename) ? 'text/csv' : /\.zip$/i.test(filename) ? 'application/zip' : 'text/plain' })
        const url = URL.createObjectURL(blob)
        const a = document.createElement('a')
        a.href = url
        a.download = filename
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 4000)
      }
    } : null
  }

  // Signing in on the sign-in screen (email and password, or picking an account) also signs in to the API.
  // Demo mode has no backend, so the screens handle sign-in on their own.
  if (!DEMO_MODE) window.PO_AUTH = {
    login: name => PO.login(name).then(r => setToken(r.token)).catch(() => {}),
    logout: () => { PO.logout().catch(() => {}); setToken(null) }
  }
}

function hydrate(state) {
  S = state
  for (const name of Object.keys(C.items)) if (!KIT.has(name) && Array.isArray(boot.items[name])) S[name] = rev(boot.items[name])
  for (const k of C.values) if (k !== 'counters' && !KIT.has(k) && boot.state[k] !== undefined) S[k] = rev(boot.state[k])
  if (boot.me && S.help) S.help.user = boot.me.name
  // Start from what MongoDB has, so only real changes are sent.
  for (const [name, key] of Object.entries(C.items)) {
    const list = boot.items[name] || []
    last.items[name] = new Map(list.map(it => [String(it[key]), JSON.stringify(ser(rev(it)))]))
    last.order[name] = list.map(it => String(it[key])).join('\u0001')
  }
  for (const k of C.values) if (boot.state[k] !== undefined) last.values[k] = JSON.stringify(ser(rev(boot.state[k])))
  setInterval(() => { flush() }, 2000)
  window.addEventListener('beforeunload', () => { flush() })
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })
}

async function flush() {
  if (DEMO_MODE || !S || busy) return
  busy = true
  let ok = true
  try {
    for (const [name, key] of Object.entries(C.items)) {
      const arr = S[name]
      if (!Array.isArray(arr) || (KIT.has(name) && !S._kitReady)) continue
      const now = new Map()
      const objs = {}
      const ids = []
      for (const it of arr) {
        if (!it || it[key] == null) continue
        const id = String(it[key])
        if (now.has(id)) continue
        const o = ser(it)
        now.set(id, JSON.stringify(o))
        objs[id] = o
        ids.push(id)
      }
      const prev = last.items[name] || new Map()
      const added = ids.filter(id => !prev.has(id))
      const changed = ids.filter(id => prev.has(id) && prev.get(id) !== now.get(id))
      const removed = [...prev.keys()].filter(id => !now.has(id))
      const order = ids.join('\u0001')
      if (!added.length && !changed.length && !removed.length && order === last.order[name]) continue
      try {
        if (added.length + changed.length + removed.length > 30) {
          await PO.replaceAll(name, ids.map(id => objs[id]))
        } else {
          for (const id of removed) await PO.deleteItem(name, id).catch(e => { if (!e.response || e.response.status !== 404) throw e })
          for (const id of added) await PO.createItem(name, objs[id]).catch(e => { if (e.response && e.response.status === 409) return PO.updateItem(name, id, objs[id]); throw e })
          for (const id of changed) await PO.updateItem(name, id, objs[id])
          if (order !== last.order[name] || added.length) await PO.setOrder(name, ids)
        }
        last.items[name] = now
        last.order[name] = order
      } catch (e) {
        ok = false
        console.warn('PrimaOps: could not save ' + name, e)
      }
    }
    for (const k of C.values) {
      if (k === 'counters' || S[k] === undefined || (KIT.has(k) && !S._kitReady)) continue
      const j = JSON.stringify(ser(S[k]))
      if (j === last.values[k]) continue
      try {
        await PO.putValue(k, JSON.parse(j))
        last.values[k] = j
      } catch (e) {
        ok = false
        console.warn('PrimaOps: could not save ' + k, e)
      }
    }
  } finally {
    busy = false
    setSaveError(!ok)
  }
}

