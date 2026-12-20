import { describe, it, expect } from 'vitest'
import { GUIDES, guideOf, frameCtx, frameValue, holds, positionIssue, RepGuide, setFault, scoreWords, speakSecs, VoiceLane, IssueVoice } from './guide.ts'
import { LiveCoach } from './live-coach.ts'
import { framingOf } from './framing.ts'
import { PATTERNS } from './patterns/index.ts'
import { synthClip, ph } from './test-synth.js'

// One synthetic set per pattern: 2 s in the starting position, then reps of `T` seconds.
// `pose(p)` is the figure at rep phase p (0 the starting position, 1 the work end).
const SETS = {
  squat: { T: 3.5, pose: p => ({ knee: 175 - 120 * p, shank: 5 + 25 * p, lean: 10 + 35 * p, arm: 0, elbow: 175 }) },
  hinge: { T: 3.5, pose: p => ({ knee: 165, shank: 6, lean: 5 + 70 * p, arm: 0, elbow: 175 }) },
  hpull: { T: 3, pose: p => ({ knee: 160, shank: 12, lean: 60, arm: -50 * p, elbow: 170 - 110 * p }) },
  vpull: { T: 3, pose: p => ({ knee: 178, lean: 2, arm: 175, elbow: 172 - 110 * p }) },
  hpush: { T: 3, pose: p => ({ knee: 178, tilt: 90, ax: 60, arm: -90, elbow: 172 - 95 * p }) },
  'hpush.pushup': { T: 3, pose: p => ({ knee: 178, tilt: 78, ax: 40, arm: 78, elbow: 172 - 95 * p }) },
  vpush: { T: 3, pose: p => ({ knee: 178, lean: 2, arm: 30 + 145 * p, elbow: 75 + 100 * p }) },
  arm: { T: 3, pose: p => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * p }) },
  'arm.ext': { T: 3, pose: p => ({ knee: 178, lean: 2, arm: 175, elbow: 70 + 100 * p }) },
  'arm.raise': { T: 3, pose: p => ({ knee: 178, lean: 2, arm: 5 + 80 * p, elbow: 165 }) },
  lunge: { T: 3.5, pose: p => ({ knee: 175 - 80 * p, shank: 5 + 15 * p, lean: 5 + 10 * p, arm: 0, elbow: 175 }) },
  generic: { T: 3, pose: p => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * p }) }
}
const REPS = 3, LEAD = 2
const setOf = (id, extra = () => ({})) => {
  const { T, pose } = SETS[id]
  return synthClip({ sec: LEAD + REPS * T + 0.3, frame: t => ({ ...pose(t < LEAD ? 0 : ph(t - LEAD, T)), ...extra(t) }) })
}

/** The set through the guide and the coach the way the live screen feeds them. */
function coach(id, clip) {
  const g = new RepGuide(id, clip.width, clip.height)
  const c = new LiveCoach({ pattern: id, width: clip.width, height: clip.height, model: 'full', heightCm: 175 })
  const cues = []
  for (const f of clip.frames) {
    if (f.t < LEAD) { g.settle(f); continue }
    const cue = g.see(f)
    if (cue) cues.push({ ...cue, t: f.t })
    c.push({ ...f, t: f.t - LEAD })
    c.update(1)
  }
  return { cues, result: c.finish(1) }
}

