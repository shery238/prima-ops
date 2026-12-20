import seed from '../../backend/seed_data.json'
import C from './collections.json'

const LOW = 1_500_000_000_000
const HIGH = 2_100_000_000_000

function shift(value, delta) {
  if (typeof value === 'number' && value >= LOW && value <= HIGH) return value + delta
  if (Array.isArray(value)) return value.map(item => shift(item, delta))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shift(item, delta)]))
  }
  return value
}

function shiftSetting(value, delta) {
  try {
    const parsed = JSON.parse(value)
    if (parsed && typeof parsed === 'object') return JSON.stringify(shift(parsed, delta))
  } catch (e) {
    // Keep settings that are not JSON unchanged.
  }
  return value
}

export function loadDemoBootstrap() {
  const delta = Date.now() - seed.dump_now
  return {
    items: shift(seed.items, delta),
    state: shift(seed.state, delta),
    settings: Object.fromEntries(
      Object.entries(seed.settings).map(([key, value]) => [key, shiftSetting(value, delta)])
    ),
    me: null,
    collections: C.items,
    values: C.values
  }
}
