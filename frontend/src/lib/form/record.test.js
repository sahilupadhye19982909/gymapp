import { describe, it, expect } from 'vitest'
import { normaliseRecord, formCheckOf, withFormCheck, countFormChecks, MAX_REPS } from './record.ts'
import { analyse } from './engine.ts'
import { synthClip, ph } from './test-synth.js'

const good = () => analyse({ clip: synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * ph(t, 3) }) }), pattern: 'arm', heightCm: 175, at: 1700000000000 }).record

describe('normaliseRecord', () => {
  it('keeps an engine record as it is', () => {
    const r = good()
    expect(normaliseRecord(JSON.parse(JSON.stringify(r)))).toEqual(r)
  })
  it('fits in a few kilobytes', () => {
    expect(JSON.stringify(good()).length).toBeLessThan(6000)
  })
  it('refuses what is not a version 1 record of a known pattern', () => {
    expect(normaliseRecord(null)).toBeNull()
    expect(normaliseRecord([])).toBeNull()
    expect(normaliseRecord({ ...good(), v: 2 })).toBeNull()
    expect(normaliseRecord({ ...good(), pattern: 'bench-of-doom' })).toBeNull()
    expect(normaliseRecord({ ...good(), reps: [] })).toBeNull()
    expect(normaliseRecord({ ...good(), score: 'high' })).toBeNull()
  })
  it('clamps numbers and drops odd keys and levels', () => {
    const r = good()
    const raw = JSON.parse(JSON.stringify(r))
    raw.score = 1000
    raw.reps[0].m['<script>'] = 5
    raw.reps[0].m['elbow-pinned'] = 1e12
    raw.reps[0].r['torso-swing'] = 7
    raw.reps[0].phases.ecc = -3
    const n = normaliseRecord(raw)
    expect(n.score).toBe(100)
    expect(n.reps[0].m['<script>']).toBeUndefined()
    expect(n.reps[0].m['elbow-pinned']).toBe(10000)
    expect(n.reps[0].r['torso-swing']).toBeUndefined()
    expect(n.reps[0].phases.ecc).toBe(0)
  })
  it('bounds the number of reps', () => {
    const raw = good(); raw.reps = Array.from({ length: 500 }, () => raw.reps[0])
    expect(normaliseRecord(raw).reps).toHaveLength(MAX_REPS)
  })
  it('drops reps that are broken and keeps the rest', () => {
    const raw = good(); raw.reps.splice(1, 0, { score: 'x' }, null, { score: 5, t: [1, 2] })
    expect(normaliseRecord(raw).reps).toHaveLength(good().reps.length)
  })
})

describe('on a set row', () => {
  it('reads, writes and removes without touching the original row', () => {
    const row = { w: 20, r: 10, done: true }
    const rec = good()
    const withIt = withFormCheck(row, rec)
    expect(row.fc).toBeUndefined()
    expect(formCheckOf(withIt)).toEqual(rec)
    expect(withFormCheck(withIt, null).fc).toBeUndefined()
    expect(formCheckOf({ fc: 'junk' })).toBeNull()
  })
  it('counts the form checks of a workout', () => {
    const rec = good()
    expect(countFormChecks({ entries: [{ sets: [{ fc: rec }, {}] }, null, { sets: [{ fc: rec }] }] })).toBe(2)
    expect(countFormChecks(null)).toBe(0)
  })
})
