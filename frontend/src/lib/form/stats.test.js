import { describe, it, expect } from 'vitest'
import { formStats, allFormChecks, hasFormChecks, FATIGUE_MAX_SETS } from './stats.ts'

// A record whose every rep has `levels` (check id → 0 pass, 1 warn, 2 fail).
const rec = (score, levels = {}, { pattern = 'arm', at = 0, universal = {} } = {}) => ({
  v: 1, at, pattern, model: 'full', view: 'side', viewOk: true, calib: 'height', fps: 30, score, universal,
  reps: [0, 1, 2].map(() => ({
    score, t: [0, 1, 2], phases: { ecc: 1, hold: 0, con: 1, rest: 0 },
    m: Object.fromEntries(Object.keys(levels).map(k => [k, 5])), r: { ...levels }
  }))
})
const set = fc => ({ w: 10, r: 8, ...(fc ? { fc } : {}) })
const wk = (id, d, entries) => ({ id, d, entries: entries.map(([exId, sets]) => ({ id: exId, sets })) })

describe('allFormChecks', () => {
  it('finds every valid record, oldest first, and skips broken ones', () => {
    const ws = [
      wk('b', '2026-12-10', [['curl', [set(rec(70)), set({ v: 2 }), set()]]]),
      wk('a', '2026-12-01', [['curl', [set(rec(60))]], ['row', [set(rec(80, {}, { pattern: 'hpull' }))]]]),
      null, { d: 5 }
    ]
    const all = allFormChecks(ws)
    expect(all.map(f => [f.d, f.exId, f.fc.score])).toEqual([
      ['2026-12-01', 'curl', 60], ['2026-12-01', 'row', 80], ['2026-12-10', 'curl', 70]
    ])
    expect(hasFormChecks(ws)).toBe(true)
    expect(hasFormChecks([wk('x', '2026-12-01', [['curl', [set(), set({ v: 9 })]]])])).toBe(false)
    expect(hasFormChecks(undefined)).toBe(false)
  })
})

