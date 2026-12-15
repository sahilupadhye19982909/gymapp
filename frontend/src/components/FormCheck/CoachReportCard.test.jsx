// @vitest-environment happy-dom
// The Coach's report on a saved form check: the button that asks (and says what is sent), the
// wait, the answer on the set, and the cases where there is nothing to ask. The Coach itself is a
// stub; the store, the card and the lookup of the set are real.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { synthClip, ph } from '../../lib/form/test-synth.js'
import { analyse } from '../../lib/form/engine.ts'

const h = vi.hoisted(() => ({ gate: { known: true, ok: true }, request: null, status: null }))
vi.mock('../../lib/use-coach-gate.js', () => ({ useCoachGate: () => h.gate }))
vi.mock('../../lib/coach-api.js', () => ({
  requestFormCheck: (...a) => h.request(...a), coachStatus: (...a) => h.status(...a), resolvePending: vi.fn(async () => ({})),
  jobErrorText: cls => 'job failed: ' + cls, isDeclined: e => e?.code === 'declined'
}))
vi.mock('../../lib/form/coach-report.js', async orig => {
  const m = await orig()
  return { ...m, askForReport: (a, d) => m.askForReport(a, { ...d, sleep: async () => {}, maxWait: 50, pollMs: 1 }) }
})

import { DEF, useStore } from '../../store/useStore.js'
import { _setLangState } from '../../lib/i18n-core.ts'
import CoachReportCard from './CoachReportCard.jsx'

const mounted = []
const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2 + 25 * ph(t, 3), arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
const fc = analyse({ clip, pattern: 'arm', heightCm: 175, at: 321 }).record
const report = { summary: 'A 61 for this set.', faults: [{ check: 'torso-swing', reps: [3, 4], why: 'Torso swung 21 degrees against 8.' }], fatigue: null, trend: null, cue: 'Ribs down.', drill: 'Wall curls.', load: 'drop', loadWhy: 'Fix the swing first.' }

function mount() {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(<CoachReportCard at={321} />))
  return host
}
const settle = async () => { for (let i = 0; i < 10; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const button = (host, text) => [...host.querySelectorAll('button')].find(b => b.textContent.includes(text))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  h.gate = { known: true, ok: true }
  h.request = vi.fn(async () => ({ job: { id: 'j1' } }))
  h.status = vi.fn(async () => ({ job: null, pending: { id: 'j1', kind: 'formcheck', ref: { at: 321 }, report } }))
  useStore.setState({ S: { ...structuredClone(DEF), workouts: [{ id: 'w1', d: '2026-10-08', entries: [{ id: '0294', sets: [{ w: 14, r: 10, rir: 2, done: true, fc }] }] }] }, user: null, config: null })
  _setLangState('en', null, null, null)
  document.body.innerHTML = ''
})
afterEach(() => { act(() => { mounted.splice(0).forEach(r => r.unmount()) }) })

describe('Coach report card', () => {
  it('says what is sent, asks, and keeps the answer on the set', async () => {
    const host = mount()
    expect(host.textContent).toContain('Never the video')
    act(() => { button(host, 'Ask the Coach for a report').click() })
    await settle()
    expect(h.request).toHaveBeenCalledTimes(1)
    const [brief, at] = h.request.mock.calls[0]
    expect(at).toBe(321)
    expect(brief.exercise.id).toBe('0294')
    expect(brief.set).toMatchObject({ w: 14, r: 10, rir: 2 })
    expect(JSON.stringify(brief)).not.toMatch(/landmark|"signal"/)
    expect(host.textContent).toContain('A 61 for this set.')
    expect(host.textContent).toContain('Lower the load next time')
    expect(host.textContent).toContain('Advice only')
    expect(useStore.getState().S.workouts[0].entries[0].sets[0].fc.report.cue).toBe('Ribs down.')
  })

  it('shows why there is no report when the job fails', async () => {
    h.status = vi.fn(async () => ({ job: null, pending: null, last: { id: 'j1', outcome: 'failed', errorClass: 'quota' } }))
    const host = mount()
    act(() => { button(host, 'Ask the Coach for a report').click() })
    await settle()
    expect(host.querySelector('[role="alert"]').textContent).toBe('job failed: quota')
    expect(useStore.getState().S.workouts[0].entries[0].sets[0].fc.report).toBeUndefined()
  })

  it('a refused request (not now at the consent question) is not an error to show', async () => {
    h.request = vi.fn(async () => { throw Object.assign(new Error('Okay, nothing was sent.'), { code: 'declined' }) })
    const host = mount()
    act(() => { button(host, 'Ask the Coach for a report').click() })
    await settle()
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })

  it('offers nothing where there is no Coach, and says so when form checks are switched off', () => {
    h.gate = { known: true, ok: false }
    expect(mount().textContent).toBe('')
    h.gate = { known: true, ok: true }
    useStore.setState({ S: { ...useStore.getState().S, coach: { ...(useStore.getState().S.coach || {}), share: { formchecks: false } } } })
    const host = mount()
    expect(host.textContent).toContain('switched off under What the Coach sees')
    expect(button(host, 'Ask the Coach')).toBeUndefined()
  })
})
