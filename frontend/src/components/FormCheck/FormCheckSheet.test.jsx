// @vitest-environment happy-dom
// The Form Check flow on screen: setup, tracking, the result, and saving the numbers with the set.
// The tracker and the video element are stubs (lib/form/run.test.js covers the pipeline with a
// synthetic clip); the store, the sheet and the engine are real.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { synthClip, ph } from '../../lib/form/test-synth.js'

const h = vi.hoisted(() => ({ support: { ok: true, why: null }, analyse: null, load: null }))
vi.mock('../../lib/pose/support.ts', () => ({ poseSupport: () => h.support }))
vi.mock('../../lib/pose/client.ts', () => ({ analyseVideo: (...a) => h.analyse(...a) }))
vi.mock('../../lib/form/run.js', async orig => ({ ...(await orig()), loadVideo: (...a) => h.load(...a) }))

import { DEF, useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { _setLangState } from '../../lib/i18n-core.ts'
import { bindUI } from '../ui.jsx'
import { formCheckSheet } from './FormCheckSheet.jsx'

bindUI(useUI)
const mounted = []
const S = () => useStore.getState().S
const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
const active = () => ({ id: 'live', d: '2026-10-28', start: 1, name: 'Arms', entries: [{ id: '0549', target: { sets: 2, reps: 8 }, sets: [{ w: 10, r: 8, done: true }, { w: 10, r: 8, done: false }] }] })

function renderTop(strict = false) {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  const el = sheet.render(() => useUI.getState().closeSheet(sheet.id))
  act(() => root.render(strict ? <React.StrictMode>{el}</React.StrictMode> : el))
  return host
}
const settle = async () => { for (let i = 0; i < 10; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
async function pick(host) {
  const input = host.querySelector('input[type="file"][capture]')
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'set.mov', { type: 'video/quicktime' })], configurable: true })
  act(() => { input.dispatchEvent(new Event('change', { bubbles: true })) })
  await settle()
}
const open = () => formCheckSheet({ at: { entry: 0, set: 0 }, exId: '0549', pattern: 'arm', title: 'Check form: Curl' })

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  globalThis.URL.createObjectURL = () => 'blob:t/1'
  globalThis.URL.revokeObjectURL = vi.fn()
  h.support = { ok: true, why: null }
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({ S: { ...structuredClone(DEF), active: active(), workouts: [] }, user: null, config: null })
  _setLangState('en', null, null, null)
  document.body.innerHTML = ''
  h.load = vi.fn(async () => ({ video: { duration: 12.5, videoWidth: 1080, videoHeight: 1920 }, url: 'blob:t/1' }))
  h.analyse = vi.fn(async (_v, o) => {
    o.onProgress?.(1, 2)
    return { preset: o.preset, model: 'full', width: clip.width, height: clip.height, durationSec: 12.5, frames: clip.frames.map(f => ({ ...f, lm: Float32Array.from(f.lm), ms: 5 })), loadMs: 1, wallMs: 1000 }
  })
})
afterEach(() => { act(() => { mounted.splice(0).forEach(r => r.unmount()) }) })

describe('Form Check sheet', () => {
  it('says so and offers nothing where the tracker cannot run', () => {
    h.support = { ok: false, why: 'simd' }
    open()
    const host = renderTop()
    expect(host.textContent).toContain('too old to run the form tracker')
    expect(host.querySelector('input[type="file"]')).toBeNull()
  })

  it('asks for a height once, hints the angle, and says the video stays on the phone', () => {
    open()
    const host = renderTop()
    expect(host.textContent).toContain('Film from the side')
    expect(host.querySelector('#fc-height')).not.toBeNull()
    expect(host.textContent).toContain('never uploaded or saved')
    expect(host.querySelector('input[type="file"][capture]').getAttribute('accept')).toBe('video/*')
  })

  it('does not ask again once the height is known, and keeps what was typed', async () => {
    open()
    let host = renderTop()
    const f = host.querySelector('#fc-height')
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, '180')
      f.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await pick(host)
    expect(S().heightCm).toBe(180)
    useUI.setState({ sheets: [] })
    document.body.innerHTML = ''
    open()
    host = renderTop()
    expect(host.querySelector('#fc-height')).toBeNull()
  })

  it('tracks the clip, shows the score and saves only the numbers with the set', async () => {
    useStore.setState({ S: { ...S(), heightCm: 175 } })
    open()
    const host = renderTop()
    await pick(host)
    expect(h.analyse.mock.calls[0][1]).toMatchObject({ preset: 'best' })
    expect(host.querySelector('.fc-score b')).not.toBeNull()
    const save = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Save to this set'))
    act(() => { save.click() })
    const fc = S().active.entries[0].sets[0].fc
    expect(fc.score).toBeGreaterThan(0)
    expect(fc.reps).toHaveLength(4)
    expect(JSON.stringify(fc)).not.toContain('blob:')
    expect(JSON.stringify(S().active)).not.toMatch(/landmark|"lm"/)
    expect(useUI.getState().toastMsg).toBe('Form check saved with this set')
    // stays open so the Coach can be asked, until Done
    expect(useUI.getState().sheets).toHaveLength(1)
    const done = [...host.querySelectorAll('button')].find(b => b.textContent === 'Done')
    act(() => { done.click() })
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('still finishes when React mounts, unmounts and remounts it (StrictMode in the dev server)', async () => {
    useStore.setState({ S: { ...S(), heightCm: 175 } })
    open()
    const host = renderTop(true)
    await pick(host)
    expect(h.analyse).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.fc-score b')).not.toBeNull()
  })

  it('explains a clip with no reps and lets you try again', async () => {
    h.analyse = vi.fn(async (_v, o) => ({ preset: o.preset, model: 'full', width: 1080, height: 1920, durationSec: 12.5, frames: clip.frames.map(f => ({ t: f.t, found: false, lm: new Float32Array(132), ms: 1 })), loadMs: 1, wallMs: 1 }))
    open()
    const host = renderTop()
    await pick(host)
    expect(host.querySelector('[role="alert"]').textContent).toContain('No one was found')
    expect(host.querySelector('input[type="file"][capture]')).not.toBeNull()
  })

  it('shows a clip the phone cannot read as such', async () => {
    h.load = vi.fn(async () => { throw new Error('unreadable') })
    open()
    const host = renderTop()
    await pick(host)
    expect(host.querySelector('[role="alert"]').textContent).toContain('could not read that video')
  })

  it('shows the real reason and where it failed when the tracker crashes', async () => {
    h.analyse = vi.fn(async () => { throw new Error('Failed to create WebGL canvas context') })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    open()
    const host = renderTop()
    await pick(host)
    const alert = host.querySelector('[role="alert"]').textContent
    expect(alert).toContain('could not run on this device')
    expect(alert).toContain('tracker: Failed to create WebGL canvas context')
  })
})
