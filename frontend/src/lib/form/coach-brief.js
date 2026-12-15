// What the Coach is told about one form check: numbers and names, nothing else. Built here from the
// saved record (never the video, never the landmarks) so the same facts the screen shows are the
// ones the Coach writes around, and the Coach's validator can hold its answer to them. The server
// and the phone's own Coach both take this object and bound it again (api/coach/core/payload.js).
import { localReport } from './local-report.ts'
import { trendOf } from './trend.ts'
import { patternOf } from './patterns/index.ts'

/** Checks whose failure is about safety, not style: a rounded or arched back under load. A set
 *  with one of these failing is never told to add weight. */
export const SAFETY_CHECKS = ['back-round', 'back-arch']

const r1 = v => Math.round(v * 10) / 10

/**
 * @param {{ record: object, exercise: {id:string,name:string}, set: {w?:number,r?:number,rir?:number,rpe?:number},
 *           earlier?: object[], unit?: string }} o
 */
export function briefOf({ record, exercise, set = {}, earlier = [], unit = 'kg' }) {
  const rep = localReport(record)
  const trend = trendOf(record, earlier)
  const p = patternOf(record.pattern)
  return {
    exercise: { id: exercise.id, name: exercise.name, pattern: record.pattern, patternName: p.name },
    set: {
      unit, ...(Number.isFinite(set.w) ? { w: set.w } : {}), ...(Number.isFinite(set.r) ? { r: set.r } : {}),
      ...(Number.isFinite(set.rir) ? { rir: set.rir } : {}), ...(Number.isFinite(set.rpe) ? { rpe: set.rpe } : {})
    },
    score: record.score,
    view: record.view, viewOk: record.viewOk, calib: record.calib,
    reps: record.reps.map(r => r.score),
    faults: rep.faults.slice(0, 6).map(f => ({
      check: f.id, name: f.name, reps: f.reps, level: f.level,
      worst: { m: r1(f.worst.m), target: r1(f.worst.target), unit: f.worst.unit }, cost: f.cost,
      ...(SAFETY_CHECKS.includes(f.id) && f.level === 2 ? { safety: true } : {})
    })),
    fatigue: rep.fatigue,
    tempo: { target: p.tempo, reps: rep.tempo.reps.map(t => ({ rep: t.rep, ecc: r1(t.ecc), hold: r1(t.hold), con: r1(t.con) })) },
    universal: Object.fromEntries(Object.entries(record.universal).map(([k, v]) => [k, { v: r1(v.v), r: v.r }])),
    trend: trend ? { n: trend.n, scoreDelta: trend.scoreDelta, lastDelta: trend.lastDelta, direction: trend.direction, checks: trend.checks.filter(c => c.change !== 'same').slice(0, 6) } : null
  }
}
