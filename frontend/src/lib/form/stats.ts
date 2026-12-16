// The Form part of Stats (README "Form check: where it can go next", Using the results): every
// form check of the profile read back as three things. Pure, so the card only draws:
//   - score over time, one line per exercise;
//   - the faults that come up most often, across every check or one exercise's;
//   - fatigue across sets: how the score moves from the first checked set of an exercise in a
//     workout to the next ones, in the workouts where more than one set of it was filmed.
// The records are read through normaliseRecord, like everywhere else, so a hand-edited backup
// gives the same answer here as on the set itself.
import type { FormCheckRecord, Level, PatternId } from './types.ts'
import { normaliseRecord } from './record.ts'
import { patternOf } from './patterns/index.ts'
import { UNIVERSAL_TEXT } from './universal-text.ts'

export interface FormPoint {
  /** ms of the check itself; the workout's date when the record has none. */
  at: number
  /** The workout's day, YYYY-MM-DD. */
  d: string
  score: number
  wid: string
  entry: number
  set: number
}

export interface ExerciseForm {
  exId: string
  /** The pattern of its latest check. */
  pattern: PatternId
  /** Oldest first. */
  points: FormPoint[]
  last: number
  best: number
  mean: number
  /** The last score minus the mean of the ones before it; null with a single check. */
  delta: number | null
}

export interface FaultCount {
  /** Unique across patterns: `pattern:check`, or `*:id` for a universal (set-level or tempo) check. */
  key: string
  id: string
  pattern: PatternId | null
  /** English, translated where it is shown. */
  name: string
  cue: string
  /** Sets where it was a warn or a fail on at least one rep (or at the set level). */
  sets: number
  /** Of those, the sets where it was a fail. */
  fails: number
  /** Sets where it was measured at all. */
  measured: number
}

export interface SetFatigue {
  /** 1-based position of the checked set within the exercise in that workout. */
  n: number
  mean: number
  count: number
}

export interface FormFatigue {
  bySet: SetFatigue[]
  /** Mean of (last checked set − first checked set) over the workouts counted. */
  delta: number
  /** Workouts (exercise blocks) with two or more checked sets. */
  sessions: number
}

export interface FormStats {
  count: number
  exercises: ExerciseForm[]
  faults: FaultCount[]
  fatigue: FormFatigue | null
}

export interface FormStatsOptions {
  /** Only this exercise's checks for faults and fatigue (the score lines always cover all). */
  exId?: string | null
  /** Only checks on or after this ms. */
  from?: number
  /** How many faults to return, most common first. */
  maxFaults?: number
}

/** Sets past this position fold into the last one, so one long day does not make a lonely bar. */
export const FATIGUE_MAX_SETS = 5

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const r1 = (v: number) => Math.round(v * 10) / 10
const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
const dayMs = (d: string) => { const t = Date.parse(d + 'T12:00:00'); return Number.isFinite(t) ? t : 0 }

interface Found { w: Obj; d: string; wid: string; entry: number; set: number; exId: string; fc: FormCheckRecord; at: number }

/** Every form check in `workouts`, oldest first. */
export function allFormChecks(workouts: unknown): Found[] {
  const out: Found[] = []
  for (const w of list(workouts)) {
    if (!isObj(w) || typeof w.d !== 'string') continue
    const d = w.d.slice(0, 10)
    const wid = typeof w.id === 'string' || typeof w.id === 'number' ? String(w.id) : d
    list(w.entries).forEach((e, entry) => {
      if (!isObj(e) || typeof e.id !== 'string') return
      list(e.sets).forEach((s, set) => {
        const fc = isObj(s) ? normaliseRecord(s.fc) : null
        if (fc) out.push({ w, d, wid, entry, set, exId: e.id as string, fc, at: fc.at || dayMs(d) })
      })
    })
  }
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.at - b.at || a.entry - b.entry || a.set - b.set)
}

