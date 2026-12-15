import { describe, it, expect } from 'vitest'
import { briefOf, SAFETY_CHECKS } from './coach-brief.js'
import { analyse } from './engine.ts'
import { synthClip, ph } from './test-synth.js'

const rec = (swing = 0, at = 1) => {
  const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2 + swing * ph(t, 3), arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
  const r = analyse({ clip, pattern: 'arm', heightCm: 175, at })
  if (!r.ok) throw new Error(r.reason)
  return r.record
}

describe('briefOf', () => {
  const ex = { id: '0549', name: 'Dumbbell curl' }
  it('carries only numbers and names: no video, no landmarks, no signal', () => {
    const b = briefOf({ record: rec(), exercise: ex, set: { w: 12, r: 8, rir: 2 }, unit: 'kg' })
    expect(b.exercise).toMatchObject({ id: '0549', pattern: 'arm' })
    expect(b.set).toEqual({ unit: 'kg', w: 12, r: 8, rir: 2 })
    expect(b.reps).toHaveLength(4)
    const text = JSON.stringify(b)
    expect(text).not.toMatch(/landmark|"lm"|"signal"|blob:/)
    expect(text.length).toBeLessThan(4000)
  })
  it('leaves out effort that was not logged instead of sending a zero', () => {
    const b = briefOf({ record: rec(), exercise: ex, set: { w: 12, r: 8 } })
    expect('rir' in b.set).toBe(false)
    expect('rpe' in b.set).toBe(false)
  })
  it('ranks faults from the app’s own report, with a trend against earlier checks', () => {
    const earlier = [rec(0, 0)]
    const b = briefOf({ record: rec(25, 2), exercise: ex, earlier })
    expect(b.faults.length).toBeGreaterThan(0)
    expect(b.faults[0].level).toBeGreaterThanOrEqual(b.faults[b.faults.length - 1].level)
    expect(b.trend).toMatchObject({ n: 1 })
  })
  it('flags only failed back checks as safety', () => {
    expect(SAFETY_CHECKS).toEqual(['back-round', 'back-arch'])
    expect(briefOf({ record: rec(), exercise: ex }).faults.some(f => f.safety)).toBe(false)
  })
})
