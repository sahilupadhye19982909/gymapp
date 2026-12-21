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
  localStorage.clear()
  document.body.innerHTML = ''
})
afterEach(() => { vi.useRealTimers(); act(() => { mounted.splice(0).forEach(r => r.unmount()) }) })

/** Frames until the coach is ready, then Start and the countdown: the set is live. */
function startSet(host) {
  play(still(0, 1.5), 0)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  act(() => { button(host, 'Start').click() })
  act(() => { vi.advanceTimersByTime(3000) })
  vi.useRealTimers()
}
const still = (from, sec) => synthClip({ sec, frame: () => ({ knee: 178, lean: 2, arm: 3, elbow: 172 }) }).frames.map(f => ({ ...f, t: f.t + from }))
const nobody = (from, sec) => Array.from({ length: Math.round(sec * 30) }, (_, i) => ({ t: from + i / 30, found: false, lm: new Float32Array(132) }))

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

  it('coaches the set from getting into position to the score, and saves it like a filmed one', async () => {
    const host = await openLive()
    expect(host.querySelector('[data-live-setup]').textContent).toBe('Get into position: stand tall, arms straight at your sides, side on to the phone.')
    play(still(0, 1.5), 0)
    expect(host.querySelector('[data-framing]').getAttribute('data-framing')).toBe('ready')
    expect(host.querySelector('[data-framing]').textContent).toBe('You are in position. Ready when you are.')
    expect(h.said[0]).toBe('Get into position: stand tall, arms straight at your sides, side on to the phone.')
    h.said.length = 0
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    act(() => { button(host, 'Start').click() })
    expect(host.querySelector('.fc-live-count').textContent).toBe('3')
    act(() => { vi.advanceTimersByTime(3000) })
    vi.useRealTimers()
    expect(host.querySelector('[data-fc-live]').getAttribute('data-fc-live')).toBe('live')
    expect(h.said).toEqual(['3', '2', '1', 'Go. Curl.'])

    // Each rep: "Curl." on the way up, "Lower slowly." at the top, then its number.
    // The cue on screen, read every fifth of a second.
    const moves = []
    for (let i = 0; i < clip.frames.length; i += 6) {
      play(clip.frames.slice(i, i + 6), 2)
      const m = host.querySelector('[data-live-move]')
      if (m && moves.at(-1) !== m.textContent) moves.push(m.textContent)
    }
    // The first "Curl." is left out: "Go. Curl." is still being said. Nothing is said late.
    expect(h.said.filter(s => s === 'Curl.').length).toBeGreaterThanOrEqual(2)
    expect(h.said.filter(s => s === 'Lower slowly.').length).toBeGreaterThanOrEqual(3)
    const set = h.said.slice(h.said.indexOf('Go. Curl.') + 1)
    // Every rep is counted, in order, each after its "Lower slowly."; the way-out cue gives way
    // when the count is still being said (these synthetic reps have no rest between them).
    const counts = set.filter(s => /^\d$/.test(s))
    expect(counts).toEqual(counts.map((_, i) => String(i + 1)))
    expect(counts.length).toBeGreaterThanOrEqual(3)
    expect(set.indexOf('Lower slowly.')).toBeLessThan(set.indexOf('1'))
    expect(moves.slice(0, 4)).toEqual(['Curl.', 'Lower slowly.', 'Curl.', 'Lower slowly.'])
    expect(Number(host.querySelector('.fc-live-reps b').textContent)).toBeGreaterThanOrEqual(3)

    h.said.length = 0
    act(() => { button(host, 'Finish set').click() })
    await settle()
    expect(h.said[0]).toBe('Set done. Lower the weight and rest.')
    expect(h.said[1]).toMatch(/^Your score: \d+ out of 100\. (Clean set\. Well done\.|Main thing to work on: )/)
    expect(h.stopped).toBeGreaterThan(0)
    expect(host.querySelector('.fc-score b')).not.toBeNull()
    expect(host.querySelector('[data-live-note]')).not.toBeNull()
    act(() => { button(host, 'Save to this set').click() })
    const fc = S().active.entries[0].sets[0].fc
    expect(fc.live).toBe(true)
    expect(fc.reps).toHaveLength(4)
    expect(JSON.stringify(fc)).not.toMatch(/"lm"|blob:/)
  })

  it('says what is wrong with the starting position until it is right', async () => {
    const host = await openLive()
    // Said once the setup sentence is over, not on top of it.
    const bent = synthClip({ sec: 10, frame: () => ({ knee: 178, lean: 2, arm: 3, elbow: 90 }) }).frames
    play(bent.slice(0, 90), 0)
    expect(h.said).toEqual(['Get into position: stand tall, arms straight at your sides, side on to the phone.'])
    play(bent.slice(90), 0)
    const status = host.querySelector('[data-framing]')
    expect(status.getAttribute('data-framing')).toBe('position')
    expect(status.textContent).toBe('Let your arm hang straight to start.')
    expect(h.said.filter(s => s === 'Let your arm hang straight to start.')).toHaveLength(1)
    // Tapping Start waits for the position, then counts down on its own.
    act(() => { button(host, 'Start').click() })
    expect(host.querySelector('[data-fc-live]').getAttribute('data-fc-live')).toBe('waiting')
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    play(still(10, 1.5), 0)
    expect(host.querySelector('[data-fc-live]').getAttribute('data-fc-live')).toBe('countdown')
    vi.useRealTimers()
  })

  it('says each rep with its score when Every rep is picked', async () => {
    const host = await openLive()
    act(() => { button(host, 'Every rep').click() })
    expect(host.textContent).toContain('After each rep: its number, its score and what to fix.')
    startSet(host)
    play(clip.frames, 2)
    const told = h.said.filter(s => s.startsWith('Rep '))
    expect(told.length).toBeGreaterThanOrEqual(3)
    expect(told[0]).toMatch(/^Rep 1: \d+\./)
    expect(h.said).not.toContain('Curl.')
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

  it('ends the set on its own when you stop, and says so', async () => {
    const host = await openLive()
    startSet(host)
    play(clip.frames, 2)
    expect(host.querySelector('[data-fc-live]').getAttribute('data-fc-live')).toBe('live')
    // Standing still after the set: the screen counts the end down, then the set is checked.
    play(still(0, 4.5).map(f => ({ ...f, t: f.t + 14.6 })), 0)
    expect(host.querySelector('[data-live-ends]')).not.toBeNull()
    play(still(0, 3).map(f => ({ ...f, t: f.t + 19.2 })), 0)
    await settle()
    expect(h.said).toContain('Set done. Lower the weight and rest.')
    expect(h.said.some(s => s.startsWith('Your score: '))).toBe(true)
    expect(h.stopped).toBeGreaterThan(0)
    expect(host.querySelector('.fc-score b')).not.toBeNull()
  })

  it('keeps going until Finish set when hands-free is off, and remembers that', async () => {
    const host = await openLive()
    const sw = host.querySelector('[data-live-opts] [role="switch"]')
    expect(sw.getAttribute('aria-checked')).toBe('true')
    act(() => { sw.click() })
    expect(JSON.parse(localStorage.getItem('og_live_coach')).handsFree).toBe(false)
    startSet(host)
    play(clip.frames, 2)
    play(still(14.6, 10), 0)
    await settle()
    expect(host.querySelector('[data-fc-live]').getAttribute('data-fc-live')).toBe('live')
    expect(host.querySelector('[data-live-ends]')).toBeNull()
    expect(h.said.some(s => s.startsWith('Set done.'))).toBe(false)
  })

  it('says only the count when asked, and a screen reader hears every rep when the voice is off', async () => {
    const host = await openLive()
    act(() => { button(host, 'Count only').click() })
    startSet(host)
    play(clip.frames.slice(0, 200), 2)
    const told = h.said.slice(h.said.indexOf('Go. Curl.') + 1)
    expect(told.length).toBeGreaterThan(0)
    expect(told).toEqual(told.map((_, i) => String(i + 1)))
    expect(h.said.some(s => s.startsWith('Rep '))).toBe(false)
    expect(host.querySelector('[data-live-heard]').textContent).toBe('')
    // Voice off: the same reps go to the screen reader, in full.
    act(() => { button(host, 'Voice on').click() })
    const before = h.said.length
    play(clip.frames.slice(200), 2)
    expect(h.said.length).toBe(before)
    expect(host.querySelector('[data-live-heard]').textContent).toMatch(/^Rep \d: \d+\./)
    // The reps so far, as a list a screen reader can walk, each with its score in words.
    const items = host.querySelectorAll('.fc-live-list li')
    expect(items.length).toBe(Number(host.querySelector('.fc-live-reps b').textContent))
    expect(items[0].getAttribute('aria-label')).toMatch(/^Rep 1: \d+ out of 100\./)
    expect(host.querySelector('.fc-live-rep strong').textContent).toMatch(/Good form|Some to fix|Needs work/)
  })

  it('says when it has lost you mid-set, once, and on screen until you are back', async () => {
    const host = await openLive()
    startSet(host)
    play(clip.frames.slice(0, 120), 2)
    play(nobody(6, 2.5), 0)
    expect(host.querySelector('[data-live-track]')?.getAttribute('data-live-track')).toBe('out')
    expect(host.querySelector('[role="alert"]').textContent).toContain('cannot see you')
    play(nobody(8.5, 1), 0)
    expect(h.said.filter(s => s.includes('cannot see you'))).toHaveLength(1)
    play(clip.frames.slice(0, 60).map(f => ({ ...f, t: f.t + 10 })), 0)
    expect(host.querySelector('[data-live-track]')).toBeNull()
  })

  it('puts the focus on the button that matters next', async () => {
    const host = await openLive()
    expect(document.activeElement?.textContent.trim()).toBe('Start')
    startSet(host)
    expect(document.activeElement?.textContent.trim()).toBe('Finish set')
  })

  it('warns during a rep when the form breaks, and says a repeated fix only once', async () => {
    const swing = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2 + 25 * ph(t, 3), arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
    const host = await openLive()
    startSet(host)
    let warned = false
    for (let i = 0; i < swing.frames.length; i += 6) {
      play(swing.frames.slice(i, i + 6), 2)
      if (host.querySelector('[data-live-move="warn"]')?.textContent === 'Stand still.') warned = true
    }
    expect(warned).toBe(true)
    const set = h.said.slice(h.said.indexOf('Go. Curl.') + 1)
    expect(set.filter(s => s === 'Stand still.').length).toBeGreaterThanOrEqual(3)
    const fixes = set.filter(s => /^\d+\. /.test(s))
    expect(fixes).toEqual(['1. Stand still. Do not swing your body to move the weight.'])
    expect(set).toContain('2')
    expect(set).toContain('3')
  })
})

