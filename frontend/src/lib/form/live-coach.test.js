import { describe, it, expect } from 'vitest'
import { LiveCoach, repFault, repWords, repDone, movementOf, Preroll, TrackingWatch, LIVE_MAX_SEC, AUTO_END_SEC, SLOW_FPS } from './live-coach.ts'
import { framingOf, FramingWatch, frameView, inView } from './framing.ts'
import { analyse } from './engine.ts'
import { synthClip, ph } from './test-synth.js'

// A standing curl, 4 reps of 3 s; `swing` adds body swing (see engine.test.js).
const curl = (swing = 0, sec = 12.5) => synthClip({
  sec, frame: t => { const p = ph(t, 3); return { knee: 178, lean: 2 + swing * p, arm: 3, elbow: 172 - 130 * p } }
})

// The camera, one frame at a time, the coach asked after each. `seen(f)`: the body is wholly in the picture.
function live(clip, opts = {}, seen = () => true) {
  const coach = new LiveCoach({ pattern: 'arm', width: clip.width, height: clip.height, model: 'full', heightCm: 175, ...opts })
  const told = []
  let due = null
  for (const f of clip.frames) {
    coach.push(f, seen(f))
    for (const r of coach.update(1)) told.push({ ...r, at: f.t })
    if (due == null && coach.endDue) due = f.t
  }
  return { coach, told, due }
}
const curlAt = t => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * ph(t, 3) })
// Four curls (they end at 3, 6, 9 and 12 s), then `after(t)` until `sec`.
const setThen = (after, sec) => synthClip({ sec, frame: t => (t < 12 ? curlAt(t) : after(t)) })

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

  it('words a rep for the screen and the voice, saying as much as was asked', () => {
    const tr = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i])
    const good = { n: 3, score: 91, fault: null }, bad = { n: 2, score: 60, fault: { id: 'x', name: 'X', cue: 'Stand still.', level: 2 } }
    expect(repWords(good, tr)).toBe('Rep 3: 91. Good.')
    expect(repWords(bad, tr)).toBe('Rep 2: 60. Stand still.')
    expect(repWords(good, tr, 'fixes')).toBe('3')
    expect(repWords(bad, tr, 'fixes')).toBe('2. Stand still.')
    expect(repWords(bad, tr, 'count')).toBe('2')
    expect(repWords(bad, tr, 'guide')).toBe('2. Stand still.')
    expect(repWords(good, tr, 'guide')).toBe('3')
  })

  it('ends a hands-free set a few seconds after the last rep, and the saved set stops there', () => {
    const { coach, told, due } = live(setThen(() => ({ knee: 178, lean: 2, arm: 3, elbow: 172 }), 20))
    expect(told).toHaveLength(4)
    // The last curl is over at about 12 s: the end is due AUTO_END_SEC later, not before.
    expect(due).toBeGreaterThanOrEqual(12 + AUTO_END_SEC - 0.1)
    expect(due).toBeLessThan(12 + AUTO_END_SEC + 1)
    const rec = coach.finish(1).record
    const filmed = analyse({ clip: setThen(() => ({ knee: 178, lean: 2, arm: 3, elbow: 172 }), 20), pattern: 'arm', heightCm: 175, at: 1 }).record
    // Filmed whole, the still stand after the set is the last rep's "rest"; live, it is cut off.
    expect(filmed.reps[3].phases.rest).toBeGreaterThan(5)
    expect(rec.reps).toHaveLength(4)
    expect(rec.reps[3].phases.rest).toBeLessThan(1.5)
    expect(rec.reps.map(r => r.score)).toEqual(filmed.reps.map(r => r.score))
  })

  it('does not end the set while you are still moving, nor before the first rep', () => {
    // After the curls, the arm swings slowly (no rep, but not still).
    const { due } = live(setThen(t => ({ knee: 178, lean: 2, arm: 3 + 25 * ph(t - 12, 4), elbow: 172 }), 22))
    expect(due).toBeNull()
    const idle = live(synthClip({ sec: 12, frame: () => ({ knee: 178, lean: 2, arm: 3, elbow: 172 }) }))
    expect(idle.told).toHaveLength(0)
    expect(idle.due).toBeNull()
    expect(idle.coach.endsIn).toBeNull()
  })

  it('leaves out the walk back to the phone', () => {
    // After the set the body walks towards the camera with the dumbbells up, out of the picture.
    const walk = t => ({ knee: 160 + 15 * Math.sin(t * 6), lean: 8, arm: 10, elbow: 172 - 90 * Math.min(1, t - 12), dx: (t - 12) * 40 })
    const clip = setThen(walk, 16)
    const { coach } = live(clip, {}, f => f.t < 12.5)
    expect(coach.cutAt()).toBeLessThan(13.5)
    const rec = coach.finish(1).record
    expect(rec.reps).toHaveLength(4)
    expect(rec.reps[3].t[2]).toBeLessThan(13.5)
    expect(rec.live).toBe(true)
  })

  it('never cuts before a rep it has announced', () => {
    // The body counts as out of the picture from the start: nothing is cut that was told.
    const { coach, told } = live(curl(), {}, () => false)
    expect(told.length).toBeGreaterThan(0)
    expect(coach.finish(1).record.reps.length).toBeGreaterThanOrEqual(told.length)
  })

  it('a rep is done when its movement is, not when the rest after it ends', () => {
    const rep = { score: 90, t: [9, 10.5, 18], phases: { ecc: 1.2, hold: 0.2, con: 1.3, rest: 6 }, m: {}, r: {} }
    expect(repDone(rep, 'con')).toBeCloseTo(10.5 + 0.2 + 1.2)
    expect(repDone(rep, 'ecc')).toBeCloseTo(10.5 + 0.2 + 1.3)
    expect(repDone({ ...rep, t: [9, 10.5, 11] }, 'ecc')).toBe(11)
  })

  it('measures movement in torso lengths, and not at all without a torso', () => {
    const a = curl().frames[0].lm
    expect(movementOf(a, a, 1080, 1920)).toBe(0)
    const b = Float32Array.from(a); b[16 * 4 + 1] += 0.05          // the near wrist drops 96 px
    expect(movementOf(a, b, 1080, 1920)).toBeGreaterThan(0.2)
    const blind = Float32Array.from(a); for (const k of [11, 12, 23, 24]) blind[k * 4 + 3] = 0
    expect(movementOf(a, blind, 1080, 1920)).toBeNull()
  })

  it('repFault picks the costliest check and reads a slow tempo as slow', () => {
    const rec = analyse({ clip: curl(25), pattern: 'arm', heightCm: 175 }).record
    expect(repFault(rec, 0).id).toBe('torso-swing')
    expect(repFault(rec, 99)).toBeNull()
    const slow = { ...rec, reps: [{ ...rec.reps[0], r: { 'tempo-ecc': 2 }, m: { 'tempo-ecc': 9 } }] }
    expect(repFault(slow, 0).cue).toMatch(/Do not crawl/)
  })
})

