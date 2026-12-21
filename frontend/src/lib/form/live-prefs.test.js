import { describe, it, expect } from 'vitest'
import { readLivePrefs, writeLivePrefs, cleanLivePrefs, liveStyle, LIVE_PREFS_DEFAULT, LIVE_PREFS_KEY } from './live-prefs.ts'

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m } }

describe('live coach choices', () => {
  it('start at the defaults: voice on, guiding every rep, hands-free on, the AI Coach\'s coach', () => {
    expect(readLivePrefs(mem())).toEqual({ voice: true, detail: 'guide', handsFree: true, style: null })
    expect(readLivePrefs(null)).toEqual(LIVE_PREFS_DEFAULT)
  })

  it('are kept on the device and read back', () => {
    const s = mem()
    writeLivePrefs({ voice: false, detail: 'count', handsFree: false, style: 'calisthenics' }, s)
    expect(readLivePrefs(s)).toEqual({ voice: false, detail: 'count', handsFree: false, style: 'calisthenics' })
  })

  it('a style that is not one of the coaches reads as following the AI Coach', () => {
    const s = mem()
    s.setItem(LIVE_PREFS_KEY, JSON.stringify({ style: 'zumba' }))
    expect(readLivePrefs(s).style).toBe(null)
    s.setItem(LIVE_PREFS_KEY, JSON.stringify({ style: 'none' }))
    expect(readLivePrefs(s).style).toBe('none')
  })

  it('watches with the style picked here, else the AI Coach\'s, else none', () => {
    expect(liveStyle({ style: 'hiit' }, 'strength')).toBe('hiit')
    expect(liveStyle({ style: null }, 'strength')).toBe('strength')
    expect(liveStyle({ style: 'none' }, 'strength')).toBe(null)
    expect(liveStyle({ style: null }, 'nope')).toBe(null)
    expect(liveStyle({ style: null }, undefined)).toBe(null)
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
