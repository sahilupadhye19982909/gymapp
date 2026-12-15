// Asking the Coach for a written report on one form check, and putting the answer on the set.
// Runs outside any sheet: closing the sheet while the Coach thinks does not lose the answer, and
// it finds the set again by the record's `at` (a session finished meanwhile has moved it into
// History). Only the numbers (coach-brief.js) go out; see api/coach/core/formcheck.js for what
// comes back and what is held to.
import { briefOf } from './coach-brief.js'
import { locateCheck, earlierChecks, setReportByAt } from './flow.js'

export const POLL_MS = 2500
export const MAX_WAIT_MS = 150000

const running = new Map()   // record.at -> Promise
/** The report already being asked for on this check, if any, so a reopened sheet can wait on it. */
export const reportInFlight = at => running.get(at) || null

/** The brief for the check made at `at`, from what is in the state now, or null if it is gone. */
export function briefFor(S, at, exerciseName) {
  const hit = locateCheck(S, at)
  if (!hit) return null
  const row = hit.row
  return briefOf({
    record: row.fc, exercise: { id: hit.exId, name: exerciseName }, unit: S.unit === 'lb' ? 'lb' : 'kg',
    set: { w: row.w, r: row.r, rir: row.rir, rpe: row.rpe },
    earlier: earlierChecks(S, hit.exId, at)
  })
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

/**
 * @param deps { request(brief, at), status(), resolve(body), apply(at, report) => boolean, sleep? }
 * @returns {Promise<{ ok: true, report: object } | { ok: false, errorClass: string, detail?: string }>}
 */
export function askForReport({ brief, at }, deps) {
  const existing = running.get(at)
  if (existing) return existing
  const wait = deps.sleep || sleep
  const run = (async () => {
    const started = await deps.request(brief, at)
    const id = started?.job?.id
    const t0 = Date.now()
    while (Date.now() - t0 < (deps.maxWait ?? MAX_WAIT_MS)) {
      await wait(deps.pollMs ?? POLL_MS)
      let s = null
      try { s = await deps.status() } catch { continue }
      const p = s?.pending
      if (p && p.kind === 'formcheck' && p.ref?.at === at && (!id || p.id === id) && p.report) {
        const report = { ...p.report, at: Date.now() }
        const landed = deps.apply(at, report)
        try { await deps.resolve({ id: p.id, accepted: ['formcheck'] }) } catch { /* it expires by itself */ }
        return landed ? { ok: true, report } : { ok: false, errorClass: 'gone' }
      }
      if (!s?.job && s?.last && (!id || s.last.id === id) && s.last.outcome && s.last.outcome !== 'ready') {
        return { ok: false, errorClass: s.last.errorClass || 'internal', detail: s.lastError?.detail || null }
      }
    }
    return { ok: false, errorClass: 'timeout' }
  })().finally(() => { running.delete(at) })
  running.set(at, run)
  return run
}

export { setReportByAt }
