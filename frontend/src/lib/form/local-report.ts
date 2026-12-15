// What the app can say about a set without the Coach (and what it hands the Coach as facts): the
// faults ranked by how much they cost, where and when they happened, how form changed from the
// first rep to the last, and the one cue to work on. The Coach writes the words around these;
// the numbers are never its to invent.
import type { FormCheckRecord, PatternId } from './types.ts'
import { patternOf } from './patterns/index.ts'
import { PENALTY } from './aggregate.ts'
import { UNIVERSAL_TEXT } from './universal-text.ts'

export interface Fault {
  id: string
  name: string
  cue: string
  /** 1-based rep numbers where it was a warn or fail. */
  reps: number[]
  /** Seconds into the clip of the worst rep's work end. */
  at: number
  level: 1 | 2
  /** The worst measured value, the threshold it was held to and its unit. */
  worst: { m: number; target: number; unit: string }
  /** Points of the set score it cost. */
  cost: number
}
export interface Fatigue { first: number; last: number; delta: number; reps: number }
export interface TempoRow { rep: number; ecc: number; hold: number; con: number }
export interface LocalReport {
  score: number
  faults: Fault[]
  fatigue: Fatigue | null
  tempo: { target: { ecc: [number, number]; con: [number, number] }; reps: TempoRow[] }
  cue: string | null
}

export function localReport(rec: FormCheckRecord): LocalReport {
  const p = patternOf(rec.pattern as PatternId)
  const faults: Fault[] = []
  let total = 0
  for (const c of p.checks) total += c.weight
  for (const c of p.checks) {
    const reps: number[] = []
    let worst: { m: number; rep: number } | null = null
    let pen = 0, measured = 0
    rec.reps.forEach((r, i) => {
      const l = r.r[c.id]
      if (l == null) return
      measured++; pen += PENALTY[l]
      if (l >= 1) {
        reps.push(i + 1)
        const m = r.m[c.id] as number
        const bad = c.op === '<=' ? (worst == null || m > worst.m) : (worst == null || m < worst.m)
        if (bad) worst = { m, rep: i }
      }
    })
    if (!reps.length || !worst) continue
    const w = worst as { m: number; rep: number }
    const wr = rec.reps[w.rep]
    const lv = Math.max(...reps.map(n => (rec.reps[n - 1] as FormCheckRecord['reps'][number]).r[c.id] as number)) as 1 | 2
    faults.push({
      id: c.id, name: c.name, cue: c.cue, reps, at: wr ? wr.t[1] : 0, level: lv,
      worst: { m: w.m, target: c.warn, unit: c.unit },
      cost: total ? Math.round((c.weight * (pen / measured) * 88) / total * 10) / 10 : 0
    })
  }
  // Tempo, as a fault of its own when most reps miss the target.
  for (const k of ['ecc', 'con'] as const) {
    const id = `tempo-${k}`
    const reps: number[] = []
    rec.reps.forEach((r, i) => { if ((r.r[id] ?? 0) >= 1) reps.push(i + 1) })
    if (reps.length >= Math.max(1, Math.ceil(rec.reps.length / 2))) {
      const t = UNIVERSAL_TEXT[id] as { name: string; cue: string; cueSlow?: string }
      const target = p.tempo[k]
      const vals = rec.reps.map(r => r.phases[k])
      const off = (v: number) => (v < target[0] ? target[0] - v : v > target[1] ? v - target[1] : 0)
      const wi = vals.reduce((b, v, i) => (off(v) > off(vals[b] as number) ? i : b), 0)
      const tooFast = (vals[wi] as number) < target[0]
      faults.push({
        id, name: t.name, cue: tooFast ? t.cue : (t.cueSlow ?? t.cue), reps, at: (rec.reps[wi] as FormCheckRecord['reps'][number]).t[1],
        level: reps.some(n => (rec.reps[n - 1] as FormCheckRecord['reps'][number]).r[id] === 2) ? 2 : 1,
        worst: { m: vals[wi] as number, target: tooFast ? target[0] : target[1], unit: 's' }, cost: 2
      })
    }
  }
  faults.sort((a, b) => b.level - a.level || b.cost - a.cost || a.id.localeCompare(b.id))
  const n = rec.reps.length
  let fatigue: Fatigue | null = null
  if (n >= 3) {
    const k = Math.max(1, Math.floor(n / 3))
    const avg = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
    const first = avg(rec.reps.slice(0, k).map(r => r.score)), last = avg(rec.reps.slice(-k).map(r => r.score))
    fatigue = { first: Math.round(first), last: Math.round(last), delta: Math.round(last - first), reps: n }
  }
  return {
    score: rec.score, faults, fatigue,
    tempo: { target: p.tempo, reps: rec.reps.map((r, i) => ({ rep: i + 1, ecc: r.phases.ecc, hold: r.phases.hold, con: r.phases.con })) },
    cue: faults[0]?.cue ?? null
  }
}
