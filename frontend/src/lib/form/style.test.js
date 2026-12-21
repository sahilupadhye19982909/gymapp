// The live coach per training style (style.ts): what each coach adds on top of the form checks.
import { describe, it, expect } from 'vitest'
import { STYLE_LENS, STYLE_TEXT, styleFault, setStyleFault, isStyle } from './style.ts'
import { LiveCoach } from './live-coach.ts'
import { scoreWords } from './guide.ts'
import { synthClip, ph } from './test-synth.js'
import { STYLE_IDS } from '../../../../api/coach/core/styles.js'

// A record and its detail with the given reps: [ecc, hold, con, travel].
const set = rows => ({
  rec: { score: 90, universal: {}, reps: rows.map(([ecc, hold, con]) => ({ score: 90, t: [0, 1, 2], phases: { ecc, hold, con, rest: 0.5 }, m: {}, r: {} })) },
  detail: { reps: rows.map(([, , , travel]) => ({ rep: { travel } })) }
})
const ids = (style, rows) => { const { rec, detail } = set(rows); return rec.reps.map((_, i) => styleFault(style, rec, detail, i)?.id ?? null) }

describe('the coaches the live coach knows', () => {
  it('has a lens for every style the Coach knows, and no other', () => {
    expect(Object.keys(STYLE_LENS).sort()).toEqual([...STYLE_IDS].sort())
    expect(isStyle('hiit')).toBe(true)
    expect(isStyle('zumba')).toBe(false)
  })
})

describe('styleFault', () => {
  it('says nothing without a style, or for a style that coaches nothing extra', () => {
    const fast = [[0.5, 0, 0.5, 100], [0.5, 0, 0.5, 40]]
    expect(ids(null, fast)).toEqual([null, null])
    expect(ids('weightlifting', fast)).toEqual([null, null])
  })

  it('the bodybuilding coach wants about two seconds on the way down', () => {
    expect(ids('bodybuilding', [[1, 0.3, 1, 100], [2.2, 0.3, 1, 100]])).toEqual(['style-ecc', null])
    const { rec, detail } = set([[1, 0.3, 1, 100]])
    expect(styleFault('bodybuilding', rec, detail, 0).cue).toBe('Slow down on the way down: take about two seconds.')
  })

  it('the strength, powerlifting and calisthenics coaches want the full range of the set\'s best rep', () => {
    const short = [[1, 0, 1, 100], [1, 0, 1, 80], [1, 0, 1, 95]]
    expect(ids('strength', short)).toEqual([null, 'style-range', null])
    expect(ids('powerlifting', short)).toEqual([null, 'style-range', null])
    // Range comes before the lowering: a short rep is the bigger miss.
    expect(ids('calisthenics', short)).toEqual(['style-ecc', 'style-range', 'style-ecc'])
    // The first rep has nothing to be measured against.
    expect(ids('strength', [[1, 0, 1, 10]])).toEqual([null])
  })

  it('the mobility coach wants a slow lowering and a pause at the end of the range', () => {
    expect(ids('mobility', [[2.5, 0.2, 2, 100], [2.5, 1.2, 2, 100], [1, 1.2, 2, 100]])).toEqual(['style-hold', null, 'style-ecc'])
  })

  it('the cardio and HIIT coaches want a steady pace once the set has one', () => {
    const rows = [[1, 0, 1, 100], [1, 0, 1, 100], [1, 0, 1, 100], [2, 0.5, 1.5, 100]]
    expect(ids('cardio', rows)).toEqual([null, null, null, 'style-pace'])
    expect(ids('hiit', rows)).toEqual([null, null, null, 'style-pace'])
    expect(STYLE_TEXT.pace.cue).toBe('Keep the pace steady.')
  })
})

describe('the set as a whole', () => {
  it('names a style point only when it came up in at least half the reps', () => {
    const a = set([[1, 0, 1, 100], [1, 0, 1, 100], [2.5, 0, 1, 100], [2.5, 0, 1, 100]])
    expect(setStyleFault('bodybuilding', a.rec, a.detail)?.id).toBe('style-ecc')
    const b = set([[1, 0, 1, 100], [2.5, 0, 1, 100], [2.5, 0, 1, 100], [2.5, 0, 1, 100]])
    expect(setStyleFault('bodybuilding', b.rec, b.detail)).toBe(null)
  })

  it('says it after the score when the form gave nothing to fix', () => {
    const a = set([[1, 0, 1, 100], [1, 0, 1, 100]])
    const tr = (s, ...v) => v.reduce((o, x, i) => o.replace('{' + i + '}', x), s)
    expect(scoreWords(a.rec, tr, setStyleFault('bodybuilding', a.rec, a.detail)))
      .toBe('Your score: 90 out of 100. Main thing to work on: Slow down on the way down: take about two seconds.')
    expect(scoreWords(a.rec, tr)).toBe('Your score: 90 out of 100. Clean set. Well done.')
  })
})

// A clean standing curl, 4 reps of 3 s with about a second on the way down (live-coach.test.js).
const curl = () => synthClip({ sec: 12.5, frame: t => { const p = ph(t, 3); return { knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * p } } })
const told = style => {
  const clip = curl()
  const coach = new LiveCoach({ pattern: 'arm', width: clip.width, height: clip.height, model: 'full', heightCm: 175, style })
  const out = []
  for (const f of clip.frames) { coach.push(f); out.push(...coach.update(1)) }
  return { out, result: coach.finish(1) }
}

describe('LiveCoach with a style', () => {
  it('the same clean set: no fault for the form coach, a tempo cue from the bodybuilding coach', () => {
    expect(told(null).out.map(r => r.fault)).toEqual([null, null, null])
    expect(told('bodybuilding').out.map(r => r.fault?.id)).toEqual(['style-ecc', 'style-ecc', 'style-ecc'])
    expect(told('strength').out.map(r => r.fault)).toEqual([null, null, null])
  })

  it('changes no score: the saved record is the same whichever coach watched', () => {
    const a = told(null).result, b = told('bodybuilding').result
    expect(b.record.score).toBe(a.record.score)
    expect(b.record.reps.map(r => r.score)).toEqual(a.record.reps.map(r => r.score))
  })
})
