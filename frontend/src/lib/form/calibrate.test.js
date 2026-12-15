import { describe, it, expect } from 'vitest'
import { calibrate } from './calibrate.ts'
import { tracksOf } from './smooth.ts'
import { synthClip, K } from './test-synth.js'

const still = (p, sec = 3) => synthClip({ sec, frame: () => p, noise: 0 })

describe('calibrate', () => {
  it('reads the scale from a standing body: 6 px per cm', () => {
    const tr = tracksOf(still({ knee: 178, lean: 0, arm: 0, elbow: 175 }))
    const c = calibrate(tr, 175, 'R')
    expect(c.kind).toBe('height')
    expect(1 / (c.cmPerPx)).toBeGreaterThan(K * 0.93)
    expect(1 / (c.cmPerPx)).toBeLessThan(K * 1.07)
  })
  it('falls back to the body segments when the person is not upright', () => {
    const tr = tracksOf(still({ knee: 90, shank: 20, lean: 40, arm: 0, elbow: 175 }))
    const c = calibrate(tr, 175, 'R')
    expect(c.kind).toBe('estimated')
    expect(1 / c.cmPerPx).toBeGreaterThan(K * 0.85)
    expect(1 / c.cmPerPx).toBeLessThan(K * 1.15)
  })
  it('falls back to the torso for a clip from the waist up', () => {
    const clip = still({ knee: 178, lean: 0, arm: 0, elbow: 175 })
    for (const f of clip.frames) for (const k of [25, 26, 27, 28, 29, 30, 31, 32]) f.lm[k * 4 + 3] = 0.05
    const c = calibrate(tracksOf(clip), 175, 'R')
    expect(c.kind).toBe('estimated')
    expect(1 / c.cmPerPx).toBeGreaterThan(K * 0.85)
    expect(1 / c.cmPerPx).toBeLessThan(K * 1.15)
  })
  it('has no scale without a believable height', () => {
    const tr = tracksOf(still({ knee: 178 }))
    for (const h of [null, undefined, 0, 60, 400, NaN]) expect(calibrate(tr, h, 'R')).toEqual({ cmPerPx: null, kind: 'none' })
  })
})
