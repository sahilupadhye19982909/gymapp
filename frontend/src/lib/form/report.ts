// The Coach's written report on a form check, as kept in `set.fc.report`. The Coach's own
// validator (api/coach/core/validate.js validateFormCheck) checks it on the way in; this reads it
// again on the way out of storage, a sync or a backup, so a hand-edited file cannot put a long
// text or an unknown load call in front of the screen or the next prompt.
export const LOAD_CALLS = ['keep', 'add', 'drop'] as const
export type LoadCall = (typeof LOAD_CALLS)[number]

export interface FormCheckReport {
  summary: string
  faults: Array<{ check: string; reps: number[]; why: string }>
  fatigue: string | null
  trend: string | null
  cue: string
  drill: string
  load: LoadCall
  loadWhy: string | null
  /** The load call was lowered to what the numbers allow (see the validator). */
  clamped?: boolean
  at: number
}

export const REPORT_MAX = { summary: 700, why: 400, line: 400, cue: 240, drill: 400, faults: 4, reps: 40 }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, n: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null)

export function normaliseReport(raw: unknown): FormCheckReport | null {
  if (!isObj(raw)) return null
  const summary = str(raw.summary, REPORT_MAX.summary)
  const cue = str(raw.cue, REPORT_MAX.cue)
  const load = LOAD_CALLS.find(l => l === raw.load)
  if (!summary || !cue || !load) return null
  const faults = (Array.isArray(raw.faults) ? raw.faults : []).slice(0, REPORT_MAX.faults).flatMap(f => {
    if (!isObj(f)) return []
    const check = typeof f.check === 'string' && /^[a-z][a-z0-9.-]{0,31}$/.test(f.check) ? f.check : null
    const why = str(f.why, REPORT_MAX.why)
    if (!check || !why) return []
    const reps = (Array.isArray(f.reps) ? f.reps : []).filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= REPORT_MAX.reps).slice(0, REPORT_MAX.reps)
    return [{ check, reps, why }]
  })
  const at = typeof raw.at === 'number' && Number.isFinite(raw.at) ? Math.max(0, Math.min(1e14, Math.round(raw.at))) : 0
  return {
    summary, faults, fatigue: str(raw.fatigue, REPORT_MAX.line), trend: str(raw.trend, REPORT_MAX.line), cue,
    drill: str(raw.drill, REPORT_MAX.drill) ?? '', load, loadWhy: str(raw.loadWhy, REPORT_MAX.line),
    ...(raw.clamped === true ? { clamped: true as const } : {}), at
  }
}
