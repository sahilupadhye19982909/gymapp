import { describe, it, expect } from 'vitest'
import { storyFinish } from './finish.ts'
import { xpOf, levelFor } from './level.ts'
import { addDays } from './facts.ts'

const TODAY = '2026-12-16'
const sets = (w, r, n) => Array.from({ length: n }, () => ({ w, r, done: true }))
let seq = 0
const session = (d, entries) => ({ id: 'f' + ++seq, d, start: Date.parse(d + 'T10:00:00'), entries })
const add = (S, w) => ({ ...S, workouts: [...S.workouts, w] })

describe('storyFinish', () => {
  it('gives the XP the workout added, the same as the two totals apart', () => {
    const S0 = { workouts: [session('2026-12-01', [{ id: 'squat', sets: sets(100, 5, 3) }])] }
    const w = session(TODAY, [{ id: 'squat', sets: sets(100, 5, 4) }])
    const S = add(S0, w)
    const f = storyFinish(S, w, TODAY)
    expect(f.xp).toBe(xpOf(S, TODAY).total - xpOf(S0, TODAY).total)
    expect(f.xp).toBeGreaterThanOrEqual(20 + 8 + 10)
    expect(f.records).toEqual([])
    expect(f.bosses).toEqual([])
  })

  it('names the records the workout set and the quests it finished', () => {
    const S0 = { workouts: [session('2026-12-01', [{ id: 'squat', sets: sets(100, 5, 3) }])] }
    const w = session(TODAY, [{ id: 'squat', sets: sets(110, 5, 3) }, { id: 'bench', sets: sets(60, 8, 3) }, { id: 'row', sets: sets(60, 8, 3) }, { id: 'press', sets: sets(40, 8, 3) }])
    const S = add(S0, w)
    const f = storyFinish(S, w, TODAY)
    expect(f.records.map(r => r.exId)).toEqual(['squat'])
    expect(f.records[0].est).toBeGreaterThan(f.records[0].prev)
    // Whatever today's quest is (sets, exercises or a record), this workout clears it.
    expect(f.quests.some(q => q.scope === 'day' && q.key === TODAY)).toBe(true)
    for (const q of f.quests) expect(q.done).toBe(true)
  })

  it('reports a level gained, and a new arc when the rank changes', () => {
    // Past sessions until one more big one today would cross level 5 (rank D).
    const w = session(TODAY, [{ id: 'curl', sets: sets(10, 10, 40) }])
    let S0 = { workouts: [] }
    for (let i = 60; levelFor(xpOf(add(S0, w), TODAY).total).n < 5; i++) S0 = add(S0, session(addDays(TODAY, -i), [{ id: 'curl', sets: sets(10, 10, 1) }]))
    const n0 = levelFor(xpOf(S0, TODAY).total).n
    const S = add(S0, w)
    const f = storyFinish(S, w, TODAY)
    expect(n0).toBe(4)
    expect(f.before.n).toBe(4)
    expect(f.after.n).toBe(5)
    expect(f.levelsUp).toBe(1)
    expect(f.chapter.rank).toBe('D')
    expect(f.arcUp).toBe(true)
  })

  it('a workout that beats the shadow wins its boss fight', () => {
    const old = [0, 1, 2, 3].map(i => session(addDays(TODAY, -60 - i * 7), [{ id: 'squat', sets: sets(100, 5, 3) }]))
    const S0 = { workouts: [...old, session(addDays(TODAY, -10), [{ id: 'squat', sets: sets(95, 5, 3) }])] }
    const w = session(TODAY, [{ id: 'squat', sets: sets(105, 5, 3) }])
    const f = storyFinish(add(S0, w), w, TODAY)
    expect(f.bosses.map(b => b.exId)).toEqual(['squat'])
    expect(f.bosses[0].defeated).toBe(true)
  })

  it('a boss already beaten earlier in the window is not won again', () => {
    const old = [0, 1].map(i => session(addDays(TODAY, -60 - i * 7), [{ id: 'squat', sets: sets(100, 5, 3) }]))
    const S0 = { workouts: [...old, session(addDays(TODAY, -5), [{ id: 'squat', sets: sets(110, 5, 3) }])] }
    const w = session(TODAY, [{ id: 'squat', sets: sets(112.5, 5, 3) }])
    expect(storyFinish(add(S0, w), w, TODAY).bosses).toEqual([])
  })

  it('reads nothing for a workout without a day, and never shows XP lost', () => {
    expect(storyFinish({ workouts: [] }, { id: 'x', entries: [] }, TODAY)).toBe(null)
    // A backdated heavy session takes the record off a later day: the scene shows 0, not less.
    const S0 = { workouts: [session('2026-12-01', [{ id: 'squat', sets: sets(100, 5, 1) }]), session('2026-12-10', [{ id: 'squat', sets: sets(105, 5, 1) }])] }
    const w = session('2026-12-05', [{ id: 'squat', sets: sets(120, 5, 1) }])
    const f = storyFinish(add(S0, w), w, TODAY)
    expect(f.xp).toBeGreaterThanOrEqual(0)
  })

  it('reads sessions the way the app saves them: a start and a zone, no day, stored out of order', () => {
    // Finished in the app: no `d`. Logged afterwards for an older date: stored last.
    const app = (id, day, w) => ({ id, start: Date.parse(day + 'T10:00:00Z'), end: Date.parse(day + 'T11:00:00Z'), tz: 'UTC', entries: [{ id: 'squat', sets: sets(w, 5, 3) }] })
    const old = [app('a', addDays(TODAY, -40), 100), app('b', addDays(TODAY, -10), 95)]
    const late = app('c', addDays(TODAY, -50), 90)
    const w = app('d', TODAY, 110)
    const f = storyFinish({ workouts: [...old, late, w] }, w, TODAY)
    expect(f.records.map(r => r.exId)).toEqual(['squat'])
    expect(f.bosses.map(b => b.exId)).toEqual(['squat'])
    // The late entry at 90 is the first squat by day, so day -40 at 100 was already a record.
    expect(f.records[0].prev).toBeGreaterThan(0)
  })
})
