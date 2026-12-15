// Finding the reps, and the parts of each rep.
//
// The main signal of a pattern (an elbow or knee angle) goes back and forth between a rest
// position and a work position. A zigzag filter finds the turning points that are at least
// `delta` apart (so jitter and small adjustments are not reps), each work extreme with a rest on
// both sides is a rep, and a rep much shallower than the others is dropped as a partial. Inside a
// rep, the time to travel the middle 80 % of the way out, the time held at the work end, and the
// time to come back are what the tempo checks read.
import type { Rep, Pattern } from './types.ts'

/** Time (in samples, fractional) at which `a` first crosses `level` between i0 and i1, going up if
 *  `up` else down. Returns i1 when it never does. */
function crossing(a: number[], i0: number, i1: number, level: number, up: boolean): number {
  for (let i = i0 + 1; i <= i1; i++) {
    const p = a[i - 1] as number, q = a[i] as number
    if (up ? (p < level && q >= level) : (p > level && q <= level)) {
      return q === p ? i : i - 1 + (level - p) / (q - p)
    }
  }
  return i1
}
/** The last crossing, searching backwards from i1 to i0. */
function lastCrossing(a: number[], i0: number, i1: number, level: number, up: boolean): number {
  for (let i = i1; i > i0; i--) {
    const p = a[i - 1] as number, q = a[i] as number
    if (up ? (p < level && q >= level) : (p > level && q <= level)) {
      return q === p ? i : i - 1 + (level - p) / (q - p)
    }
  }
  return i0
}

/** A movement counts as started at 5 % of its travel and as arrived at 95 %. Tempo targets in
 *  patterns/index.ts are for this "moving time", which is a little shorter than a coach's count. */
export const LEAVE = 0.05, ARRIVE = 0.95

export interface RepOpts { workIs: 'min' | 'max'; minTravel: number; fps: number; t: number[]; firstPhase: 'ecc' | 'con' }

const percentile = (a: number[], p: number) => {
  const b = a.filter(x => !Number.isNaN(x)).sort((x, y) => x - y)
  if (!b.length) return NaN
  return b[Math.min(b.length - 1, Math.max(0, Math.round((b.length - 1) * p)))] as number
}

/** The turning points of `w` that are at least `delta` apart, alternating low and high. */
export function zigzag(w: number[], delta: number): Array<{ i: number; high: boolean }> {
  const out: Array<{ i: number; high: boolean }> = []
  let dir = 0 // 1: rising towards a high, -1: falling towards a low, 0: not decided yet
  let maxI = -1, minI = -1
  for (let i = 0; i < w.length; i++) {
    const x = w[i] as number
    if (Number.isNaN(x)) continue
    if (maxI < 0) { maxI = i; minI = i; continue }
    if (dir === 0) {
      if (x > (w[maxI] as number)) maxI = i
      if (x < (w[minI] as number)) minI = i
      if ((w[maxI] as number) - (w[minI] as number) >= delta) {
        if (maxI > minI) { out.push({ i: minI, high: false }); dir = 1 } else { out.push({ i: maxI, high: true }); dir = -1 }
      }
    } else if (dir === 1) {
      if (x > (w[maxI] as number)) maxI = i
      else if ((w[maxI] as number) - x >= delta) { out.push({ i: maxI, high: true }); dir = -1; minI = i }
    } else {
      if (x < (w[minI] as number)) minI = i
      else if (x - (w[minI] as number) >= delta) { out.push({ i: minI, high: false }); dir = 1; maxI = i }
    }
  }
  if (dir === 1) out.push({ i: maxI, high: true })
  else if (dir === -1) out.push({ i: minI, high: false })
  return out
}

