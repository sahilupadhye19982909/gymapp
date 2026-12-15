// Form checks on logged sets (docs/FORM_CHECK.md): where a record goes, how a set's is read back,
// and the earlier ones of an exercise for its trend. The same shape as lib/set-videos.js: the
// record is a field of the set row itself (`fc`), so it syncs, backs up and exports with the row,
// goes with a removed set or deleted workout, and is not carried by a copied set
// (lib/history/row-edit.ts NOT_COPIED). Numbers only: never the video or the landmarks.
import { normaliseRecord, WORKOUT_FORM_CHECKS_MAX, countFormChecks } from './record.ts'
import { patternFor } from './exercise-pattern.ts'
import { sameWorkout } from '../workout-date.ts'
import { stampWorkout } from '../sync-merge.ts'

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v)
const list = v => (Array.isArray(v) ? v : [])

/** Every set of a workout (saved, or the session in progress) that has a form check, in row order:
 *  [{ entry, set, exId, fc }]. */
export function workoutFormChecks(w) {
  const out = []
  list(isObj(w) ? w.entries : null).forEach((e, entry) => {
    list(isObj(e) ? e.sets : null).forEach((s, set) => {
      const fc = isObj(s) ? normaliseRecord(s.fc) : null
      if (fc) out.push({ entry, set, exId: e.id, fc })
    })
  })
  return out
}

/** A saved set's form check, or null. */
export const formCheckAt = (w, entry, set) => {
  const s = list(isObj(w) ? list(w.entries)[entry]?.sets : null)[set]
  return isObj(s) ? normaliseRecord(s.fc) : null
}

/** Puts `record` on set `set` of entry `entry` of the session in progress (state.active). One per
 *  set: doing it again replaces it. Made for useStore's update(). Returns 'added', 'replaced',
 *  'full' (the workout holds as many as it may) or 'gone'. */
export function attachFormCheck(state, { entry, set }, record) {
  const row = isObj(state?.active) ? list(state.active.entries)[entry]?.sets?.[set] : null
  if (!isObj(row)) return 'gone'
  const rec = normaliseRecord(record)
  if (!rec) return 'gone'
  const had = isObj(row.fc)
  if (!had && countFormChecks(state.active) >= WORKOUT_FORM_CHECKS_MAX) return 'full'
  row.fc = rec
  return had ? 'replaced' : 'added'
}

/** Takes the form check off a set of the session in progress. Returns whether anything changed. */
export function detachFormCheck(state, { entry, set }) {
  const row = isObj(state?.active) ? list(state.active.entries)[entry]?.sets?.[set] : null
  if (!isObj(row) || !('fc' in row)) return false
  delete row.fc
  return true
}

/** The same for a saved workout `w` (History): found in the state by its identity and stamped like
 *  any edit of a saved workout, so the sync keeps the version edited last. */
export function attachSavedFormCheck(state, w, { entry, set }, record, now = Date.now()) {
  const rec = list(state?.workouts).find(x => isObj(x) && sameWorkout(x, w))
  const row = rec ? list(rec.entries)[entry]?.sets?.[set] : null
  if (!isObj(row)) return 'gone'
  const norm = normaliseRecord(record)
  if (!norm) return 'gone'
  const had = isObj(row.fc)
  if (!had && countFormChecks(rec) >= WORKOUT_FORM_CHECKS_MAX) return 'full'
  row.fc = norm
  stampWorkout(rec, now)
  return had ? 'replaced' : 'added'
}

export function removeSavedFormCheck(state, w, { entry, set }, now = Date.now()) {
  const rec = list(state?.workouts).find(x => isObj(x) && sameWorkout(x, w))
  const row = rec ? list(rec.entries)[entry]?.sets?.[set] : null
  if (!isObj(row) || !('fc' in row)) return false
  delete row.fc
  stampWorkout(rec, now)
  return true
}

/** The Coach's report, written onto a set's existing form check (the session in progress when
 *  `w` is null, else the saved workout). Returns whether it landed. */
export function setFormCheckReport(state, w, at, report, now = Date.now()) {
  const rec = w ? list(state?.workouts).find(x => isObj(x) && sameWorkout(x, w)) : state?.active
  const row = isObj(rec) ? list(rec.entries)[at.entry]?.sets?.[at.set] : null
  const fc = isObj(row) ? normaliseRecord(row.fc) : null
  if (!fc) return false
  row.fc = report == null ? (({ report: _r, ...rest }) => rest)(fc) : { ...fc, report }
  if (w) stampWorkout(rec, now)
  return true
}

/** Where the form check made at `at` (a record's `at`) sits: in the session in progress or a saved
 *  workout. { w (null for the session in progress), entry, set, row, exId } or null. */
export function locateCheck(state, at) {
  const find = w => {
    for (const [entry, e] of list(isObj(w) ? w.entries : null).entries()) {
      for (const [set, row] of list(isObj(e) ? e.sets : null).entries()) {
        if (isObj(row) && isObj(row.fc) && row.fc.at === at) return { entry, set, row, exId: e.id }
      }
    }
    return null
  }
  const live = find(state?.active)
  if (live) return { w: null, ...live }
  for (const w of list(state?.workouts)) { const hit = find(w); if (hit) return { w, ...hit }; }
  return null
}

/** The Coach's report onto the check made at `at`, wherever that set is now (a session finished
 *  while the Coach was thinking has moved it into History). Returns whether it landed. */
export function setReportByAt(state, at, report, now = Date.now()) {
  const hit = locateCheck(state, at)
  if (!hit) return false
  return setFormCheckReport(state, hit.w, { entry: hit.entry, set: hit.set }, report, now)
}

/** Every saved form check of exercise `exId`, oldest first: [{ w, entry, set, d, start, fc }]. The
 *  workout in progress is not history yet. */
export function formChecksFor(state, exId) {
  const out = []
  for (const w of list(state?.workouts)) {
    if (!isObj(w)) continue
    for (const c of workoutFormChecks(w)) if (c.exId === exId) out.push({ w, entry: c.entry, set: c.set, d: w.d || '', start: Number(w.start) || 0, fc: c.fc })
  }
  return out.sort((a, b) => a.d.localeCompare(b.d) || a.start - b.start || a.entry - b.entry || a.set - b.set)
}

/** The earlier checks of the same exercise before `before` (a record's `at`), for its trend. */
export const earlierChecks = (state, exId, beforeAt) =>
  formChecksFor(state, exId).map(x => x.fc).filter(fc => !beforeAt || fc.at < beforeAt)

/** What Form Check needs to know about an exercise object of the app ({ id, n, eq, tg, ... }). */
export const exerciseLike = ex => ({ id: ex?.id, name: ex?.n, category: ex?.cat ?? null, equipment: ex?.eq ?? null, target: ex?.tg ?? null })
export const patternOfExercise = ex => patternFor(exerciseLike(ex))
