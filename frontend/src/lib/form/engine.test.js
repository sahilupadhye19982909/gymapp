import { describe, it, expect } from 'vitest'
import { analyse } from './engine.ts'
import { synthClip, ph } from './test-synth.js'
import { PATTERNS } from './patterns/index.ts'

const run = (clip, pattern, height = 175) => analyse({ clip, pattern, heightCm: height })
const level = (res, id, rep = 0) => res.record.reps[rep].r[id]

// A standing curl: 4 reps, 3 s each. Options inject a fault.
const curl = (o = {}) => synthClip({
  sec: 12.5,
  frame: t => {
    const p = ph(t, 3)
    return { knee: 178, lean: 2 + (o.swing || 0) * p, arm: 3 + (o.drift || 0) * p, elbow: 172 - (o.depth ?? 130) * p }
  }
})

describe('curl (arm) on a synthetic clip', () => {
  it('counts the reps and scores a clean set high', () => {
    const res = run(curl(), 'arm')
    expect(res.ok).toBe(true)
    expect(res.record.reps).toHaveLength(4)
    expect(res.record.score).toBeGreaterThanOrEqual(90)
    expect(res.record.view).toBe('side')
    expect(res.record.viewOk).toBe(true)
    expect(res.record.calib).toBe('height')
    for (const k of Object.keys(res.record.reps[0].r)) expect(res.record.reps[0].r[k]).toBe(0)
  })
  it('flags body swing and nothing else', () => {
    const res = run(curl({ swing: 25 }), 'arm')
    expect(level(res, 'torso-swing')).toBe(2)
    expect(level(res, 'elbow-pinned')).toBe(0)
    expect(level(res, 'rom-top')).toBe(0)
    expect(res.record.score).toBeLessThan(80)
  })
  it('flags an elbow that drifts forward, in centimetres', () => {
    const res = run(curl({ drift: 30 }), 'arm')
    expect(level(res, 'elbow-pinned')).toBe(2)
    expect(res.record.reps[0].m['elbow-pinned']).toBeGreaterThan(10)
    expect(level(res, 'torso-swing')).toBe(0)
  })
  it('flags a short range at the top', () => {
    const res = run(curl({ depth: 70 }), 'arm') // bends only to 102 degrees
    expect(level(res, 'rom-top')).toBe(2)
    expect(level(res, 'rom-bottom')).toBe(0)
  })
  it('leaves out the centimetre checks without a height, and keeps the angle checks', () => {
    const res = run(curl({ swing: 25 }), 'arm', null)
    expect(res.record.calib).toBe('none')
    expect(res.record.reps[0].r['elbow-pinned']).toBeUndefined()
    expect(level(res, 'torso-swing')).toBe(2)
  })
  it('times the phases against the target tempo', () => {
    const slowDown = synthClip({ sec: 12.5, frame: t => { const c = t % 3; const p = c < 0.75 ? ph(c, 1.5) : 0.5 + 0.5 * Math.cos(Math.PI * ((c - 0.75) / 2.25)); return { knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * p } } })
    const res = run(slowDown, 'arm')
    expect(res.ok).toBe(true)
    expect(res.record.reps[0].phases.con).toBeLessThan(res.record.reps[0].phases.ecc)
  })
  it('sees form fade across the set', () => {
    const fading = synthClip({ sec: 18.5, frame: t => { const rep = Math.floor(t / 3); return { knee: 178, lean: 2 + rep * 6 * ph(t, 3), arm: 3, elbow: 172 - 130 * ph(t, 3) } } })
    const res = run(fading, 'arm')
    expect(res.record.reps.length).toBeGreaterThanOrEqual(5)
    const sc = res.record.reps.map(r => r.score)
    expect(sc[0]).toBeGreaterThan(sc[sc.length - 1])
    expect(res.record.universal.dropoff.r).toBeGreaterThan(0)
  })
})

describe('squat on a synthetic clip', () => {
  const squat = (o = {}) => synthClip({
    sec: 12.5,
    frame: t => {
      const p = ph(t, 3.5)
      const knee = 175 - (o.depth ?? 120) * p
      return { knee, shank: 5 + 25 * p, lean: 10 + 35 * p, arm: 0, elbow: 175, heel: (o.heel || 0) * p, dx: 0 }
    }
  })
  it('passes a deep, clean squat', () => {
    const res = run(squat(), 'squat')
    expect(res.ok).toBe(true)
    expect(res.record.reps.length).toBe(3)
    expect(level(res, 'depth')).toBe(0)
    expect(level(res, 'heel-lift')).toBe(0)
  })
  it('flags a shallow squat', () => {
    const res = run(squat({ depth: 70 }), 'squat')
    expect(level(res, 'depth')).toBeGreaterThan(0)
  })
  it('flags heels that come off the floor', () => {
    const res = run(squat({ heel: 4 }), 'squat')
    expect(level(res, 'heel-lift')).toBe(2)
  })
})

