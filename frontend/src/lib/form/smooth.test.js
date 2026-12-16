import { describe, it, expect } from 'vitest'
import { fillGaps, despike, tracksOf } from './smooth.ts'
import { series } from './signals.ts'
import { angleAt3 } from './geometry.ts'
import { LM } from '../pose/skeleton.ts'

const N = NaN

describe('fillGaps', () => {
  it('draws a straight line where the motion around the gap is not known', () => {
    expect(fillGaps([0, N, N, 3], 5)).toEqual([0, 1, 2, 3])
    expect(fillGaps([0, N, N, N, N, 5], 3).slice(1, 5).every(Number.isNaN)).toBe(true)   // too long: stays a gap
    expect(fillGaps([N, N, 2], 5).slice(0, 2).every(Number.isNaN)).toBe(true)              // nothing on the left
  })

  it('brings back a turn hidden in the gap, where a straight line would cut across it', () => {
    // A curl's elbow angle around the bottom: down 20 a sample, then up again; the turn is hidden.
    const truth = [100, 80, 60, 40, 30, 40, 60, 80, 100]
    const seen = [100, 80, 60, N, N, N, 60, 80, 100]
    const curve = fillGaps(seen, 5)
    const line = [60, 60, 60]
    const err = vals => vals.reduce((s, v, k) => s + Math.abs(v - truth[3 + k]), 0)
    expect(err(curve.slice(3, 6))).toBeLessThan(err(line))
    expect(Math.min(...curve.slice(3, 6))).toBeLessThan(60)
  })

  it('strays past the ends no further than the motion on either side allows', () => {
    // Rising 50 a sample into the gap, falling 52 out of it: a peak is real, but bounded.
    const out = fillGaps([0, 50, N, N, N, 52, 0], 5)
    for (const v of out.slice(2, 5)) { expect(v).toBeGreaterThanOrEqual(50 - 52); expect(v).toBeLessThanOrEqual(52 + 52) }
    // Still at both ends: it eases from one to the other and never goes past either.
    const ease = fillGaps([10, 10, N, N, N, 20, 20], 5).slice(2, 5)
    expect(ease.map(v => Math.round(v * 10) / 10)).toEqual([11.6, 15, 18.4])
    for (const v of ease) { expect(v).toBeGreaterThan(10); expect(v).toBeLessThan(20) }
  })
})

describe('despike', () => {
  it('takes out a one-frame jump away and back', () => {
    const a = [100, 101, 103, 260, 104, 105, 107]
    const out = despike(a, 20)
    expect(Number.isNaN(out[3])).toBe(true)
    expect(out.filter(Number.isNaN)).toHaveLength(1)
  })
  it('keeps a real fast move and a jump that stays', () => {
    const move = [100, 110, 140, 190, 240, 270, 280]
    expect(despike(move, 20)).toEqual(move)
    const step = [100, 101, 250, 251, 252, 253]
    expect(despike(step, 20)).toEqual(step)
  })
})

// A clip with one frame: the right arm bent 90° in 3D, but pointing at the camera, so in the
// picture the shoulder, elbow and wrist line up straight.
function bentTowardsCamera(n = 4) {
  const lm = new Float32Array(33 * 4), wl = new Float32Array(33 * 3)
  const put = (k, x, y, X, Y, Z) => { lm.set([x, y, 0, 0.99], k * 4); wl.set([X, Y, Z], k * 3) }
  for (let k = 0; k < 33; k++) put(k, 0.5, 0.5, 0, 0, 0)
  put(LM.RIGHT_SHOULDER, 0.5, 0.3, 0, -0.5, 0)
  put(LM.RIGHT_ELBOW, 0.5, 0.45, 0, -0.2, 0)
  put(LM.RIGHT_WRIST, 0.5, 0.6, 0, -0.2, -0.3)      // forward, towards the camera
  const frames = Array.from({ length: n }, (_, i) => ({ t: i / 30, found: true, lm, wl }))
  return { width: 1000, height: 1000, model: 'full', frames }
}

describe('joint angles in 3D', () => {
  it('angleAt3 measures the angle in space', () => {
    expect(angleAt3([1, 0, 0], [0, 0, 0], [0, 0, 1])).toBeCloseTo(90)
    expect(angleAt3([1, 0, 0], [0, 0, 0], [-1, 0, 0])).toBeCloseTo(180)
    expect(Number.isNaN(angleAt3([0, 0, 0], [0, 0, 0], [1, 0, 0]))).toBe(true)
  })
  it('the tracks carry the world landmarks, and an angle reads them only when asked', () => {
    const tr = tracksOf(bentTowardsCamera())
    expect(tr.w).not.toBeNull()
    const ctx = { tr, side: 'R', dir: 1, cm: null }
    expect(series(ctx, 'elbowAngle')[0]).toBeCloseTo(180, 0)               // the picture: straight
    expect(series({ ...ctx, in3d: true }, 'elbowAngle')[0]).toBeCloseTo(90, 0)   // in space: bent
  })
  it('a clip without world landmarks keeps the picture angles', () => {
    const clip = bentTowardsCamera()
    clip.frames = clip.frames.map(({ wl, ...f }) => f)
    const tr = tracksOf(clip)
    expect(tr.w).toBeNull()
    expect(series({ tr, side: 'R', dir: 1, cm: null, in3d: true }, 'elbowAngle')[0]).toBeCloseTo(180, 0)
  })
})