describe('the frames around the set', () => {
  it('keeps the last second before Go', () => {
    const p = new Preroll(1)
    for (let i = 0; i <= 30; i++) p.add({ t: i / 10, found: true, lm: [] })
    const kept = p.take()
    expect(kept[0].t).toBeCloseTo(2)
    expect(kept.at(-1).t).toBeCloseTo(3)
    expect(p.take()).toEqual([])
  })

  it('a rep begun during the countdown is counted whole, with its real timing', () => {
    // The curl starts `lead` seconds before Go. Live, the coach gets the preroll and then the rest.
    const go = 2
    const run = (lead, preroll) => {
      const clip = synthClip({ sec: 8, frame: t => curlAt(Math.max(0, t - (go - lead))) })
      const coach = new LiveCoach({ pattern: 'arm', width: clip.width, height: clip.height, model: 'full', heightCm: 175 })
      const pre = new Preroll()
      for (const f of clip.frames.filter(f => f.t < go)) pre.add(f)
      const kept = preroll ? pre.take() : []
      const t0 = kept.length ? kept[0].t : go
      for (const f of [...kept, ...clip.frames.filter(f => f.t >= go)]) coach.push({ ...f, t: f.t - t0 })
      const r = coach.finish(1)
      return r.ok ? r.record.reps : []
    }
    // Begun a second early: lost without the preroll.
    expect(run(1, false)).toHaveLength(1)
    expect(run(1, true)).toHaveLength(2)
    // Begun just before Go: counted either way, but only the preroll has the whole lift (1.5 s to the top).
    const [cut] = run(0.6, false), [whole] = run(0.6, true)
    expect(cut.t[1] - cut.t[0]).toBeLessThan(1.1)
    expect(whole.t[1] - whole.t[0]).toBeGreaterThan(1.4)
  })

  it('tracking: says when nobody has been seen for a moment, and when it is too slow', () => {
    const w = new TrackingWatch(3)
    expect(w.issue).toBeNull()
    for (let i = 0; i <= 30; i++) w.see(i / 10, true)                     // 10 fps
    expect(w.fps).toBeCloseTo(10)
    expect(w.issue).toBeNull()
    for (let i = 31; i <= 47; i++) w.see(i / 10, false)
    expect(w.lostFor).toBeCloseTo(1.7)
    expect(w.issue).toBe('lost')
    const slow = new TrackingWatch(3)
    for (let i = 0; i <= 15; i++) slow.see(i / 5, true)                    // 5 fps
    expect(slow.fps).toBeLessThan(SLOW_FPS)
    expect(slow.issue).toBe('slow')
    const early = new TrackingWatch(3)
    early.see(0, true); early.see(0.5, true)
    expect(early.fps).toBeNull()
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

  it('in view means the whole body is there, whatever the distance or angle', () => {
    expect(inView({ ok: true, issue: null })).toBe(true)
    expect(inView({ ok: false, issue: 'too-far' })).toBe(true)
    expect(inView({ ok: false, issue: 'angle' })).toBe(true)
    for (const issue of ['no-person', 'not-whole', 'too-close']) expect(inView({ ok: false, issue })).toBe(false)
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
