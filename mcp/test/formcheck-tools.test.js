import { describe, test, expect, beforeEach } from 'vitest'
import { _seedStateForTests } from '../src/state.js'
import { listFormChecks, getFormCheck, compareFormChecks, allChecks } from '../src/formcheck-tools.js'
import { ALL_TOOLS, toolAllowed } from '../src/server.js'
import { analyse } from '../../frontend/src/lib/form/engine.ts'
import { synthClip, ph } from '../../frontend/src/lib/form/test-synth.js'

const rec = (swing, at) => {
  const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2 + swing * ph(t, 3), arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
  const r = analyse({ clip, pattern: 'arm', heightCm: 175, at })
  if (!r.ok) throw new Error(r.reason)
  return r.record
}
const wk = (id, d, fc, extra = {}) => ({ id, d, start: Date.parse(d), name: 'Arms', entries: [{ id: '0294', sets: [{ w: 14, r: 10, rir: 2, done: true, ...(fc ? { fc } : {}) }, { w: 14, r: 9, done: true }] }], ...extra })
const state = () => ({
  unit: 'kg',
  workouts: [
    wk('w1', '2026-10-01', rec(0, 1000)),
    wk('w2', '2026-10-08', rec(25, 2000)),
    wk('w3', '2026-10-15', null),
    wk('w4', '2026-10-22', { ...rec(25, 3000), report: { summary: 'Swing again.', faults: [], fatigue: null, trend: null, cue: 'Ribs down.', drill: '', load: 'keep', loadWhy: null, at: 3001 } })
  ],
  customEx: []
})

beforeEach(() => _seedStateForTests(state()))

describe('list_form_checks', () => {
  test('newest first, with the score, the worst fault and nothing about video or landmarks', () => {
    const r = listFormChecks.handler({})
    expect(r.total_count).toBe(3)
    expect(r.form_checks.map(c => c.date)).toEqual(['2026-10-22', '2026-10-08', '2026-10-01'])
    expect(r.form_checks[0]).toMatchObject({ check_id: 'w4:0:0', exercise_id: '0294', set_number: 1, weight: 14, reps: 10, rir: 2, unit: 'kg', has_coach_report: true })
    expect(r.form_checks[0].top_fault.check).toBe('torso-swing')
    expect(r.form_checks[2].top_fault).toBeUndefined()
    expect(r.form_checks[0].rep_scores).toHaveLength(4)
    expect(JSON.stringify(r)).not.toMatch(/landmark|"lm"|"signal"|blob:/)
  })
  test('filters and limits, and says when it cut the list', () => {
    expect(listFormChecks.handler({ from: '2026-10-05', to: '2026-10-10' }).form_checks.map(c => c.workout_id)).toEqual(['w2'])
    expect(listFormChecks.handler({ exercise_id: 'nope' }).total_count).toBe(0)
    const cut = listFormChecks.handler({ limit: 1 })
    expect(cut).toMatchObject({ returned_count: 1, truncated: true })
  })
  test('without a synced state it says so, like the other tools', () => {
    _seedStateForTests(null)
    expect(listFormChecks.handler({}).error).toMatch(/no synced state/)
  })
})

describe('get_form_check', () => {
  test('the full reading: ranked faults, fatigue, tempo, trend against earlier checks, the Coach report', () => {
    const r = getFormCheck.handler({ check_id: 'w4:0:0' })
    expect(r.faults[0]).toMatchObject({ check: 'torso-swing', level: 'fail' })
    expect(r.faults[0].worst.m).toBeGreaterThan(r.faults[0].worst.target)
    expect(r.tempo.reps).toHaveLength(4)
    expect(r.reps[0].checks['torso-swing']).toBeDefined()
    expect(r.trend.earlier_checks).toBe(2)
    expect(r.coach_report.cue).toBe('Ribs down.')
    expect(r.set_checks).toBeDefined()
  })
  test('the first check has no trend; a wrong id is a not-found error', () => {
    expect(getFormCheck.handler({ check_id: 'w1:0:0' }).trend).toBeNull()
    expect(() => getFormCheck.handler({ check_id: 'zzz:9:9' })).toThrow(/no form check/)
  })
})

describe('compare_form_checks', () => {
  test('the latest against the one before, by exercise', () => {
    const r = compareFormChecks.handler({ exercise_id: '0294' })
    expect(r.earlier.check_id).toBe('w2:0:0')
    expect(r.later.check_id).toBe('w4:0:0')
    expect(r.days_apart).toBe(14)
    expect(r.checks.find(c => c.check === 'torso-swing').change).toBe('same')
  })
  test('two named checks, in either order, show what got better', () => {
    const r = compareFormChecks.handler({ a: 'w2:0:0', b: 'w1:0:0' })
    expect(r.earlier.check_id).toBe('w1:0:0')
    expect(r.score_change).toBeLessThan(0)
    expect(r.checks.find(c => c.check === 'torso-swing').change).toBe('worse')
  })
  test('asks for what it needs', () => {
    expect(() => compareFormChecks.handler({})).toThrow(/exercise_id/)
    expect(() => compareFormChecks.handler({ a: 'w1:0:0' })).toThrow(/both/)
    _seedStateForTests({ ...state(), workouts: [wk('w1', '2026-10-01', rec(0, 1))] })
    expect(() => compareFormChecks.handler({ exercise_id: '0294' })).toThrow(/needs two/)
  })
})

describe('as MCP tools', () => {
  test('registered, read only, and offered to a token that may see workouts', () => {
    for (const name of ['list_form_checks', 'get_form_check', 'compare_form_checks']) {
      expect(ALL_TOOLS.some(t => t.name === name)).toBe(true)
      expect(toolAllowed(name, { workouts: 'view' })).toBe(true)
      expect(toolAllowed(name, { plans: 'view' })).toBe(false)
      expect(toolAllowed(name, { workouts: 'off' })).toBe(false)
    }
  })
  test('a workout without an id is skipped, not guessed', () => {
    _seedStateForTests({ unit: 'kg', workouts: [{ d: '2026-10-01', entries: [{ id: '0294', sets: [{ fc: rec(0, 1) }] }] }] })
    expect(allChecks({ workouts: [{ d: '2026-10-01', entries: [{ id: '0294', sets: [{ fc: rec(0, 1) }] }] }] })).toEqual([])
  })
})
