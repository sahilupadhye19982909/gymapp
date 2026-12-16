import { describe, it, expect } from 'vitest'
import { cleanTune, cleanPatternTune, normaliseLimits, limitsOf, tunedPattern, patternOfRecord, offChecks, setLimit, resetLimits } from './limits.ts'
import { patternOf } from './patterns/index.ts'
import { analyse } from './engine.ts'
import { normaliseRecord } from './record.ts'
import { localReport } from './local-report.ts'
import { synthClip, ph } from './test-synth.js'

const arm = patternOf('arm')
const swing = arm.checks.find(c => c.id === 'torso-swing')        // '<=', warn 8, fail 15, deg
const bottom = arm.checks.find(c => c.id === 'rom-bottom')        // '>=', warn 150, fail 135, deg

describe('cleaning a tune', () => {
  it('keeps what differs from the built-in check, in bounds and in order', () => {
    expect(cleanTune(swing, { warn: 12, fail: 20 })).toEqual({ warn: 12, fail: 20 })
    expect(cleanTune(swing, { warn: 8, fail: 20 })).toEqual({ fail: 20 })       // warn is the built-in one
    expect(cleanTune(swing, { warn: 8, fail: 15 })).toBeNull()
    expect(cleanTune(swing, { off: true })).toEqual({ off: true })
    expect(cleanTune(swing, { off: 'yes', warn: 'x' })).toBeNull()
  })
  it('drops numbers out of bounds or out of order', () => {
    expect(cleanTune(swing, { warn: 500 })).toBeNull()                         // degrees end at 180
    expect(cleanTune(swing, { warn: 20, fail: 10 })).toBeNull()                // '<=': fail must be past warn
    expect(cleanTune(swing, { warn: 20 })).toBeNull()                          // 20 > the built-in fail 15
    expect(cleanTune(bottom, { warn: 140, fail: 120 })).toEqual({ warn: 140, fail: 120 })
    expect(cleanTune(bottom, { warn: 120, fail: 140 })).toBeNull()             // '>=': fail must be below warn
    expect(cleanTune(swing, { off: true, warn: 20, fail: 10 })).toEqual({ off: true })
  })
  it('never lets every check of a pattern be off, and ignores unknown checks and patterns', () => {
    const all = Object.fromEntries(arm.checks.map(c => [c.id, { off: true }]))
    expect(cleanPatternTune(arm, all)).toEqual({})
    expect(cleanPatternTune(arm, { ...all, 'torso-swing': { off: true, warn: 10 } })).toEqual({ 'torso-swing': { warn: 10 } })
    expect(cleanPatternTune(arm, { nope: { off: true }, 'torso-swing': { off: true } })).toEqual({ 'torso-swing': { off: true } })
    expect(normaliseLimits({ arm: { 'torso-swing': { warn: 10 } }, bogus: { x: { off: true } }, squat: {}, generic: { a: {} } }))
      .toEqual({ arm: { 'torso-swing': { warn: 10 } } })
    expect(normaliseLimits(null)).toEqual({})
    expect(limitsOf({ formLimits: { arm: { 'torso-swing': { off: true } } } }, 'arm')).toEqual({ 'torso-swing': { off: true } })
    expect(limitsOf({}, 'arm')).toEqual({})
    expect(limitsOf({ formLimits: { arm: {} } }, 'nope')).toEqual({})
  })
})

describe('a tuned pattern', () => {
  it('leaves switched-off checks out and moves the thresholds; the built-in pattern is not touched', () => {
    const p = tunedPattern(arm, { 'elbow-pinned': { off: true }, 'torso-swing': { warn: 12 } })
    expect(p.checks.map(c => c.id)).toEqual(['torso-swing', 'rom-top', 'rom-bottom'])
    expect(p.checks[0]).toMatchObject({ warn: 12, fail: 15 })
    expect(swing.warn).toBe(8)
    expect(arm.checks).toHaveLength(4)
    expect(tunedPattern(arm, {})).toBe(arm)
    expect(tunedPattern(arm, null)).toBe(arm)
  })
  it('is read back off a record', () => {
    const rec = { pattern: 'arm', tuned: { 'elbow-pinned': { off: true } } }
    expect(patternOfRecord(rec).checks.map(c => c.id)).not.toContain('elbow-pinned')
    expect(offChecks(rec).map(c => c.id)).toEqual(['elbow-pinned'])
    expect(offChecks({ pattern: 'arm' })).toEqual([])
  })
})

