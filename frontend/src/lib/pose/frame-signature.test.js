import { describe, it, expect } from 'vitest'
import { grayOf, sigDiff, isBlank, StillGate, SIG } from './frame-signature.ts'
import { readSpeed, noteSpeed, noteGpu, tryGpu, autoClipPreset, liveModel, runSpeed, SPEED_KEY } from './device-speed.ts'

const flat = v => new Float32Array(SIG * SIG).fill(v)
const noisy = (seed, amp = 60) => { let x = seed; return Float32Array.from({ length: SIG * SIG }, () => { x = (x * 9301 + 49297) % 233280; return 100 + amp * (x / 233280 - 0.5) }) }

describe('frame signatures', () => {
  it('turns RGBA into grey and compares two pictures', () => {
    expect([...grayOf([255, 255, 255, 255, 0, 0, 0, 255])].map(Math.round)).toEqual([255, 0])
    expect(sigDiff(flat(10), flat(13))).toBeCloseTo(3)
    expect(sigDiff(flat(10), null)).toBe(Infinity)
  })
  it('calls a flat picture blank and a real one not', () => {
    expect(isBlank(flat(0))).toBe(true)
    expect(isBlank(flat(128))).toBe(true)
    expect(isBlank(noisy(1))).toBe(false)
    expect(isBlank(null)).toBe(false)
  })
})

describe('StillGate', () => {
  it('skips at most two near-identical frames in a row, only after a person was found', () => {
    const g = new StillGate()
    const a = noisy(1)
    expect(g.look(a, false)).toBe(true)
    expect(g.look(a, false)).toBe(true)        // nobody found last time: look again
    expect(g.look(a, true)).toBe(false)
    expect(g.look(a, true)).toBe(false)
    expect(g.look(a, true)).toBe(true)         // two skipped: look now
    expect(g.look(noisy(99), true)).toBe(true) // it moved
    expect(g.skipped).toBe(2)
  })
  it('looks at every frame without signatures', () => {
    const g = new StillGate()
    expect(g.look(null, true)).toBe(true)
    expect(g.look(null, true)).toBe(true)
  })
})

const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }

describe('device speed', () => {
  it('averages runs per model and remembers the GPU', () => {
    const s = mem()
    expect(readSpeed(s)).toEqual({})
    noteSpeed('full', 100, s)
    expect(readSpeed(s).full).toEqual({ ms: 100, runs: 1 })
    noteSpeed('full', 50, s)
    expect(readSpeed(s).full).toEqual({ ms: 80, runs: 2 })
    noteSpeed('full', NaN, s)
    expect(readSpeed(s).full.runs).toBe(2)
    expect(tryGpu(readSpeed(s))).toBe(true)
    noteGpu(false, s)
    expect(tryGpu(readSpeed(s))).toBe(false)
    s.setItem(SPEED_KEY, '{bad json')
    expect(readSpeed(s)).toEqual({})
  })
  it('Auto picks the model the device keeps up with', () => {
    expect(autoClipPreset({})).toBe('best')
    expect(autoClipPreset({ full: { ms: 60, runs: 3 } })).toBe('best')
    expect(autoClipPreset({ full: { ms: 200, runs: 3 } })).toBe('faster')
    expect(liveModel({})).toBe('lite')
    expect(liveModel({ full: { ms: 30, runs: 2 } })).toBe('full')
    expect(liveModel({ full: { ms: 90, runs: 2 } })).toBe('lite')
    expect(liveModel({ lite: { ms: 12, runs: 2 } })).toBe('full')
    expect(liveModel({ lite: { ms: 40, runs: 2 } })).toBe('lite')
  })
  it('reads a run by its median after the warm-up', () => {
    expect(runSpeed([500, 400, 300, 20, 22, 21, 25])).toBe(21.5)
    expect(runSpeed([])).toBeNull()
    expect(runSpeed([30, 40])).toBe(35)
  })
})
