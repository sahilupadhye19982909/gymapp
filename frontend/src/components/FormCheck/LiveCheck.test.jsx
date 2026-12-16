// @vitest-environment happy-dom
// The live coach on screen, from the Form Check sheet: the camera opens, the framing help reads
// the tracked body, the countdown starts the set, reps are counted and spoken, and "Finish set"
// gives a result that saves with the set like a filmed one. The camera and the tracker are stubs
// that replay a synthetic curl; the coach, the engine, the sheet and the store are real.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { synthClip, ph } from '../../lib/form/test-synth.js'

const h = vi.hoisted(() => ({ onFrame: null, stopped: 0, said: [], media: null, startOpts: null }))
vi.mock('../../lib/pose/support.ts', () => ({ poseSupport: () => ({ ok: true, why: null }) }))
vi.mock('../../lib/pose/live.ts', () => ({
  startLiveTracking: async o => {
    h.onFrame = o.onFrame
    h.startOpts = o
    return { delegate: 'GPU', model: o.model, fps: () => 30, stop: async () => { h.stopped++ } }
  }
}))
vi.mock('../../lib/speech.js', () => ({
  speak: async text => { h.said.push(text) },
  speechSupported: () => true,
  voiceOpts: () => ({})
}))
vi.mock('../../lib/wakelock.js', () => ({ requestWakeLock: () => {}, releaseWakeLock: () => {} }))

import { DEF, useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { _setLangState } from '../../lib/i18n-core.ts'
import { bindUI } from '../ui.jsx'
import { formCheckSheet } from './FormCheckSheet.jsx'

bindUI(useUI)
const mounted = []
const S = () => useStore.getState().S
const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
const active = () => ({ id: 'live', d: '2026-10-28', start: 1, name: 'Arms', entries: [{ id: '0549', target: { sets: 2, reps: 8 }, sets: [{ w: 10, r: 8, done: true }] }] })

function render() {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))))
  return host
}
const settle = async () => { for (let i = 0; i < 10; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
const frameAt = (t, f) => ({ t, found: f.found, lm: Float32Array.from(f.lm), ms: 5 })
/** Plays the clip's frames into the tracker from second `from` on. */
function play(frames, from) { act(() => { for (const f of frames) h.onFrame(frameAt(from + f.t, f)) }) }

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  h.onFrame = null; h.stopped = 0; h.said = []; h.startOpts = null
  h.media = vi.fn(async () => ({ getVideoTracks: () => [{ getSettings: () => ({ facingMode: 'user' }) }], getTracks: () => [{ stop: () => {} }] }))
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: (...a) => h.media(...a) }, configurable: true })
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { get: () => clip.width, configurable: true })
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { get: () => clip.height, configurable: true })
  HTMLMediaElement.prototype.play = async () => {}
  Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', { set() {}, get: () => null, configurable: true })
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: { ...structuredClone(DEF), heightCm: 175, active: active(), workouts: [] }, user: null, config: null })
  _setLangState('en', null, null, null)
  document.body.innerHTML = ''
})
afterEach(() => { vi.useRealTimers(); act(() => { mounted.splice(0).forEach(r => r.unmount()) }) })

async function openLive() {
  formCheckSheet({ at: { entry: 0, set: 0 }, exId: '0549', pattern: 'arm', title: 'Check form: Curl' })
  const host = render()
  act(() => { host.querySelector('[data-live-start]').click() })
  await settle()
  return host
}

describe('Live coach', () => {
  it('opens the front camera, says how it tracks, and asks you into the picture', async () => {
    const host = await openLive()
    expect(h.media.mock.calls[0][0].video.facingMode).toEqual({ ideal: 'user' })
    expect(host.querySelector('[data-fc-live]').getAttribute('data-fc-live')).toBe('framing')
    expect(host.querySelector('[data-live-info]').textContent).toContain('graphics chip')
    expect(host.querySelector('[data-framing]').getAttribute('data-framing')).toBe('no-person')
    expect(host.querySelector('.fc-live-stage').classList.contains('mirror')).toBe(true)
  })

  it('counts the reps out loud and saves the finished set like a filmed one', async () => {
    const host = await openLive()
    play(clip.frames.slice(0, 45), 0)
    expect(host.querySelector('[data-framing]').getAttribute('data-framing')).toBe('ready')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    act(() => { button(host, 'Start').click() })
    expect(host.querySelector('.fc-live-count').textContent).toBe('3')
    act(() => { vi.advanceTimersByTime(3000) })
    vi.useRealTimers()
    expect(host.querySelector('[data-fc-live]').getAttribute('data-fc-live')).toBe('live')
    expect(h.said.slice(0, 4)).toEqual(['3', '2', '1', 'Go.'])

    play(clip.frames, 2)
    const told = h.said.filter(s => s.startsWith('Rep '))
    expect(told.length).toBeGreaterThanOrEqual(3)
    expect(told[0]).toMatch(/^Rep 1: \d+\./)
    expect(Number(host.querySelector('.fc-live-reps b').textContent)).toBe(told.length)

    act(() => { button(host, 'Finish set').click() })
    await settle()
    expect(h.stopped).toBeGreaterThan(0)
    expect(host.querySelector('.fc-score b')).not.toBeNull()
    expect(host.querySelector('[data-live-note]')).not.toBeNull()
    act(() => { button(host, 'Save to this set').click() })
    const fc = S().active.entries[0].sets[0].fc
    expect(fc.live).toBe(true)
    expect(fc.reps).toHaveLength(4)
    expect(JSON.stringify(fc)).not.toMatch(/"lm"|blob:/)
  })

  it('explains a blocked camera and goes back to filming', async () => {
    h.media = vi.fn(async () => { throw Object.assign(new Error('no'), { name: 'NotAllowedError' }) })
    const host = await openLive()
    expect(host.querySelector('[role="alert"]').textContent).toContain('camera is blocked')
    act(() => { button(host, 'Back').click() })
    expect(host.querySelector('input[type="file"][capture]')).not.toBeNull()
  })

  it('flips to the back camera on request', async () => {
    const host = await openLive()
    act(() => { button(host, 'Flip camera').click() })
    await settle()
    expect(h.media.mock.calls.at(-1)[0].video.facingMode).toEqual({ ideal: 'environment' })
  })
})
