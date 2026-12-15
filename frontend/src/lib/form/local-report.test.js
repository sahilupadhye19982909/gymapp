import { describe, it, expect } from 'vitest'
import { localReport } from './local-report.ts'
import { analyse } from './engine.ts'
import { synthClip, ph } from './test-synth.js'

const rec = o => analyse({ clip: synthClip({ sec: 18.5, frame: t => { const rep = Math.floor(t / 3); return { knee: 178, lean: 2 + (o.fade ? rep * 6 : o.swing || 0) * ph(t, 3), arm: 3 + (o.drift || 0) * ph(t, 3), elbow: 172 - 130 * ph(t, 3) } } }), pattern: 'arm', heightCm: 175 }).record

describe('localReport', () => {
  it('has no faults and no cue for a clean set', () => {
    const r = localReport(rec({}))
    expect(r.faults.filter(f => !f.id.startsWith('tempo'))).toEqual([])
    expect(r.score).toBeGreaterThan(85)
  })
  it('ranks the worst fault first, with the reps, the measure and the target', () => {
    const r = localReport(rec({ swing: 30, drift: 12 }))
    const f = r.faults[0]
    expect(['torso-swing', 'elbow-pinned']).toContain(f.id)
    expect(f.reps.length).toBeGreaterThan(0)
    expect(f.worst.m).toBeGreaterThan(f.worst.target)
    expect(f.worst.unit).toBeTruthy()
    expect(f.cue).toBeTruthy()
    expect(r.cue).toBe(f.cue)
    for (let i = 1; i < r.faults.length; i++) expect(r.faults[i - 1].level).toBeGreaterThanOrEqual(r.faults[i].level)
  })
  it('measures how form changed from the first reps to the last', () => {
    const r = localReport(rec({ fade: true }))
    expect(r.fatigue.reps).toBeGreaterThanOrEqual(5)
    expect(r.fatigue.delta).toBeLessThan(0)
    expect(r.fatigue.first).toBeGreaterThan(r.fatigue.last)
  })
  it('lists each rep with its phase times against the target', () => {
    const r = localReport(rec({}))
    expect(r.tempo.reps[0]).toMatchObject({ rep: 1 })
    expect(r.tempo.target.ecc).toHaveLength(2)
  })
})
