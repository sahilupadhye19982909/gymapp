import { describe, it, expect } from 'vitest'
import { readLivePrefs, writeLivePrefs, cleanLivePrefs, LIVE_PREFS_DEFAULT, LIVE_PREFS_KEY } from './live-prefs.ts'

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m } }

describe('live coach choices', () => {
  it('start at the defaults: voice on, guiding every rep, hands-free on', () => {
    expect(readLivePrefs(mem())).toEqual({ voice: true, detail: 'guide', handsFree: true })
    expect(readLivePrefs(null)).toEqual(LIVE_PREFS_DEFAULT)
  })

  it('are kept on the device and read back', () => {
    const s = mem()
    writeLivePrefs({ voice: false, detail: 'count', handsFree: false }, s)
    expect(readLivePrefs(s)).toEqual({ voice: false, detail: 'count', handsFree: false })
  })

  it('a damaged or unknown value is the default again', () => {
    const s = mem()
    s.setItem(LIVE_PREFS_KEY, '{not json')
    expect(readLivePrefs(s)).toEqual(LIVE_PREFS_DEFAULT)
    expect(cleanLivePrefs({ voice: 'yes', detail: 'shout', handsFree: 1, extra: true })).toEqual(LIVE_PREFS_DEFAULT)
    expect(cleanLivePrefs({ detail: 'fixes' }).detail).toBe('fixes')
  })

  it('a store that throws changes nothing', () => {
    const bad = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(readLivePrefs(bad)).toEqual(LIVE_PREFS_DEFAULT)
    expect(() => writeLivePrefs(LIVE_PREFS_DEFAULT, bad)).not.toThrow()
  })
})