function scoreLines(found: Found[]): ExerciseForm[] {
  const by = new Map<string, FormPoint[]>()
  const patternBy = new Map<string, PatternId>()
  for (const f of found) {
    patternBy.set(f.exId, f.fc.pattern)
    const pts = by.get(f.exId) || []
    pts.push({ at: f.at, d: f.d, score: f.fc.score, wid: f.wid, entry: f.entry, set: f.set })
    by.set(f.exId, pts)
  }
  const out: ExerciseForm[] = []
  for (const [exId, points] of by) {
    const scores = points.map(p => p.score)
    const last = scores[scores.length - 1] as number
    out.push({
      exId, pattern: patternBy.get(exId) as PatternId, points, last, best: Math.max(...scores), mean: r1(mean(scores)),
      delta: scores.length > 1 ? r1(last - mean(scores.slice(0, -1))) : null
    })
  }
  // The exercise checked most recently first, then the one with more checks.
  const lastAt = (x: ExerciseForm) => (x.points[x.points.length - 1] as FormPoint)
  return out.sort((a, b) => lastAt(b).d.localeCompare(lastAt(a).d) || lastAt(b).at - lastAt(a).at || b.points.length - a.points.length)
}

function faultsOf(found: Found[]): FaultCount[] {
  const by = new Map<string, FaultCount>()
  const add = (key: string, base: () => Omit<FaultCount, 'sets' | 'fails' | 'measured'>, worst: Level | null) => {
    let f = by.get(key)
    if (!f) { f = { ...base(), sets: 0, fails: 0, measured: 0 }; by.set(key, f) }
    f.measured++
    if (worst != null && worst >= 1) { f.sets++; if (worst === 2) f.fails++ }
  }
  for (const { fc } of found) {
    const p = patternOf(fc.pattern)
    const ids = new Set<string>()
    for (const r of fc.reps) for (const k of Object.keys(r.r)) ids.add(k)
    for (const id of ids) {
      const lv = fc.reps.map(r => r.r[id]).filter((l): l is Level => l != null)
      if (!lv.length) continue
      const worst = Math.max(...lv) as Level
      const c = p.checks.find(x => x.id === id)
      if (c) add(p.id + ':' + id, () => ({ key: p.id + ':' + id, id, pattern: p.id, name: c.name, cue: c.cue }), worst)
      else {
        const u = UNIVERSAL_TEXT[id]
        if (u) add('*:' + id, () => ({ key: '*:' + id, id, pattern: null, name: u.name, cue: u.cue }), worst)
      }
    }
    for (const [id, x] of Object.entries(fc.universal)) {
      const u = UNIVERSAL_TEXT[id]
      if (u) add('*:' + id, () => ({ key: '*:' + id, id, pattern: null, name: u.name, cue: u.cue }), x.r)
    }
  }
  return [...by.values()].filter(f => f.sets > 0)
    .sort((a, b) => b.sets - a.sets || b.fails - a.fails || b.sets / b.measured - a.sets / a.measured || a.key.localeCompare(b.key))
}

function fatigueOf(found: Found[]): FormFatigue | null {
  // One block per exercise entry of a workout, its checked sets in row order.
  const blocks = new Map<string, Found[]>()
  for (const f of found) {
    const k = f.wid + '|' + f.entry
    const b = blocks.get(k) || []
    b.push(f)
    blocks.set(k, b)
  }
  const at: number[][] = []
  const deltas: number[] = []
  for (const b of blocks.values()) {
    if (b.length < 2) continue
    b.sort((x, y) => x.set - y.set)
    b.forEach((f, i) => { const n = Math.min(i, FATIGUE_MAX_SETS - 1); (at[n] ||= []).push(f.fc.score) })
    deltas.push((b[b.length - 1] as Found).fc.score - (b[0] as Found).fc.score)
  }
  if (!deltas.length) return null
  const bySet: SetFatigue[] = []
  at.forEach((s, i) => { if (s && s.length) bySet.push({ n: i + 1, mean: r1(mean(s)), count: s.length }) })
  return { bySet, delta: r1(mean(deltas)), sessions: deltas.length }
}

/** The numbers behind Stats' Form part, from the profile's workouts. */
export function formStats(workouts: unknown, opts: FormStatsOptions = {}): FormStats {
  const from = opts.from ?? 0
  const found = allFormChecks(workouts).filter(f => f.at >= from)
  const mine = opts.exId ? found.filter(f => f.exId === opts.exId) : found
  return {
    count: found.length,
    exercises: scoreLines(found),
    faults: faultsOf(mine).slice(0, opts.maxFaults ?? 5),
    fatigue: fatigueOf(mine)
  }
}

/** Whether the profile holds any form check at all (cheap: stops at the first). */
export function hasFormChecks(workouts: unknown): boolean {
  for (const w of list(workouts)) {
    if (!isObj(w)) continue
    for (const e of list(w.entries)) {
      if (!isObj(e)) continue
      for (const s of list(e.sets)) if (isObj(s) && normaliseRecord(s.fc)) return true
    }
  }
  return false
}
