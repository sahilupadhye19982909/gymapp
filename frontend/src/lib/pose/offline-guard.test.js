import { describe, it, expect, vi } from 'vitest'
import { sameOrigin, installOfflineGuard } from './offline-guard.ts'

const O = 'https://gym.example.com'

describe('sameOrigin', () => {
  it('accepts this origin, relative paths, blob and data', () => {
    expect(sameOrigin('https://gym.example.com/pose/a.task', O)).toBe(true)
    expect(sameOrigin('/pose/a.task', O)).toBe(true)
    expect(sameOrigin('./pose/a.task', O + '/assets/w.js')).toBe(true)
    expect(sameOrigin('blob:https://gym.example.com/1234', O)).toBe(true)
    expect(sameOrigin('data:text/plain,hi', O)).toBe(true)
  })
  it('refuses any other host, port or scheme', () => {
    expect(sameOrigin('https://odml.pa.googleapis.com/v1/log', O)).toBe(false)
    expect(sameOrigin('https://gym.example.com:8443/x', O)).toBe(false)
    expect(sameOrigin('http://gym.example.com/x', O)).toBe(false)
    expect(sameOrigin('https://gym.example.com.evil.net/x', O)).toBe(false)
    expect(sameOrigin('//evil.net/x', O)).toBe(false)
  })
  it('refuses what it cannot parse', () => {
    expect(sameOrigin('http://', O)).toBe(false)
  })
})

describe('installOfflineGuard', () => {
  const scope = () => {
    const fetch = vi.fn(async () => 'ok')
    const open = vi.fn()
    return { location: { origin: O }, fetch, XMLHttpRequest: { prototype: { open } }, navigator: { sendBeacon: vi.fn(() => true) }, WebSocket: class {}, _fetch: fetch, _open: open }
  }
  it('lets same-origin fetches through and refuses the telemetry endpoint', async () => {
    const s = scope(); const seen = []
    const blocked = installOfflineGuard(s, u => seen.push(u))
    await expect(s.fetch(O + '/pose/pose_landmarker_lite.task')).resolves.toBe('ok')
    await expect(s.fetch('https://odml.pa.googleapis.com/v1/log', { method: 'POST' })).rejects.toThrow(/blocked/)
    await expect(s.fetch(new Request('https://odml.pa.googleapis.com/v1/log', { method: 'POST' }))).rejects.toThrow(/blocked/)
    expect(s._fetch).toHaveBeenCalledTimes(1)
    expect(blocked()).toBe(2)
    expect(seen[0]).toBe('https://odml.pa.googleapis.com/v1/log')
  })
  it('refuses XHR, beacons and sockets to other hosts', () => {
    const s = scope()
    const blocked = installOfflineGuard(s)
    expect(() => s.XMLHttpRequest.prototype.open('POST', 'https://x.example/log')).toThrow()
    s.XMLHttpRequest.prototype.open('GET', '/pose/a.task')
    expect(s._open).toHaveBeenCalledTimes(1)
    expect(s.navigator.sendBeacon('https://x.example/log')).toBe(false)
    expect(() => new s.WebSocket('wss://x.example')).toThrow()
    expect(blocked()).toBe(3)
  })
})
