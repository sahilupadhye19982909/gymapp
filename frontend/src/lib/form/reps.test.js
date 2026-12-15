import { describe, it, expect } from 'vitest'
import { zigzag, findReps } from './reps.ts'

const wave = (n, fps, f) => Array.from({ length: n }, (_, i) => f(i / fps))
const T = (n, fps) => Array.from({ length: n }, (_, i) => i / fps)
const OPTS = (n, fps, over = {}) => ({ workIs: 'min', minTravel: 30, fps, t: T(n, fps), firstPhase: 'con', ...over })

describe('zigzag', () => {
  it('finds turning points at least delta apart and ignores jitter', () => {
    const w = [0, 1, 0, 1, 10, 9, 10, 0, 1, 0]
    const z = zigzag(w, 5)
    expect(z.map(p => p.high)).toEqual([false, true, false])
    expect(z.map(p => p.i)).toEqual([0, 4, 7])
  })
  it('is empty for a flat line', () => {
    expect(zigzag([1, 1, 1, 1], 1)).toEqual([])
  })
})

describe('findReps', () => {
  const fps = 30
  // An elbow angle: 170 straight, 40 bent, one cycle every 3 s, 4 cycles.
  const sig = wave(fps * 12, fps, t => 105 + 65 * Math.cos((2 * Math.PI * t) / 3))
  it('counts the bends of a clean set', () => {
    const reps = findReps(sig, OPTS(sig.length, fps))
    expect(reps).toHaveLength(4)
    for (const r of reps) {
      expect(r.travel).toBeGreaterThan(120)
      expect(r.i0).toBeLessThan(r.iMid)
      expect(r.iMid).toBeLessThan(r.i1)
    }
  })
  it('splits a rep into out, hold and back that add up to roughly its length', () => {
    const [r] = findReps(sig, OPTS(sig.length, fps))
    const p = r.phases
    expect(p.con).toBeGreaterThan(0.9)
    expect(p.ecc).toBeGreaterThan(0.9)
    expect(Math.abs(p.con - p.ecc)).toBeLessThan(0.15)
    expect(p.con + p.hold + p.ecc + p.rest).toBeCloseTo(r.t1 - r.t0, 1)
  })
  it('gives the first part to the lowering when the pattern says so', () => {
    const slowOut = wave(fps * 6, fps, t => { const c = t % 3; return c < 2 ? 170 - 130 * (c / 2) : 40 + 130 * ((c - 2) / 1) })
    const [r] = findReps(slowOut, OPTS(slowOut.length, fps, { firstPhase: 'ecc' }))
    expect(r.phases.ecc).toBeGreaterThan(r.phases.con * 1.5)
  })
  it('drops a rep much shallower than the others', () => {
    const depth = [130, 130, 40, 130]
    const s = wave(fps * 12, fps, t => 170 - depth[Math.min(3, Math.floor(t / 3))] * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 3)))
    expect(findReps(s, OPTS(s.length, fps, { minTravel: 10 }))).toHaveLength(3)
  })
  it('works the other way round for a work end that is the high point', () => {
    const s = sig.map(x => 210 - x)
    expect(findReps(s, OPTS(s.length, fps, { workIs: 'max' }))).toHaveLength(4)
  })
  it('finds nothing in a flat or too-small movement', () => {
    expect(findReps(wave(100, fps, () => 150), OPTS(100, fps))).toEqual([])
    expect(findReps(wave(100, fps, t => 150 + 2 * Math.sin(t * 5)), OPTS(100, fps))).toEqual([])
  })
})
