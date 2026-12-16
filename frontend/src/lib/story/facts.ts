// Story mode (docs/dev/STORY.md): the facts every other part of the story is read from.
//
// Nothing here is stored. Each training day is boiled down to a few numbers that do not depend on
// the profile's unit (sets, exercises, minutes, records), so a lifter in kg and one in lb level up
// at the same pace, and two devices, a restored backup or an import all tell the same story. A
// deleted workout simply takes its part of the story with it.
//
// RECORDS. A record is a session whose estimated 1RM for an exercise beats every earlier one
// (lib/onerm.ts e1rmSeries, read the way the exercise is logged today). The first session of an
// exercise is a baseline, not a record. Worked out from the sets rather than from the `prs` that
// Finish writes, because imported history is filed with `prs: []` on purpose.
import { e1rmSeries, formulaOf } from '../onerm.ts'
import type { E1rmPoint } from '../../types/training.ts'
import { isWarmupRow } from '../workout-model.ts'
import { doneUnits, workoutDay, workoutDuration } from '../history/volume.ts'
import type { ISODate, State, Workout } from '../../types/model.ts'

/** One calendar day with training on it. */
export interface DayFacts {
  day: ISODate
  /** Sessions logged that day. */
  sessions: number
  /** Work sets done (warm-ups left out), a unilateral row counting once per side. */
  sets: number
  /** Different exercises with at least one work set done. */
  exercises: number
  /** Exercises whose estimated 1RM went past every earlier session's. */
  records: number
  /** Minutes in the gym, from the sessions that have a clock. */
  minutes: number
  /** How many of the day's sessions have a clock. */
  timed: number
}

/** A session longer than this is a timer left running, not training (as in lib/lifetime.js). */
export const LONGEST_MS = 6 * 3600e3
/** Work sets above this in one session earn nothing more: a typo or a test, not a workout. */
export const SET_CAP = 40

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
export const isDay = (v: unknown): v is ISODate => typeof v === 'string' && DAY_RE.test(v)

/** `iso` moved by `n` days. Noon local, so a change of clocks cannot shift the day. */
export function addDays(iso: ISODate, n: number): ISODate {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

/** A small stable hash (FNV-1a), for picks that must come out the same on every device. */
export function hash(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

export function median(xs: number[]): number {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/** Work sets done in one session, warm-ups left out. */
export function workSets(w: Workout): number {
  let n = 0
  for (const e of w?.entries || []) for (const s of e?.sets || []) if (s && !isWarmupRow(s)) n += doneUnits(s)
  return n
}

/** The ids of the exercises a session did at least one work set of. */
export function trainedExercises(w: Workout): string[] {
  const out = new Set<string>()
  for (const e of w?.entries || []) {
    if (!e || typeof e.id !== 'string') continue
    if ((e.sets || []).some(s => s && !isWarmupRow(s) && doneUnits(s) > 0)) out.add(e.id)
  }
  return [...out]
}

/** Minutes of one session, or null when it has no believable clock. */
export function sessionMinutes(w: Workout): number | null {
  const ms = workoutDuration(w)
  return ms >= 60000 && ms <= LONGEST_MS ? ms / 60000 : null
}

/** The finished sessions with a readable day, oldest first. */
export function datedWorkouts(S: Partial<State> | null | undefined): { w: Workout; day: ISODate }[] {
  const list = Array.isArray(S?.workouts) ? S.workouts : []
  const out: { w: Workout; day: ISODate }[] = []
  for (const w of list) {
    const day = w ? workoutDay(w) : null
    if (day) out.push({ w, day })
  }
  // Stable: sessions of the same day keep their order.
  return out.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : (Number(a.w.start) || 0) - (Number(b.w.start) || 0)))
}

/** A record: the new best estimate, and the one it beat. In the profile's unit. */
// The app saves a session with its start and zone, not a day (lib/history.ts workoutDay reads the
// day back), and lib/onerm.ts e1rmSeries reads the workouts in the order they were stored, which a
// session logged later breaks. The story reads its estimates from `S` with the workouts in day
// order, each carrying its day as `d`. Kept per state: every part of the story reads it.
const datedCache = new WeakMap<object, State>()
function datedState(S: State): State {
  const hit = datedCache.get(S)
  if (hit) return hit
  const workouts = datedWorkouts(S).map(({ w, day }) => (w.d === day ? w : { ...w, d: day }))
  const out = { ...S, workouts }
  datedCache.set(S, out)
  return out
}

/** The estimated 1RM of an exercise, one point per session that has one, oldest day first. */
export const e1rmByDay = (S: State, exId: string, formula: string = formulaOf(S)): E1rmPoint[] =>
  e1rmSeries(datedState(S), exId, formula)

export interface RecordHit { est: number; prev: number }

/** { [day]: { [exercise id]: the record set that day } }. */
export function recordDays(S: State): Map<ISODate, Map<string, RecordHit>> {
  const out = new Map<ISODate, Map<string, RecordHit>>()
  const ids = new Set<string>()
  for (const { w } of datedWorkouts(S)) for (const id of trainedExercises(w)) ids.add(id)
  const formula = formulaOf(S)
  for (const id of ids) {
    let best = -Infinity
    for (const p of e1rmByDay(S, id, formula)) {
      if (!isDay(p.d) || !(p.y > 0)) continue
      if (best > 0 && p.y > best) {
        const day = out.get(p.d) || new Map<string, RecordHit>()
        const had = day.get(id)
        // Two sessions on one day: the day's record is the higher, over the best before the day.
        day.set(id, { est: Math.max(p.y, had?.est || 0), prev: had ? had.prev : best })
        out.set(p.d, day)
      }
      if (p.y > best) best = p.y
    }
  }
  return out
}

// Read back on every render: worth keeping while the list of workouts is the same list.
interface Read { formula: unknown; days: DayFacts[]; records: Map<ISODate, Map<string, RecordHit>> }
const cache = new WeakMap<object, Read>()
const EMPTY: Read = { formula: null, days: [], records: new Map() }

function read(S: State | null | undefined): Read {
  const list = S?.workouts
  if (!S || !Array.isArray(list) || !list.length) return EMPTY
  const hit = cache.get(list)
  if (hit && hit.formula === S.oneRmFormula) return hit
  const records = recordDays(S)
  const byDay = new Map<ISODate, DayFacts & { ex: Set<string> }>()
  for (const { w, day } of datedWorkouts(S)) {
    let f = byDay.get(day)
    if (!f) {
      f = { day, sessions: 0, sets: 0, exercises: 0, records: records.get(day)?.size || 0, minutes: 0, timed: 0, ex: new Set() }
      byDay.set(day, f)
    }
    f.sessions++
    f.sets += workSets(w)
    for (const id of trainedExercises(w)) f.ex.add(id)
    const min = sessionMinutes(w)
    if (min !== null) { f.minutes += min; f.timed++ }
  }
  const days = [...byDay.values()].map(({ ex, ...f }) => ({ ...f, exercises: ex.size, minutes: Math.round(f.minutes) }))
  const out = { formula: S.oneRmFormula, days, records }
  cache.set(list, out)
  return out
}

/** One DayFacts per day with training, oldest first. */
export const dayFacts = (S: State | null | undefined): DayFacts[] => read(S).days

/** The records of every day, as recordDays reads them (kept with dayFacts). */
export const recordsByDay = (S: State | null | undefined): Map<ISODate, Map<string, RecordHit>> => read(S).records