describe('the guided live coach, for every pattern', () => {
  it('has a script for every pattern, every word a sentence', () => {
    expect(Object.keys(GUIDES).sort()).toEqual(Object.keys(PATTERNS).sort())
    for (const [id, g] of Object.entries(GUIDES)) {
      for (const s of [g.setup, g.go, g.exit]) expect(s, id).toMatch(/^[A-Z].*\.$/)
      for (const c of [...g.start, ...g.watch]) expect(c.say, id).toMatch(/^[A-Z].*\.$/)
      expect(g.setup, id).toMatch(/^Get into position/)
    }
    expect(guideOf('nonsense')).toBe(GUIDES.generic)
  })

  for (const id of Object.keys(SETS)) {
    it(`${id}: framed, in position, coached out and back on every rep, and scored`, () => {
      const clip = setOf(id)
      const first = clip.frames[0]
      expect(framingOf(true, first.lm, clip.width, clip.height, id).ok, 'framing').toBe(true)
      expect(positionIssue(guideOf(id), frameCtx(first, clip.width, clip.height)), 'position').toBeNull()
      const { cues, result } = coach(id, clip)
      expect(result.ok, 'analysis').toBe(true)
      expect(result.record.reps).toHaveLength(REPS)
      const g = guideOf(id)
      if (g.out) {
        expect(cues.filter(c => c.kind === 'out').map(c => c.say)).toEqual(Array(REPS).fill(g.out))
        expect(cues.filter(c => c.kind === 'turn').map(c => c.say)).toEqual(Array(REPS).fill(g.turn))
        // Out then turn, in that order, each turn inside its rep, well before the rep is over.
        const kinds = cues.filter(c => c.kind !== 'watch').map(c => c.kind)
        expect(kinds).toEqual(Array(REPS).fill(['out', 'turn']).flat())
        cues.filter(c => c.kind === 'turn').forEach((c, i) => {
          const mid = LEAD + (i + 0.5) * SETS[id].T
          expect(Math.abs(c.t - mid), 'turn timing').toBeLessThan(0.8)
        })
      }
      // A clean set has nothing to warn about mid-rep.
      expect(cues.filter(c => c.kind === 'watch')).toEqual([])
    })
  }

  it('says what is wrong with the starting position', () => {
    const ctx = p => { const c = synthClip({ sec: 0.1, frame: () => p }); return frameCtx(c.frames[0], c.width, c.height) }
    const push = guideOf('hpush.pushup')
    expect(positionIssue(push, ctx({ knee: 178, lean: 2, arm: 3, elbow: 172 }))?.say).toBe('Get down into a plank.')
    expect(positionIssue(push, ctx({ knee: 178, tilt: 78, ax: 40, arm: 78, elbow: 100 }))?.say).toBe('Straighten your arms to start.')
    expect(positionIssue(push, ctx({ knee: 178, tilt: 78, ax: 40, arm: 78, elbow: 172, lean: 30 }))?.say).toBe('Line up your hips with your shoulders and ankles.')
    expect(positionIssue(guideOf('squat'), ctx({ knee: 120, shank: 20, lean: 30, arm: 0, elbow: 175 }))?.say).toBe('Stand tall to start.')
    expect(positionIssue(guideOf('vpush'), ctx({ knee: 178, lean: 2, arm: 3, elbow: 172 }))?.say).toBe('Hold the weight at your shoulders to start.')
    expect(positionIssue(guideOf('generic'), ctx({ knee: 120, lean: 40 }))).toBeNull()
  })

  it('warns once a rep when the form breaks mid-rep', () => {
    // Push-ups whose hips sag as the body lowers.
    const { cues } = coach('hpush.pushup', setOf('hpush.pushup', t => ({ lean: t < LEAD ? 0 : -40 * ph(t - LEAD, 3) })))
    const warn = cues.filter(c => c.kind === 'watch')
    expect(warn.map(c => c.say)).toEqual(Array(REPS).fill('Hips in line.'))
    // A curl with the body swinging: measured from where the torso was when the rep began.
    const swing = coach('arm', setOf('arm', t => ({ lean: 2 + (t < LEAD ? 0 : 25 * ph(t - LEAD, 3)) })))
    expect(swing.cues.filter(c => c.kind === 'watch').length).toBe(REPS)
    expect(swing.cues.find(c => c.kind === 'watch').say).toBe('Stand still.')
  })

  it('does not call a twitch a rep', () => {
    const clip = synthClip({ sec: 5, frame: t => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 18 * ph(t, 1) }) })
    const g = new RepGuide('arm', clip.width, clip.height)
    g.settle(clip.frames[0])
    expect(clip.frames.map(f => g.see(f)).filter(Boolean)).toEqual([])
  })

  it('holds a condition, by value, by size, or by change', () => {
    expect(holds({ signal: 'x', op: '>=', v: 150 }, 160)).toBe(true)
    expect(holds({ signal: 'x', op: '>=', v: 150 }, 140)).toBe(false)
    expect(holds({ signal: 'x', op: '>=', v: 50, abs: true }, -80)).toBe(true)
    expect(holds({ signal: 'x', op: '<=', v: 15, abs: true, rel: true }, 30, 20)).toBe(true)
    expect(holds({ signal: 'x', op: '<=', v: 15, abs: true, rel: true }, 0, 20)).toBe(false)
    expect(holds({ signal: 'x', op: '>=', v: 150 }, NaN)).toBe(true)
  })

  it('reads a signal from one frame', () => {
    const c = synthClip({ sec: 0.1, frame: () => ({ knee: 178, lean: 2, arm: 3, elbow: 120 }) })
    expect(frameValue(frameCtx(c.frames[0], c.width, c.height), 'elbowAngle')).toBeGreaterThan(110)
    expect(frameValue(frameCtx(c.frames[0], c.width, c.height), 'elbowAngle')).toBeLessThan(130)
    expect(frameValue(frameCtx({ found: false, lm: new Float32Array(132) }, 100, 100, 'R', 1), 'elbowAngle')).toBeNaN()
  })
})

