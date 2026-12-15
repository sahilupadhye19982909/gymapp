// How form changes from one filmed set of an exercise to the next. Pure, shared by the app, the
// Coach's payload and the MCP tools, so all three say the same thing.
import type { FormCheckRecord, Level } from './types.ts'

export interface CheckTrend { id: string; was: number; now: number; change: 'better' | 'worse' | 'same' }
export interface Trend {
  /** How many earlier form checks were compared. */
  n: number
  /** This score minus the mean of the earlier ones, in points. */
  scoreDelta: number
  /** This score minus the most recent earlier one. */
  lastDelta: number
  direction: 'up' | 'down' | 'flat'
  checks: CheckTrend[]
}

const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length

/** Mean penalty level (0 pass .. 2 fail) of a check over a record's reps, or null if never measured. */
export function checkLevel(rec: FormCheckRecord, id: string): number | null {
  const v: Level[] = []
  for (const r of rec.reps) { const l = r.r[id]; if (l != null) v.push(l) }
  return v.length ? mean(v) : null
}

/** `earlier` are the previous records of the same exercise, oldest first. */
export function trendOf(now: FormCheckRecord, earlier: FormCheckRecord[]): Trend | null {
  const prev = earlier.filter(p => p.pattern === now.pattern)
  if (!prev.length) return null
  const scoreDelta = now.score - mean(prev.map(p => p.score))
  const lastDelta = now.score - (prev[prev.length - 1] as FormCheckRecord).score
  const ids = new Set<string>()
  for (const r of now.reps) for (const k of Object.keys(r.r)) ids.add(k)
  const checks: CheckTrend[] = []
  for (const id of ids) {
    const n = checkLevel(now, id)
    const w = prev.map(p => checkLevel(p, id)).filter((x): x is number => x != null)
    if (n == null || !w.length) continue
    const was = mean(w)
    checks.push({ id, was: Math.round(was * 100) / 100, now: Math.round(n * 100) / 100, change: n < was - 0.2 ? 'better' : n > was + 0.2 ? 'worse' : 'same' })
  }
  return {
    n: prev.length, scoreDelta: Math.round(scoreDelta * 10) / 10, lastDelta: Math.round(lastDelta * 10) / 10,
    direction: scoreDelta >= 3 ? 'up' : scoreDelta <= -3 ? 'down' : 'flat', checks
  }
}
