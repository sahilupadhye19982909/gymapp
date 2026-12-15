// A form check lives on its set row (`set.fc`), so it has to survive everything a profile goes
// through: the JSON backup and its import, the sync merge between two devices, and a copied set.
import { describe, it, expect } from 'vitest'
import { analyse } from './engine.ts'
import { synthClip, ph } from './test-synth.js'
import { normaliseRecord } from './record.ts'
import { attachSavedFormCheck, setFormCheckReport, workoutFormChecks } from './flow.js'
import { dropBrokenRows } from '../backup-sane.js'
import { mergeStates, stampWorkout } from '../sync-merge.ts'

const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
const fc = analyse({ clip, pattern: 'arm', heightCm: 175, at: 5 }).record
const workout = (extra = {}) => ({ id: 'w1', d: '2026-10-08', start: 1, entries: [{ id: '0294', sets: [{ w: 14, r: 10, done: true }, { w: 14, r: 9, done: true }] }], ...extra })
const state = (ws, ts = 1) => ({ _ts: ts, unit: 'kg', workouts: ws })
const report = { summary: 's', faults: [], fatigue: null, trend: null, cue: 'c', drill: '', load: 'keep', loadWhy: null, at: 9 }

describe('a form check through backup and sync', () => {
  it('is in the JSON backup and comes back from it unchanged', () => {
    const S = state([workout()])
    attachSavedFormCheck(S, S.workouts[0], { entry: 0, set: 0 }, fc, 10)
    const back = JSON.parse(JSON.stringify(S, null, 2))
    expect(normaliseRecord(back.workouts[0].entries[0].sets[0].fc)).toEqual(fc)
    // the import's own sanity pass drops nothing
    expect(dropBrokenRows(back).dropped).toBe(0)
    expect(workoutFormChecks(back.workouts[0])).toHaveLength(1)
  })

  it('carries only numbers: no video, no landmarks, no pixels', () => {
    const text = JSON.stringify(fc)
    expect(text).not.toMatch(/blob:|landmark|"lm"|data:video|frames/)
    expect(Object.keys(fc).sort()).toEqual(['at', 'calib', 'fps', 'model', 'pattern', 'reps', 'score', 'signal', 'universal', 'v', 'view', 'viewOk'])
  })

  it('stays small: a ten-rep check is a few kilobytes', () => {
    expect(JSON.stringify(fc).length).toBeLessThan(5000)
  })

  it('a check made on one device reaches the other through the merge', () => {
    const phone = state([stampWorkout(workout(), 100)], 100)
    const laptop = state([stampWorkout(workout(), 100)], 100)
    attachSavedFormCheck(phone, phone.workouts[0], { entry: 0, set: 1 }, fc, 200)
    const merged = mergeStates(laptop, phone)
    expect(merged.workouts[0].entries[0].sets[1].fc.score).toBe(fc.score)
    expect(merged.workouts[0].entries[0].sets[0].fc).toBeUndefined()
  })

  it('the Coach’s report added later on one device wins over the older copy of the check', () => {
    const phone = state([stampWorkout(workout(), 100)], 100)
    attachSavedFormCheck(phone, phone.workouts[0], { entry: 0, set: 0 }, fc, 200)
    const laptop = structuredClone(phone)
    setFormCheckReport(phone, phone.workouts[0], { entry: 0, set: 0 }, report, 300)
    const merged = mergeStates(laptop, phone)
    expect(merged.workouts[0].entries[0].sets[0].fc.report.cue).toBe('c')
  })

  it('removing a check on one device removes it on the other', () => {
    const phone = state([stampWorkout(workout(), 100)], 100)
    attachSavedFormCheck(phone, phone.workouts[0], { entry: 0, set: 0 }, fc, 200)
    const laptop = structuredClone(phone)
    delete phone.workouts[0].entries[0].sets[0].fc
    stampWorkout(phone.workouts[0], 400)
    expect(mergeStates(laptop, phone).workouts[0].entries[0].sets[0].fc).toBeUndefined()
  })
})