describe('the end of the set', () => {
  const tr = (s, ...a) => s.replace(/\{(\d)\}/g, (_, i) => a[i])

  it('a clean set: the score and a well done', () => {
    const { result } = coach('arm', setOf('arm'))
    expect(setFault(result.record)).toBeNull()
    expect(scoreWords(result.record, tr)).toBe(`Your score: ${result.record.score} out of 100. Clean set. Well done.`)
  })

  it('a faulty set: the score and the fault that cost the most reps', () => {
    const { result } = coach('arm', setOf('arm', t => ({ lean: 2 + (t < LEAD ? 0 : 25 * ph(t - LEAD, 3)) })))
    expect(setFault(result.record).id).toBe('torso-swing')
    expect(scoreWords(result.record, tr)).toMatch(/^Your score: \d+ out of 100\. Main thing to work on: Stand still\./)
  })

  it('falls back to a set-level check that failed', () => {
    const rec = { score: 70, reps: [{ score: 100, r: {}, m: {} }], universal: { dropoff: { v: 30, r: 2 } }, pattern: 'arm' }
    expect(setFault(rec)?.id).toBe('dropoff')
  })
})

describe('one voice for everything', () => {
  it('drops a rep cue while something else is still being said, never a sentence', () => {
    const v = new VoiceLane(1)
    expect(v.take('Rep 1: 91. Good.', 0)).toBe(true)
    expect(v.take('Lower slowly.', 0.5, true)).toBe(false)
    expect(v.take('Lower slowly.', 0.5 + speakSecs('Rep 1: 91. Good.'), true)).toBe(true)
    expect(v.take('Your score: 80 out of 100.', 0.6)).toBe(true)
    expect(v.take('', 10)).toBe(false)
    expect(speakSecs('abc', 2)).toBeLessThan(speakSecs('abc', 1))
  })
})

describe('saying a setup problem', () => {
  it('once it has held, again only when it changes or after a while', () => {
    const v = new IssueVoice(1, 8)
    expect(v.see(0, 'too-far')).toBeNull()
    expect(v.see(0.5, 'too-far')).toBeNull()
    expect(v.see(1.1, 'too-far')).toBe('too-far')
    expect(v.see(3, 'too-far')).toBeNull()
    expect(v.see(3.2, 'angle')).toBeNull()
    expect(v.see(4.3, 'angle')).toBe('angle')
    expect(v.see(4.4, null)).toBeNull()
    expect(v.see(5, 'angle')).toBeNull()
    expect(v.see(6.1, 'angle')).toBeNull()           // said 1.8 s ago
    expect(v.see(12.4, 'angle')).toBe('angle')       // and again after a while
  })
})
