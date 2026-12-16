import { describe, it, expect } from 'vitest'
import { LiveCoach, repFault, repWords, LIVE_MAX_SEC } from './live-coach.ts'
import { framingOf, FramingWatch, frameView } from './framing.ts'
import { analyse } from './engine.ts'
import { synthClip, ph } from './test-synth.js'

// A standing curl, 4 reps of 3 s; `swing` adds body swing (see engine.test.js).
const curl = (swing = 0, sec = 12.5) => synthClip({
  sec, frame: t => { const p = ph(t, 3); return { knee: 178, lean: 2 + swing * p, arm: 3, elbow: 172 - 130 * p } }
})

// The camera, one frame at a time, the coach asked after each.
function live(clip, opts = {}) {
  const coach = new LiveCoach({ pattern: 'arm', width: clip.width, height: clip.height, model: 'full', heightCm: 175, ...opts })
  const told = []
  for (const f of clip.frames) {
    coach.push(f)
    for (const r of coach.update(1)) told.push({ ...r, at: f.t })
  }
  return { coach, told }
}

describe('LiveCoach', () => {
  it('announces each rep once, soon after it ends, and the final record matches a filmed clip', () => {
    const clip = curl()
    const { coach, told } = live(clip)
    // Reps end at 3, 6, 9 and 12 s; the clip stops at 12.5 s, before the last one has settled,
    // so it is in the final record but was not announced.
    expect(told.map(r => [r.n, r.at])).toEqual([[1, 3.5], [2, 6.5], [3, 9.5]])
    const done = coach.finish(1)
    expect(done.ok).toBe(true)
    expect(done.record.live).toBe(true)
    const filmed = analyse({ clip, pattern: 'arm', heightCm: 175, at: 1 })
    expect(done.record.reps.map(r => r.score)).toEqual(filmed.record.reps.map(r => r.score))
    expect(done.record.score).toBe(filmed.record.score)
    // Each rep is told within a second and a half of its end.
    for (const r of told) {
      const end = done.record.reps[r.n - 1].t[2]
      expect(r.at).toBeGreaterThanOrEqual(end)
      expect(r.at - end).toBeLessThan(1.5)
    }
    // A clean set: high scores, nothing to fix.
    for (const r of told) { expect(r.score).toBeGreaterThanOrEqual(85); expect(r.fault).toBeNull() }
  })

  it('names the fault that cost a rep the most', () => {
    const { told } = live(curl(25))
    expect(told.length).toBeGreaterThan(0)
    expect(told[0].fault).toMatchObject({ id: 'torso-swing', level: 2 })
    expect(told[0].score).toBeLessThan(80)
  })

  it('follows your limits: a switched-off check is never the cue', () => {
    const { told } = live(curl(25), { limits: { 'torso-swing': { off: true } } })
    for (const r of told) expect(r.fault?.id).not.toBe('torso-swing')
  })

  it('ignores frames out of order and stops taking frames at the time limit', () => {
    const coach = new LiveCoach({ pattern: 'arm', width: 100, height: 100, model: 'lite' })
    const f = t => ({ t, found: false, lm: new Float32Array(132) })
    coach.push(f(1)); coach.push(f(0.5)); coach.push(f(1))
    expect(coach.frames).toHaveLength(1)
    coach.push(f(LIVE_MAX_SEC + 1))
    expect(coach.frames).toHaveLength(1)
    expect(coach.update(0, true)).toEqual([])
  })

  it('words a rep for the screen and the voice', () => {
    const tr = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i])
    expect(repWords({ n: 3, score: 91, fault: null }, tr)).toBe('Rep 3: 91. Good.')
    expect(repWords({ n: 2, score: 60, fault: { id: 'x', name: 'X', cue: 'Stand still.', level: 2 } }, tr)).toBe('Rep 2: 60. Stand still.')
  })

  it('repFault picks the costliest check and reads a slow tempo as slow', () => {
    const rec = analyse({ clip: curl(25), pattern: 'arm', heightCm: 175 }).record
    expect(repFault(rec, 0).id).toBe('torso-swing')
    expect(repFault(rec, 99)).toBeNull()
    const slow = { ...rec, reps: [{ ...rec.reps[0], r: { 'tempo-ecc': 2 }, m: { 'tempo-ecc': 9 } }] }
    expect(repFault(slow, 0).cue).toMatch(/Do not crawl/)
  })
})

describe('framing', () => {
  const frame = curl().frames[0]
  const W = curl().width, H = curl().height

  it('a side-on figure with the whole body in frame is ready for a curl', () => {
    expect(frameView(frame.lm, W, H)).toBe('side')
    const f = framingOf(true, frame.lm, W, H, 'arm')
    expect(f).toEqual({ ok: true, issue: null, view: 'side' })
  })

  it('says what is wrong', () => {
    expect(framingOf(false, frame.lm, W, H, 'arm').issue).toBe('no-person')
    const cut = Float32Array.from(frame.lm)
    for (const k of [27, 28]) cut[k * 4 + 1] = 1.2          // ankles below the frame
    expect(framingOf(true, cut, W, H, 'arm').issue).toBe('not-whole')
    const small = Float32Array.from(frame.lm)
    for (let k = 0; k < 33; k++) small[k * 4 + 1] = 0.5 + (small[k * 4 + 1] - 0.5) * 0.3
    expect(framingOf(true, small, W, H, 'arm').issue).toBe('too-far')
    const front = Float32Array.from(frame.lm)
    front[11 * 4] = 0.35; front[12 * 4] = 0.65               // shoulders wide apart: facing the camera
    expect(framingOf(true, front, W, H, 'arm').issue).toBe('angle')
  })

  it('is ready after a second of good frames, and an odd frame does not flicker the message', () => {
    const w = new FramingWatch(1)
    const good = { ok: true, issue: null, view: 'side' }, far = { ok: false, issue: 'too-far', view: 'side' }
    expect(w.see(0, far)).toEqual({ ready: false, issue: 'too-far' })
    expect(w.see(0.1, good).ready).toBe(false)
    expect(w.see(0.6, good).ready).toBe(false)
    expect(w.see(1.2, good)).toEqual({ ready: true, issue: null })
    expect(w.see(1.3, far).ready).toBe(false)
  })
})
