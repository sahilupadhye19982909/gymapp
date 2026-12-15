// The checks every pattern gets (docs/FORM_CHECK.md): tempo, range consistency, left/right
// symmetry and form drop-off. Tempo is judged on every rep (engine.ts); the others on the set.
// Weights: reps 88 (which already holds tempo, 8), set-level 6 + 3 + 3 = 12; a check that could
// not be measured drops out and the rest are scaled up to 100.
import type { Level, Pattern, RepResult, Side, Tracks } from './types.ts'
import type { Ctx } from './signals.ts'
import { series, filled } from './signals.ts'
import { aggregate } from './aggregate.ts'

export interface SetCheck { id: string; v: number; r: Level; weight: number }
export interface SetInput {
  results: RepResult[]; pattern: Pattern; ctx: Ctx; tr: Tracks
  sig: (name: string) => number[]; vis: { L: number; R: number }; side: Side
}

export const UNIVERSAL = {
  /** Both tempo checks together, per rep. */
  tempo: { weight: 8 },
  reps: { weight: 88 },
  setLevel(i: SetInput): SetCheck[] {
    const out: SetCheck[] = []
    const { results } = i
    // Range of motion from rep to rep: the spread of how far each rep travelled.
    if (results.length >= 3) {
      const tr = results.map(r => r.rep.travel)
      const mean = tr.reduce((s, x) => s + x, 0) / tr.length
      const sd = Math.sqrt(tr.reduce((s, x) => s + (x - mean) ** 2, 0) / tr.length)
      const cv = mean > 0 ? (sd / mean) * 100 : 0
      out.push({ id: 'rom-consistency', v: cv, r: cv <= 10 ? 0 : cv <= 20 ? 1 : 2, weight: 6 })
    }
    // Left against right: needs both sides in view (a front or angled camera), and a main signal
    // in degrees. The gap between the two sides' work extreme, averaged over the reps.
    const other: Side = i.side === 'L' ? 'R' : 'L'
    if (i.pattern.unit === 'deg' && i.vis[other] >= 0.5 && i.vis[i.side] >= 0.5) {
      const o = filled(series({ ...i.ctx, side: other }, i.pattern.mainSignal), i.tr.fps)
      const own = i.sig(i.pattern.mainSignal)
      const gaps: number[] = []
      for (const r of results) {
        const a = aggregate(own, r.rep.i0, r.rep.i1, i.pattern.workIs === 'min' ? 'min' : 'max')
        const b = aggregate(o, r.rep.i0, r.rep.i1, i.pattern.workIs === 'min' ? 'min' : 'max')
        if (a != null && b != null) gaps.push(Math.abs(a - b))
      }
      if (gaps.length) {
        const g = gaps.reduce((s, x) => s + x, 0) / gaps.length
        out.push({ id: 'symmetry', v: g, r: g <= 8 ? 0 : g <= 15 ? 1 : 2, weight: 3 })
      }
    }
    // Form drop-off: the first third of the set against the last, in score points.
    if (results.length >= 3) {
      const k = Math.max(1, Math.floor(results.length / 3))
      const avg = (a: RepResult[]) => a.reduce((s, r) => s + r.score, 0) / a.length
      const drop = avg(results.slice(0, k)) - avg(results.slice(-k))
      out.push({ id: 'dropoff', v: drop, r: drop <= 8 ? 0 : drop <= 18 ? 1 : 2, weight: 3 })
    }
    return out
  }
}