describe('row (hpull) on a synthetic clip', () => {
  const row = (o = {}) => synthClip({
    sec: 12.5,
    frame: t => {
      const p = ph(t, 3)
      return { knee: 160, shank: 12, lean: 60 + (o.swing || 0) * p, arm: -50 * p, elbow: 170 - 110 * p }
    }
  })
  it('passes a still-torso row', () => {
    const res = run(row(), 'hpull')
    expect(res.ok).toBe(true)
    expect(level(res, 'torso-still')).toBe(0)
    expect(level(res, 'squeeze')).toBe(0)
  })
  it('flags a torso that swings up to help', () => {
    const res = run(row({ swing: 30 }), 'hpull')
    expect(level(res, 'torso-still')).toBe(2)
  })
})

describe('hinge on a synthetic clip', () => {
  const hinge = synthClip({ sec: 12.5, frame: t => { const p = ph(t, 3.5); return { knee: 165, shank: 6, lean: 5 + 70 * p, arm: 0, elbow: 175 } } })
  it('finds the reps of a hip hinge', () => {
    const res = run(hinge, 'hinge')
    expect(res.ok).toBe(true)
    expect(res.record.reps.length).toBe(3)
    expect(res.record.reps[0].phases.ecc).toBeGreaterThan(0.5)
    expect(res.record.reps[0].phases.con).toBeGreaterThan(0.5)
  })
})

describe('failure modes', () => {
  it('says so when there is no person', () => {
    const clip = curl(); clip.frames.forEach(f => { f.found = false })
    expect(run(clip, 'arm')).toMatchObject({ ok: false, reason: 'no-person' })
  })
  it('says so for a clip that is too short', () => {
    const clip = curl(); clip.frames = clip.frames.slice(0, 5)
    expect(run(clip, 'arm')).toMatchObject({ ok: false, reason: 'too-short' })
  })
  it('says so when nobody moves', () => {
    const still = synthClip({ sec: 5, frame: () => ({ knee: 178, lean: 2, arm: 3, elbow: 172 }) })
    expect(run(still, 'arm')).toMatchObject({ ok: false, reason: 'no-reps' })
  })
  it('warns when the camera angle is not the best one', () => {
    const clip = curl()
    // Spread the shoulders as a front camera would see them.
    clip.frames.forEach(f => { f.lm[11 * 4] -= 0.22 })
    const res = run(clip, 'arm')
    expect(res.record.view).not.toBe('side')
    expect(res.record.viewOk).toBe(res.record.view === '45')
  })
})

describe('the patterns as data', () => {
  for (const [id, p] of Object.entries(PATTERNS)) {
    it(`${id}: weights add up to 80 (or none), ids are unique`, () => {
      const w = p.checks.reduce((s, c) => s + c.weight, 0)
      if (p.checks.length) expect(w).toBe(80)
      expect(new Set(p.checks.map(c => c.id)).size).toBe(p.checks.length)
      for (const c of p.checks) expect(c.fail === c.warn).toBe(false)
    })
  }
  it('every check threshold goes the way its operator says', () => {
    for (const p of Object.values(PATTERNS)) for (const c of p.checks) {
      if (c.op === '<=') expect(c.fail, `${p.id}.${c.id}`).toBeGreaterThan(c.warn)
      else expect(c.fail, `${p.id}.${c.id}`).toBeLessThan(c.warn)
    }
  })
})

describe('a real recorded clip', () => {
  it('finds the curl, sees the side view and measures the centimetre checks from the torso', async () => {
    const { readFileSync } = await import('node:fs')
    const clip = JSON.parse(readFileSync(new URL('./fixtures/dumbbell-curl-side.landmarks.json', import.meta.url), 'utf8'))
    const res = run(clip, 'arm')
    expect(res.ok).toBe(true)
    expect(res.record.reps).toHaveLength(1)
    expect(res.record.view).toBe('side')
    expect(res.record.calib).toBe('estimated')
    expect(res.record.reps[0].m['rom-top']).toBeLessThan(45)
    expect(res.record.reps[0].m['rom-bottom']).toBeGreaterThan(150)
    expect(res.record.reps[0].r['elbow-pinned']).toBeDefined()
    expect(res.record.score).toBeGreaterThan(55)
  })
})