describe('editing the limits in the profile', () => {
  it('stores only what differs, per pattern, and removes the field when nothing is left', () => {
    const s = {}
    expect(setLimit(s, 'arm', 'torso-swing', { warn: 12 })).toBe(true)
    expect(s.formLimits).toEqual({ arm: { 'torso-swing': { warn: 12 } } })
    expect(setLimit(s, 'arm', 'torso-swing', { warn: 12 })).toBe(false)
    expect(setLimit(s, 'squat', 'depth', { off: true })).toBe(true)
    expect(setLimit(s, 'arm', 'torso-swing', { off: true })).toBe(true)
    expect(s.formLimits.arm).toEqual({ 'torso-swing': { off: true, warn: 12 } })
    expect(setLimit(s, 'arm', 'torso-swing', { off: false, warn: 8 })).toBe(true)
    expect(s.formLimits).toEqual({ squat: { depth: { off: true } } })
    expect(setLimit(s, 'arm', 'nope', { off: true })).toBe(false)
    expect(setLimit(s, 'nope', 'depth', { off: true })).toBe(false)
    expect(resetLimits(s, 'arm')).toBe(false)
    expect(resetLimits(s, 'squat')).toBe(true)
    expect('formLimits' in s).toBe(false)
  })
  it('will not switch off the last check that is on', () => {
    const s = {}
    for (const c of arm.checks.slice(0, -1)) setLimit(s, 'arm', c.id, { off: true })
    expect(setLimit(s, 'arm', 'rom-bottom', { off: true })).toBe(true)   // cleaned: the offs go
    expect(Object.values(limitsOf(s, 'arm')).some(x => x.off)).toBe(false)
  })
})

// A standing curl with body swing (see engine.test.js).
const swingy = () => synthClip({
  sec: 12.5,
  frame: t => { const p = ph(t, 3); return { knee: 178, lean: 2 + 25 * p, arm: 3, elbow: 172 - 130 * p } }
})

describe('scoring with your limits', () => {
  const clip = swingy()
  const plain = analyse({ clip, pattern: 'arm', heightCm: 175 })

  it('a check switched off is not measured, not scored, and named on the record', () => {
    const res = analyse({ clip, pattern: 'arm', heightCm: 175, limits: { 'torso-swing': { off: true } } })
    expect(plain.record.reps[0].r['torso-swing']).toBe(2)
    expect(res.record.reps[0].r['torso-swing']).toBeUndefined()
    expect(res.record.score).toBeGreaterThan(plain.record.score)
    expect(res.record.tuned).toEqual({ 'torso-swing': { off: true } })
    expect(plain.record.tuned).toBeUndefined()
    expect(localReport(res.record).faults.map(f => f.id)).not.toContain('torso-swing')
  })

  it('moved thresholds change the level, and the report holds the value to your limit', () => {
    const m = plain.record.reps[0].m['torso-swing']
    const res = analyse({ clip, pattern: 'arm', heightCm: 175, limits: { 'torso-swing': { warn: Math.ceil(m) - 1, fail: Math.ceil(m) + 5 } } })
    expect(res.record.reps[0].r['torso-swing']).toBe(1)
    const f = localReport(res.record).faults.find(x => x.id === 'torso-swing')
    expect(f.worst.target).toBe(Math.ceil(m) - 1)
  })

  it('the tune survives a save and a reload, cleaned', () => {
    const res = analyse({ clip, pattern: 'arm', heightCm: 175, limits: { 'torso-swing': { off: true } } })
    const back = normaliseRecord(JSON.parse(JSON.stringify({ ...res.record, tuned: { ...res.record.tuned, bogus: { off: true } } })))
    expect(back.tuned).toEqual({ 'torso-swing': { off: true } })
    expect(normaliseRecord({ ...res.record, tuned: 'x' }).tuned).toBeUndefined()
  })
})
