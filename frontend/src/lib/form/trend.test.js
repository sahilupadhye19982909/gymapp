import { describe, it, expect } from 'vitest'
import { trendOf, checkLevel } from './trend.ts'

const rec = (score, torso, pattern = 'arm') => ({
  v: 1, at: 0, pattern, model: 'full', view: 'side', viewOk: true, calib: 'height', fps: 30, score, universal: {},
  reps: [0, 1, 2].map(() => ({ score, t: [0, 1, 2], phases: { ecc: 1, hold: 0, con: 1, rest: 0 }, m: { 'torso-swing': 5 }, r: { 'torso-swing': torso } }))
})

describe('trendOf', () => {
  it('is null with nothing to compare', () => {
    expect(trendOf(rec(80, 0), [])).toBeNull()
    expect(trendOf(rec(80, 0), [rec(70, 0, 'squat')])).toBeNull()
  })
  it('compares with the mean and the last of the earlier ones', () => {
    const t = trendOf(rec(90, 0), [rec(70, 1), rec(80, 1)])
    expect(t.n).toBe(2)
    expect(t.scoreDelta).toBe(15)
    expect(t.lastDelta).toBe(10)
    expect(t.direction).toBe('up')
    expect(t.checks).toEqual([{ id: 'torso-swing', was: 1, now: 0, change: 'better' }])
  })
  it('sees a slide and calls a small move flat', () => {
    expect(trendOf(rec(60, 2), [rec(85, 0)]).direction).toBe('down')
    expect(trendOf(rec(60, 2), [rec(85, 0)]).checks[0].change).toBe('worse')
    expect(trendOf(rec(82, 0), [rec(84, 0)]).direction).toBe('flat')
  })
  it('reads a check level as the mean over reps', () => {
    expect(checkLevel(rec(80, 1), 'torso-swing')).toBe(1)
    expect(checkLevel(rec(80, 1), 'nope')).toBeNull()
  })
})
