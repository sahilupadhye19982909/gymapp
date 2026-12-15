import { describe, it, expect, vi } from 'vitest'
import { askForReport, briefFor, reportInFlight } from './coach-report.js'
import { analyse } from './engine.ts'
import { synthClip, ph } from './test-synth.js'
import { setReportByAt, locateCheck } from './flow.js'
import { normaliseRecord } from './record.ts'

const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2 + 25 * ph(t, 3), arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
const res = analyse({ clip, pattern: 'arm', heightCm: 175, at: 777 })
const state = () => ({
  unit: 'kg', active: null,
  workouts: [
    { id: 'w0', d: '2026-10-01', entries: [{ id: '0294', sets: [{ w: 12, r: 8, done: true, fc: { ...analyse({ clip, pattern: 'arm', heightCm: 175, at: 100 }).record } }] }] },
    { id: 'w1', d: '2026-10-08', entries: [{ id: '0294', sets: [{ w: 14, r: 10, rir: 2, done: true, fc: res.record }] }] }
  ]
})
const report = { summary: 'A 70.', faults: [], fatigue: null, trend: null, cue: 'Ribs down.', drill: '', load: 'keep', loadWhy: null }

describe('the brief for a saved check', () => {
  it('is read from the set as it is now, with the earlier checks for the trend', () => {
    const b = briefFor(state(), 777, 'Dumbbell curl')
    expect(b.exercise).toMatchObject({ id: '0294', name: 'Dumbbell curl' })
    expect(b.set).toEqual({ unit: 'kg', w: 14, r: 10, rir: 2 })
    expect(b.trend.n).toBe(1)
    expect(briefFor(state(), 1, 'x')).toBeNull()
  })
})

describe('asking for a report', () => {
  const deps = (over = {}) => ({
    request: vi.fn(async () => ({ job: { id: 'j1' } })), resolve: vi.fn(async () => ({})), apply: vi.fn(() => true), sleep: async () => {},
    status: vi.fn(async () => ({ job: null, pending: { id: 'j1', kind: 'formcheck', ref: { at: 777 }, report } })), ...over
  })
  it('waits for the answer, puts it on the set and settles the pending slot', async () => {
    const d = deps({ status: vi.fn().mockResolvedValueOnce({ job: { id: 'j1' }, pending: null }).mockResolvedValue({ job: null, pending: { id: 'j1', kind: 'formcheck', ref: { at: 777 }, report } }) })
    const r = await askForReport({ brief: { score: 70 }, at: 777 }, d)
    expect(r.ok).toBe(true)
    expect(d.request).toHaveBeenCalledWith({ score: 70 }, 777)
    expect(d.apply).toHaveBeenCalledWith(777, expect.objectContaining({ cue: 'Ribs down.', at: expect.any(Number) }))
    expect(d.resolve).toHaveBeenCalledWith({ id: 'j1', accepted: ['formcheck'] })
    expect(reportInFlight(777)).toBeNull()
  })
  it('ignores a proposal that is not this check’s', async () => {
    const d = deps({ maxWait: 5, pollMs: 1, status: async () => ({ job: null, pending: { id: 'j9', kind: 'formcheck', ref: { at: 5 }, report } }) })
    const r = await askForReport({ brief: {}, at: 777 }, d)
    expect(r).toEqual({ ok: false, errorClass: 'timeout' })
    expect(d.apply).not.toHaveBeenCalled()
  })
  it('reports a failed job with its class', async () => {
    const d = deps({ status: async () => ({ job: null, pending: null, last: { id: 'j1', outcome: 'failed', errorClass: 'quota' }, lastError: { detail: 'limit' } }) })
    expect(await askForReport({ brief: {}, at: 777 }, d)).toEqual({ ok: false, errorClass: 'quota', detail: 'limit' })
  })
  it('asking twice for the same check shares one request', async () => {
    const d = deps()
    const [a, b] = await Promise.all([askForReport({ brief: {}, at: 777 }, d), askForReport({ brief: {}, at: 777 }, d)])
    expect(a).toEqual(b)
    expect(d.request).toHaveBeenCalledTimes(1)
  })
  it('a request that is refused (not signed in, cap, declined) rejects for the caller to explain', async () => {
    const d = deps({ request: async () => { throw Object.assign(new Error('no'), { code: 'cap' }) } })
    await expect(askForReport({ brief: {}, at: 777 }, d)).rejects.toThrow('no')
    expect(reportInFlight(777)).toBeNull()
  })
})

describe('the report lands on the right set', () => {
  it('in a saved workout, found by the check’s time', () => {
    const S = state()
    expect(setReportByAt(S, 777, { ...report, at: 5 })).toBe(true)
    expect(normaliseRecord(S.workouts[1].entries[0].sets[0].fc).report.cue).toBe('Ribs down.')
    expect(S.workouts[1]._ts).toBeGreaterThan(0)   // stamped like any edit of a saved workout
    expect(locateCheck(S, 777).w.id).toBe('w1')
  })
  it('in the session in progress, and not at all when the set is gone', () => {
    const S = { ...state(), active: { id: 'a', entries: [{ id: '0294', sets: [{ w: 1, r: 1, fc: { ...res.record, at: 888 } }] }] } }
    expect(setReportByAt(S, 888, { ...report, at: 5 })).toBe(true)
    expect(S.active.entries[0].sets[0].fc.report.load).toBe('keep')
    expect(setReportByAt(S, 4242, report)).toBe(false)
  })
  it('a hostile report in a backup is cut down on the way out of storage', () => {
    const rec = normaliseRecord({ ...res.record, report: { summary: 'x'.repeat(5000), cue: 'c', load: 'add all the weight', faults: [] } })
    expect(rec.report).toBeUndefined()
    const ok = normaliseRecord({ ...res.record, report: { ...report, summary: 'x'.repeat(5000), faults: [{ check: 'Bad!', why: 'x' }, { check: 'torso-swing', reps: [1, 'a', 999], why: 'w' }] } })
    expect(ok.report.summary.length).toBe(700)
    expect(ok.report.faults).toEqual([{ check: 'torso-swing', reps: [1], why: 'w' }])
  })
})