/** The reps in `sig` (NaN-free where it matters). */
export function findReps(sig: number[], o: RepOpts): Rep[] {
  // w: the work end is always a maximum.
  const w = sig.map(x => (o.workIs === 'max' ? x : -x))
  const range = percentile(w, 0.95) - percentile(w, 0.05)
  if (!(range > 0)) return []
  const delta = Math.max(o.minTravel * 0.6, range * 0.3)
  const zz = zigzag(w, delta)
  const last = w.length - 1
  const firstValid = w.findIndex(x => !Number.isNaN(x))
  const lastValid = (() => { for (let i = last; i >= 0; i--) if (!Number.isNaN(w[i] as number)) return i; return -1 })()
  const cand: Array<{ i0: number; iMid: number; i1: number; prom: number }> = []
  for (let z = 0; z < zz.length; z++) {
    const p = zz[z] as { i: number; high: boolean }
    if (!p.high) continue
    const prev = zz[z - 1], next = zz[z + 1]
    // A rest on each side: the neighbouring low turning point, or the clip's own start/end when
    // the signal already sits near the rest level there.
    const restLevel = percentile(w, 0.1)
    const i0 = prev ? prev.i : (firstValid >= 0 && (w[firstValid] as number) <= restLevel + delta * 0.5 ? firstValid : -1)
    const i1 = next ? next.i : (lastValid >= 0 && (w[lastValid] as number) <= restLevel + delta * 0.5 ? lastValid : -1)
    if (i0 < 0 || i1 < 0) continue
    const prom = (w[p.i] as number) - Math.max(w[i0] as number, w[i1] as number)
    if (prom < o.minTravel) continue
    cand.push({ i0, iMid: p.i, i1, prom })
  }
  if (!cand.length) return []
  const proms = cand.map(c => c.prom).sort((a, b) => a - b)
  const med = proms[proms.length >> 1] as number
  const kept = cand.length >= 3 ? cand.filter(c => c.prom >= med * 0.55) : cand
  return kept.map(c => phasesOf(w, c.i0, c.iMid, c.i1, o))
}

function phasesOf(w: number[], i0: number, iMid: number, i1: number, o: RepOpts): Rep {
  const dt = (x: number) => {
    const lo = Math.max(0, Math.min(w.length - 1, Math.floor(x))), hi = Math.min(w.length - 1, lo + 1)
    const a = o.t[lo] as number, b = o.t[hi] as number
    return a + (b - a) * (x - lo)
  }
  const top = w[iMid] as number
  const startL = w[i0] as number, endL = w[i1] as number
  const up = top - startL, down = top - endL
  // Out: from leaving the start rest (5 % of the way) to arriving at the work end (95 %).
  const a10 = crossing(w, i0, iMid, startL + LEAVE * up, true)
  const a90 = crossing(w, i0, iMid, startL + ARRIVE * up, true)
  // Back: from leaving the work end to arriving at the end rest.
  const b90 = lastCrossing(w, iMid, i1, endL + ARRIVE * down, false)
  const b10 = crossing(w, iMid, i1, endL + LEAVE * down, false)
  const outSec = Math.max(0, dt(a90) - dt(a10))
  const holdSec = Math.max(0, dt(b90) - dt(a90))
  const backSec = Math.max(0, dt(b10) - dt(b90))
  const rest = Math.max(0, (dt(a10) - dt(i0)) + (dt(i1) - dt(b10)))
  // The way out to the work end is the first part of the rep. Whether that is lowering (ecc) or
  // lifting (con) is the pattern's choice.
  const first = o.firstPhase
  return {
    i0, iMid, i1, t0: dt(i0), tMid: dt(iMid), t1: dt(i1),
    phases: first === 'ecc'
      ? { ecc: outSec, hold: holdSec, con: backSec, rest }
      : { con: outSec, hold: holdSec, ecc: backSec, rest },
    travel: up
  }
}

export const repsOf = (sig: number[], p: Pattern, fps: number, t: number[]): Rep[] =>
  findReps(sig, { workIs: p.workIs, minTravel: p.minTravel, fps, t, firstPhase: p.firstPhase })
