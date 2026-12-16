// Your own limits for the checks (README, Form check: Using the results): a check's warn and fail
// thresholds moved for your body and style, or the check switched off. The checks are data
// (patterns/index.ts), so this is a partial pattern merged over the built-in one and the engine
// runs unchanged.
//
// Stored in the profile as S.formLimits = { [patternId]: { [checkId]: Tune } }: a plain setting
// that syncs, backs up and exports like the height. Only what differs from the built-in check is
// kept. A form check carries the tune it was scored with (record.tuned), so an old result keeps
// explaining itself after the limits change again.
import type { Check, Pattern, PatternId } from './types.ts'
import { patternOf, isPatternId } from './patterns/index.ts'

export interface Tune { off?: true; warn?: number; fail?: number }
export type PatternTune = Record<string, Tune>
export type Limits = Partial<Record<PatternId, PatternTune>>

/** The values a threshold may take, by the check's unit: wide enough for any body, narrow
 *  enough that a typo cannot make a check meaningless. */
export const BOUNDS: Record<Check['unit'], [number, number]> = { deg: [0, 180], cm: [-60, 60], '%': [0, 100], x: [0, 5] }
/** The step of the number fields, by unit. */
export const STEP: Record<Check['unit'], number> = { deg: 1, cm: 0.5, '%': 0.5, x: 0.05 }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const round = (v: number) => Math.round(v * 100) / 100

/** Whether warn and fail are in the order the check's comparison needs (fail past warn). */
export const ordered = (op: Check['op'], warn: number, fail: number) => (op === '<=' ? warn <= fail : warn >= fail)

/** One check's tune, cleaned against the check: numbers in bounds and in order, anything equal to
 *  the built-in value dropped. Null when nothing is left. */
export function cleanTune(c: Check, raw: unknown): Tune | null {
  if (!isObj(raw)) return null
  const [lo, hi] = BOUNDS[c.unit]
  const num = (v: unknown) => (fin(v) && v >= lo && v <= hi ? round(v) : null)
  const warn = num(raw.warn) ?? c.warn, fail = num(raw.fail) ?? c.fail
  const out: Tune = {}
  if (raw.off === true) out.off = true
  if (ordered(c.op, warn, fail)) {
    if (warn !== c.warn) out.warn = warn
    if (fail !== c.fail) out.fail = fail
  }
  return Object.keys(out).length ? out : null
}

/** A pattern's tune, cleaned: known checks only, and never every check off (a set would then be
 *  scored on tempo alone; the switches are dropped instead). */
export function cleanPatternTune(p: Pattern, raw: unknown): PatternTune {
  const out: PatternTune = {}
  if (!isObj(raw)) return out
  for (const c of p.checks) {
    const tn = cleanTune(c, raw[c.id])
    if (tn) out[c.id] = tn
  }
  if (p.checks.length && p.checks.every(c => out[c.id]?.off)) {
    for (const id of Object.keys(out)) {
      const { off: _off, ...rest } = out[id] as Tune
      void _off
      if (Object.keys(rest).length) out[id] = rest
      else delete out[id]
    }
  }
  return out
}

/** The whole S.formLimits, cleaned. */
export function normaliseLimits(raw: unknown): Limits {
  const out: Limits = {}
  if (!isObj(raw)) return out
  for (const [id, v] of Object.entries(raw)) {
    if (!isPatternId(id)) continue
    const tn = cleanPatternTune(patternOf(id), v)
    if (Object.keys(tn).length) out[id] = tn
  }
  return out
}

/** The profile's tune for one pattern (empty when it has none). */
export const limitsOf = (S: unknown, pattern: string): PatternTune =>
  isPatternId(pattern) ? cleanPatternTune(patternOf(pattern), isObj(S) && isObj(S.formLimits) ? S.formLimits[pattern] : null) : {}

/** The pattern with a tune applied: switched-off checks left out, thresholds moved. */
export function tunedPattern(p: Pattern, tune: PatternTune | null | undefined): Pattern {
  const tn = tune ? cleanPatternTune(p, tune) : {}
  if (!Object.keys(tn).length) return p
  return {
    ...p,
    checks: p.checks.filter(c => !tn[c.id]?.off).map(c => {
      const x = tn[c.id]
      return x && (x.warn != null || x.fail != null) ? { ...c, warn: x.warn ?? c.warn, fail: x.fail ?? c.fail } : c
    })
  }
}

/** The pattern a saved record was scored against: its own tune applied. */
export const patternOfRecord = (rec: { pattern: string; tuned?: PatternTune | null }): Pattern =>
  tunedPattern(patternOf(rec.pattern), rec.tuned)

/** The checks a record's tune switched off, as built-in checks (for "switched off" notes). */
export const offChecks = (rec: { pattern: string; tuned?: PatternTune | null }): Check[] => {
  const tn = rec.tuned ? cleanPatternTune(patternOf(rec.pattern), rec.tuned) : {}
  return patternOf(rec.pattern).checks.filter(c => tn[c.id]?.off)
}

// ---- Edits, for useStore's update() (they mutate the draft `s`) ----

function store(s: Obj, pattern: PatternId, tn: PatternTune) {
  const all = normaliseLimits(s.formLimits)
  if (Object.keys(tn).length) all[pattern] = tn
  else delete all[pattern]
  if (Object.keys(all).length) s.formLimits = all
  else delete s.formLimits
}

/** Changes one check: `change` is merged over its current tune (`off: false` switches it back on,
 *  a number equal to the built-in one goes back to it). Returns whether the stored tune changed. */
export function setLimit(s: Obj, pattern: string, checkId: string, change: { off?: boolean; warn?: number; fail?: number }): boolean {
  if (!isPatternId(pattern)) return false
  const p = patternOf(pattern)
  if (!p.checks.some(c => c.id === checkId)) return false
  const before = limitsOf(s, pattern)
  const cur: Obj = { ...(before[checkId] || {}) }
  if (change.off === true) cur.off = true
  if (change.off === false) delete cur.off
  if (change.warn !== undefined) cur.warn = change.warn
  if (change.fail !== undefined) cur.fail = change.fail
  const next = cleanPatternTune(p, { ...before, [checkId]: cur })
  if (JSON.stringify(next) === JSON.stringify(before)) return false
  store(s, pattern, next)
  return true
}

/** Puts every check of a pattern back to its built-in limits. */
export function resetLimits(s: Obj, pattern: string): boolean {
  if (!isPatternId(pattern) || !Object.keys(limitsOf(s, pattern)).length) return false
  store(s, pattern, {})
  return true
}
