// The form check kept on a set (`set.fc`): numbers only, never the video or landmarks. Whatever
// comes back from storage, a sync or a backup is read through `normaliseRecord`, which keeps only
// what it understands, clamps every number and bounds every list, so a hand-edited or hostile
// backup cannot grow the profile or put odd keys in front of the Coach.
import type { FormCheckRecord, Level, PatternId } from './types.ts'
import { isPatternId, patternOf } from './patterns/index.ts'
import { normaliseReport } from './report.ts'
import { cleanPatternTune } from './limits.ts'

export const MAX_REPS = 40
export const MAX_KEYS = 12
/** One per set, as with a set's video; and one workout holds this many. */
export const WORKOUT_FORM_CHECKS_MAX = 24

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const num = (v: unknown, lo: number, hi: number, d = 2): number | null => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null
  const k = 10 ** d
  return Math.round(Math.min(hi, Math.max(lo, v)) * k) / k
}
const lvl = (v: unknown): Level | null => (v === 0 || v === 1 || v === 2 ? v : null)
const key = (k: string) => /^[a-z][a-z0-9.-]{0,31}$/.test(k)

function mapOf<T>(v: unknown, f: (x: unknown) => T | null): Record<string, T> {
  const out: Record<string, T> = {}
  if (!isObj(v)) return out
  let n = 0
  for (const [k, x] of Object.entries(v)) {
    if (!key(k) || n >= MAX_KEYS * 2) continue
    const y = f(x)
    if (y != null) { out[k] = y; n++ }
  }
  return out
}

export function normaliseRecord(raw: unknown): FormCheckRecord | null {
  if (!isObj(raw) || raw.v !== 1) return null
  const pattern = raw.pattern
  if (!isPatternId(pattern)) return null
  const score = num(raw.score, 0, 100, 0)
  if (score == null || !Array.isArray(raw.reps) || !raw.reps.length) return null
  const reps = raw.reps.slice(0, MAX_REPS).flatMap(r => {
    if (!isObj(r)) return []
    const s = num(r.score, 0, 100, 0)
    const t = Array.isArray(r.t) ? r.t.map(x => num(x, 0, 36000)) : []
    const p = isObj(r.phases) ? r.phases : {}
    if (s == null || t.length !== 3 || t.some(x => x == null)) return []
    return [{
      score: s,
      t: t as [number, number, number],
      phases: { ecc: num(p.ecc, 0, 600) ?? 0, hold: num(p.hold, 0, 600) ?? 0, con: num(p.con, 0, 600) ?? 0, rest: num(p.rest, 0, 600) ?? 0 },
      m: mapOf(r.m, x => num(x, -1e4, 1e4)),
      r: mapOf<Level>(r.r, lvl)
    }]
  })
  if (!reps.length) return null
  const u = mapOf(raw.universal, x => {
    if (!isObj(x)) return null
    const v = num(x.v, -1e4, 1e4), r = lvl(x.r)
    return v == null || r == null ? null : { v, r }
  })
  const sg = isObj(raw.signal) && Array.isArray(raw.signal.q) ? raw.signal : null
  const rec: FormCheckRecord = {
    v: 1,
    at: num(raw.at, 0, 1e14, 0) ?? 0,
    pattern: pattern as PatternId,
    model: raw.model === 'lite' ? 'lite' : 'full',
    view: raw.view === 'side' || raw.view === 'front' || raw.view === '45' ? raw.view : 'unknown',
    viewOk: raw.viewOk !== false,
    calib: raw.calib === 'height' || raw.calib === 'estimated' ? raw.calib : 'none',
    fps: num(raw.fps, 1, 240, 1) ?? 30,
    score,
    reps,
    universal: u
  }
  if (sg) {
    const q = (sg.q as unknown[]).slice(0, 64).map(x => num(x, 0, 255, 0) ?? 0)
    const lo = num(sg.lo, -1e4, 1e4, 1), hi = num(sg.hi, -1e4, 1e4, 1)
    if (q.length >= 8 && lo != null && hi != null) rec.signal = { lo, hi, q }
  }
  const tuned = cleanPatternTune(patternOf(pattern as PatternId), raw.tuned)
  if (Object.keys(tuned).length) rec.tuned = tuned
  if (raw.in3d === true) rec.in3d = true
  if (raw.live === true) rec.live = true
  const report = normaliseReport(raw.report)
  if (report) rec.report = report
  return rec
}

/** The form check on a set row, normalised, or null. */
export const formCheckOf = (set: unknown): FormCheckRecord | null => (isObj(set) ? normaliseRecord(set.fc) : null)

/** The set with `record` on it (a new row; the original is not touched). */
export const withFormCheck = <T extends object>(set: T, record: FormCheckRecord | null): T & { fc?: FormCheckRecord } => {
  const { fc: _old, ...rest } = set as T & { fc?: unknown }
  void _old
  return record ? { ...rest, fc: record } as T & { fc: FormCheckRecord } : rest as T
}

/** How many form checks a saved workout or the session in progress holds. */
export function countFormChecks(workout: { entries?: Array<{ sets?: unknown[] } | null> } | null | undefined): number {
  let n = 0
  for (const e of workout?.entries || []) for (const s of e?.sets || []) if (isObj(s) && isObj(s.fc)) n++
  return n
}