describe('formStats', () => {
  it('is empty for a profile with no checks', () => {
    expect(formStats([])).toEqual({ count: 0, exercises: [], faults: [], fatigue: null })
  })

  it('draws one score line per exercise, the latest exercise first', () => {
    const ws = [
      wk('1', '2026-11-01', [['curl', [set(rec(60))]]]),
      wk('2', '2026-11-08', [['curl', [set(rec(70))]], ['row', [set(rec(50, {}, { pattern: 'hpull' }))]]]),
      wk('3', '2026-11-15', [['curl', [set(rec(80))]]])
    ]
    const s = formStats(ws)
    expect(s.count).toBe(4)
    expect(s.exercises.map(e => e.exId)).toEqual(['curl', 'row'])
    const curl = s.exercises[0]
    expect(curl.points.map(p => p.score)).toEqual([60, 70, 80])
    expect(curl.last).toBe(80)
    expect(curl.best).toBe(80)
    expect(curl.mean).toBe(70)
    expect(curl.delta).toBe(15)          // 80 against the mean of 60 and 70
    expect(s.exercises[1].delta).toBeNull()
    // A record without its own time is placed on its workout's day.
    expect(curl.points[0].at).toBe(Date.parse('2026-11-01T12:00:00'))
  })

  it('ranks faults by how many sets had them, keeping same-named checks of other patterns apart', () => {
    const ws = [
      wk('1', '2026-11-01', [['curl', [set(rec(60, { 'torso-swing': 2, 'elbow-pinned': 1 })), set(rec(70, { 'torso-swing': 1, 'elbow-pinned': 0 }))]]]),
      wk('2', '2026-11-02', [['curl', [set(rec(75, { 'torso-swing': 0, 'elbow-pinned': 1, 'tempo-ecc': 1 }, { universal: { dropoff: { v: 12, r: 2 }, symmetry: { v: 1, r: 0 } } }))]]]),
      wk('3', '2026-11-03', [['press', [set(rec(70, { lockout: 1 }, { pattern: 'vpush' }))]], ['rdl', [set(rec(70, { lockout: 2 }, { pattern: 'hinge' }))]]])
    ]
    const { faults } = formStats(ws, { maxFaults: 10 })
    const by = Object.fromEntries(faults.map(f => [f.key, f]))
    expect(by['arm:torso-swing']).toMatchObject({ id: 'torso-swing', name: 'No swinging', sets: 2, fails: 1, measured: 3 })
    expect(by['arm:elbow-pinned']).toMatchObject({ sets: 2, fails: 0, measured: 3 })
    expect(by['*:tempo-ecc']).toMatchObject({ pattern: null, name: 'Lowering speed', sets: 1 })
    expect(by['*:dropoff']).toMatchObject({ sets: 1, fails: 1 })
    expect(by['*:symmetry']).toBeUndefined()   // measured, never a fault
    expect(by['vpush:lockout']).toBeDefined()
    expect(by['hinge:lockout']).toMatchObject({ fails: 1 })
    // Most sets first; a tie goes to the one that failed more.
    expect(faults[0].key).toBe('arm:torso-swing')
    expect(faults[1].key).toBe('arm:elbow-pinned')
    expect(formStats(ws).faults).toHaveLength(5)
  })

  it('narrows faults and fatigue to one exercise, but keeps every score line', () => {
    const ws = [wk('1', '2026-11-01', [
      ['curl', [set(rec(60, { 'torso-swing': 2 }))]],
      ['row', [set(rec(90, { 'torso-still': 1 }, { pattern: 'hpull' })), set(rec(80, {}, { pattern: 'hpull' }))]]
    ])]
    const s = formStats(ws, { exId: 'curl' })
    expect(s.exercises).toHaveLength(2)
    expect(s.faults.map(f => f.key)).toEqual(['arm:torso-swing'])
    expect(s.fatigue).toBeNull()
    expect(formStats(ws, { exId: 'row' }).fatigue).toEqual({ bySet: [{ n: 1, mean: 90, count: 1 }, { n: 2, mean: 80, count: 1 }], delta: -10, sessions: 1 })
  })

  it('reads fatigue across the checked sets of an exercise within each workout', () => {
    const ws = [
      wk('1', '2026-11-01', [['curl', [set(rec(90)), set(), set(rec(80)), set(rec(70))]]]),
      wk('2', '2026-11-03', [['curl', [set(rec(80)), set(rec(80))]]]),
      wk('3', '2026-11-05', [['curl', [set(rec(50))]]])   // a single check says nothing about fatigue
    ]
    const f = formStats(ws).fatigue
    expect(f.sessions).toBe(2)
    expect(f.delta).toBe(-10)          // (70 - 90 + 80 - 80) / 2
    expect(f.bySet).toEqual([{ n: 1, mean: 85, count: 2 }, { n: 2, mean: 80, count: 2 }, { n: 3, mean: 70, count: 1 }])
  })

  it('folds sets past the last position into it', () => {
    const scores = [90, 88, 86, 84, 82, 80, 78]
    const f = formStats([wk('1', '2026-11-01', [['curl', scores.map(s => set(rec(s)))]])]).fatigue
    expect(f.bySet).toHaveLength(FATIGUE_MAX_SETS)
    expect(f.bySet.at(-1)).toEqual({ n: FATIGUE_MAX_SETS, mean: 80, count: 3 })
    expect(f.delta).toBe(-12)
  })

  it('leaves out checks before `from`', () => {
    const ws = [
      wk('1', '2026-10-01', [['curl', [set(rec(40, { 'torso-swing': 2 }, { at: Date.parse('2026-10-01T10:00:00Z') }))]]]),
      wk('2', '2026-12-01', [['curl', [set(rec(80, {}, { at: Date.parse('2026-12-01T10:00:00Z') }))]]])
    ]
    const s = formStats(ws, { from: Date.parse('2026-11-01T00:00:00Z') })
    expect(s.count).toBe(1)
    expect(s.exercises[0].points.map(p => p.score)).toEqual([80])
    expect(s.faults).toEqual([])
  })
})
