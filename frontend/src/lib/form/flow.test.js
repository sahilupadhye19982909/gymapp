import { describe, it, expect } from 'vitest'
import { attachFormCheck, detachFormCheck, attachSavedFormCheck, removeSavedFormCheck, setFormCheckReport, workoutFormChecks, formChecksFor, earlierChecks, patternOfExercise, formCheckAt } from './flow.js'
import { WORKOUT_FORM_CHECKS_MAX } from './record.ts'

const rec = (score = 80, at = 1) => ({
  v: 1, at, pattern: 'arm', model: 'full', view: 'side', viewOk: true, calib: 'height', fps: 30, score, universal: {},
  reps: [{ score, t: [0, 1, 2], phases: { ecc: 1, hold: 0, con: 1, rest: 0 }, m: { 'torso-swing': 3 }, r: { 'torso-swing': 0 } }]
})
const state = () => ({
  active: { entries: [{ id: '0031', sets: [{ w: 10, r: 8, done: true }, { w: 10, r: 8 }] }] },
  workouts: [
    { id: 'a', d: '2026-01-02', start: 100, entries: [{ id: '0031', sets: [{ fc: rec(70, 10) }, {}] }] },
    { id: 'b', d: '2026-01-09', start: 100, entries: [{ id: '0031', sets: [{ fc: rec(80, 20) }] }, { id: '0043', sets: [{ fc: { ...rec(60, 25), pattern: 'squat' } }] }] }
  ]
})

describe('on the session in progress', () => {
  it('adds, replaces and removes', () => {
    const s = state()
    expect(attachFormCheck(s, { entry: 0, set: 0 }, rec())).toBe('added')
    expect(attachFormCheck(s, { entry: 0, set: 0 }, rec(90))).toBe('replaced')
    expect(s.active.entries[0].sets[0].fc.score).toBe(90)
    expect(detachFormCheck(s, { entry: 0, set: 0 })).toBe(true)
    expect(detachFormCheck(s, { entry: 0, set: 0 })).toBe(false)
  })
  it('refuses a set that is gone and a record that is not one', () => {
    const s = state()
    expect(attachFormCheck(s, { entry: 3, set: 0 }, rec())).toBe('gone')
    expect(attachFormCheck(s, { entry: 0, set: 0 }, { v: 9 })).toBe('gone')
    expect(attachFormCheck({}, { entry: 0, set: 0 }, rec())).toBe('gone')
  })
  it('stops at the most a workout holds', () => {
    const s = { active: { entries: [{ id: 'x', sets: Array.from({ length: WORKOUT_FORM_CHECKS_MAX + 1 }, () => ({})) }] } }
    for (let i = 0; i < WORKOUT_FORM_CHECKS_MAX; i++) expect(attachFormCheck(s, { entry: 0, set: i }, rec())).toBe('added')
    expect(attachFormCheck(s, { entry: 0, set: WORKOUT_FORM_CHECKS_MAX }, rec())).toBe('full')
    expect(attachFormCheck(s, { entry: 0, set: 0 }, rec(5))).toBe('replaced')
  })
  it('keeps the report with the record', () => {
    const s = state()
    attachFormCheck(s, { entry: 0, set: 1 }, rec())
    expect(setFormCheckReport(s, null, { entry: 0, set: 1 }, { summary: 'ok' })).toBe(true)
    expect(s.active.entries[0].sets[1].fc.report).toEqual({ summary: 'ok' })
    expect(setFormCheckReport(s, null, { entry: 0, set: 1 }, null)).toBe(true)
    expect(s.active.entries[0].sets[1].fc.report).toBeUndefined()
    expect(setFormCheckReport(s, null, { entry: 0, set: 0 }, { summary: 'x' })).toBe(false) // no check there
  })
})

describe('on a saved workout', () => {
  it('writes to the stored copy and stamps it', () => {
    const s = state()
    const copy = { id: 'a', d: '2026-01-02', start: 100 } // the caller's copy, not the record
    expect(attachSavedFormCheck(s, copy, { entry: 0, set: 1 }, rec(77), 5555)).toBe('added')
    expect(s.workouts[0].entries[0].sets[1].fc.score).toBe(77)
    expect(s.workouts[0]._ts).toBe(5555)
    expect(removeSavedFormCheck(s, copy, { entry: 0, set: 1 }, 6000)).toBe(true)
    expect(s.workouts[0].entries[0].sets[1].fc).toBeUndefined()
    expect(attachSavedFormCheck(s, { id: 'zzz', d: '2000-01-01' }, { entry: 0, set: 0 }, rec())).toBe('gone')
  })
})

describe('reading them back', () => {
  it('lists a workout\'s checks in row order', () => {
    const w = state().workouts[1]
    expect(workoutFormChecks(w).map(c => [c.entry, c.set, c.exId])).toEqual([[0, 0, '0031'], [1, 0, '0043']])
    expect(formCheckAt(w, 0, 0).score).toBe(80)
    expect(formCheckAt(w, 0, 5)).toBeNull()
  })
  it('lists an exercise\'s checks oldest first, and the ones before a given moment', () => {
    const s = state()
    expect(formChecksFor(s, '0031').map(x => x.fc.score)).toEqual([70, 80])
    expect(earlierChecks(s, '0031', 20).map(x => x.score)).toEqual([70])
    expect(earlierChecks(s, '0031', 0).map(x => x.score)).toEqual([70, 80])
  })
  it('maps the app\'s exercise object to a pattern', () => {
    expect(patternOfExercise({ id: '0031', n: 'barbell curl', eq: 'barbell', tg: 'biceps' }).pattern).toBe('arm')
    expect(patternOfExercise({ id: 'x', n: 'plank' }).pattern).toBe('generic')
  })
})