// Whose coach watches (lib/form/style.ts): the one picked for the AI Coach, unless another is
// picked here, kept on the device with the voice choices.
describe('Live coach per training style', () => {
  const pickStyle = (host, v) => act(() => {
    const sel = host.querySelector('#fc-live-style')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(sel, v)
    sel.dispatchEvent(new Event('change', { bubbles: true }))
  })

  it('follows the coach picked for the AI Coach, and says nothing extra without one', async () => {
    let host = await openLive()
    expect(host.querySelector('[data-live-style]').getAttribute('data-live-style')).toBe('none')
    expect(host.querySelector('#fc-live-style').value).toBe('none')
    act(() => { mounted.splice(0).forEach(r => r.unmount()) })
    useStore.setState({ S: { ...S(), coach: { profile: { style: 'calisthenics' } } } })
    host = await openLive()
    expect(host.querySelector('[data-live-style]').getAttribute('data-live-style')).toBe('calisthenics')
    expect(host.querySelector('#fc-live-style').selectedOptions[0].textContent).toBe('Calisthenics coach')
  })

  it('a coach picked here is kept on this device, and Form only turns the style off', async () => {
    useStore.setState({ S: { ...S(), coach: { profile: { style: 'strength' } } } })
    const host = await openLive()
    pickStyle(host, 'mobility')
    expect(host.querySelector('[data-live-style]').getAttribute('data-live-style')).toBe('mobility')
    expect(JSON.parse(localStorage.getItem('og_live_coach')).style).toBe('mobility')
    pickStyle(host, 'none')
    expect(host.querySelector('[data-live-style]').getAttribute('data-live-style')).toBe('none')
  })

  it('the bodybuilding coach tells a fast, clean set to slow down, rep by rep and at the end', async () => {
    localStorage.setItem('og_live_coach', JSON.stringify({ style: 'bodybuilding', detail: 'fixes' }))
    const host = await openLive()
    startSet(host)
    h.said.length = 0
    play(clip.frames, 2)
    const cue = 'Slow down on the way down: take about two seconds.'
    expect(h.said.some(s => s.endsWith(cue))).toBe(true)
    h.said.length = 0
    act(() => { button(host, 'Finish set').click() })
    await settle()
    expect(h.said.at(-1)).toMatch(/Main thing to work on: Slow down on the way down/)
  })
})
