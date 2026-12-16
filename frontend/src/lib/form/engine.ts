// From landmarks to a scored set: smooth, calibrate, find the reps, run the pattern's checks
// (data, patterns/index.ts) and the universal ones, and build the record that is kept. Pure.
import type { Clip, FormCheckRecord, Level, PatternId, Rep, RepCheck, RepResult, Tracks, Pattern, Side } from './types.ts'
import { tracksOf, median } from './smooth.ts'
import { calibrate } from './calibrate.ts'
import { series, bestSide, facing, filled, type Ctx } from './signals.ts'
import { repsOf } from './reps.ts'
import { patternOf } from './patterns/index.ts'
import { viewOf } from './view.ts'
import { UNIVERSAL } from './universal.ts'
import { aggregate, levelOf, PENALTY } from './aggregate.ts'
import { tunedPattern, cleanPatternTune, type PatternTune } from './limits.ts'

export { aggregate, levelOf, PENALTY }

export const RECORD_VERSION = 1
export const MIN_FRAMES = 12

export type AnalyseFail = 'no-person' | 'too-short' | 'no-reps'
export interface Detail {
  pattern: Pattern
  side: Side
  t: number[]
  /** The main signal, smoothed and gap-filled, for the chart. */
  signal: number[]
  reps: RepResult[]
  fps: number
}
export type AnalyseResult =
  | { ok: true; record: FormCheckRecord; detail: Detail }
  | { ok: false; reason: AnalyseFail; view?: string }

/** `limits` is the person's tune for this pattern (limits.ts limitsOf): checks off, thresholds moved. */
export interface AnalyseInput { clip: Clip; pattern: PatternId; heightCm?: number | null; at?: number; limits?: PatternTune | null }

/** Checks that are one number per rep rather than a series: they get the rep and the context. */
const METRICS: Record<string, (c: Ctx, r: Rep, firstPhase: 'ecc' | 'con') => number | null> = {
  /** How far the hips and shoulders rise at different rates on the way up, 0 = together. */
  hipShoulderRise: (c, r, firstPhase) => {
    const hip = series(c, 'hipUp'), sh = series(c, 'shoulderUp')
    const [a, b] = firstPhase === 'ecc' ? [r.iMid, r.i1] : [r.i0, r.iMid]
    const dh = (hip[b] as number) - (hip[a] as number), ds = (sh[b] as number) - (sh[a] as number)
    if (!(Number.isFinite(dh) && Number.isFinite(ds)) || ds < 3) return null
    return Math.abs(dh / ds - 1)
  }
}

const tempoLevel = (sec: number, [lo, hi]: [number, number]): Level => {
  if (sec >= lo && sec <= hi) return 0
  const off = sec < lo ? (lo - sec) / lo : (sec - hi) / hi
  return off <= 0.25 ? 1 : 2
}

const round = (x: number, d = 2) => { const k = 10 ** d; return Math.round(x * k) / k }

export function analyse(input: AnalyseInput): AnalyseResult {
  const { clip } = input
  const tune = cleanPatternTune(patternOf(input.pattern), input.limits)
  const pattern = tunedPattern(patternOf(input.pattern), tune)
  const view = viewOf(clip)
  const tr: Tracks = tracksOf(clip)
  const seenFrames = tr.found.filter(Boolean).length
  if (seenFrames === 0) return { ok: false, reason: 'no-person', view }
  if (seenFrames < MIN_FRAMES) return { ok: false, reason: 'too-short', view }

  const { side, vis } = bestSide(tr)
  const dir = facing(tr, side)
  const cal = calibrate(tr, input.heightCm, side)
  // Joint angles in 3D when the camera is not side-on and the tracker gave world landmarks.
  const in3d = !!tr.w && (view === 'front' || view === '45')
  const ctx: Ctx = { tr, side, dir, cm: cal.cmPerPx, in3d }

  const cache = new Map<string, number[]>()
  const sig = (name: string) => { let s = cache.get(name); if (!s) { s = filled(series(ctx, name), tr.fps); cache.set(name, s) } return s }

  const main = sig(pattern.mainSignal)
  const reps = repsOf(main, pattern, tr.fps, tr.t)
  if (!reps.length) return { ok: false, reason: 'no-reps', view }

  const checksOf = (rep: Rep): RepCheck[] => pattern.checks.map(c => {
    if (c.cm && cal.cmPerPx == null) return { id: c.id, m: null, r: null }
    const metric = METRICS[c.signal]
    const raw = metric ? metric(ctx, rep, pattern.firstPhase) : aggregate(sig(c.signal), rep.i0, rep.i1, c.agg, rep.iMid)
    if (raw == null || !Number.isFinite(raw)) return { id: c.id, m: null, r: null }
    return { id: c.id, m: raw, r: levelOf(c, raw) }
  })

  const weightOf = new Map(pattern.checks.map(c => [c.id, c.weight]))
  const results: RepResult[] = reps.map(rep => {
    const checks = checksOf(rep)
    const tempo: RepCheck[] = (['ecc', 'con'] as const).map(k => {
      const sec = rep.phases[k]
      return sec > 0 ? { id: `tempo-${k}`, m: sec, r: tempoLevel(sec, pattern.tempo[k]) } : { id: `tempo-${k}`, m: null, r: null }
    })
    const all = [...checks, ...tempo]
    let w = 0, pen = 0
    for (const c of all) {
      if (c.r == null) continue
      const cw = weightOf.get(c.id) ?? UNIVERSAL.tempo.weight / 2
      w += cw; pen += cw * PENALTY[c.r]
    }
    return { rep, checks: all, score: w > 0 ? Math.round(100 * (1 - pen / w)) : 0 }
  })

  const scores = results.map(r => r.score)
  const universal = UNIVERSAL.setLevel({ results, pattern, ctx, tr, sig, vis, side })
  const meanRep = scores.reduce((s, x) => s + x, 0) / scores.length
  let sw = UNIVERSAL.reps.weight, sum = UNIVERSAL.reps.weight * (meanRep / 100)
  for (const u of universal) { sw += u.weight; sum += u.weight * (1 - PENALTY[u.r]) }
  const score = Math.round((100 * sum) / sw)

  const best = results.reduce((a, b) => (b.score > a.score ? b : a))
  const seg = main.slice(best.rep.i0, best.rep.i1 + 1).filter(x => !Number.isNaN(x))
  const lo = Math.min(...seg), hi = Math.max(...seg)
  const N = 48
  const q = Array.from({ length: N }, (_, k) => {
    const x = (k / (N - 1)) * (seg.length - 1), i = Math.floor(x), f = x - i
    const v = (seg[i] as number) * (1 - f) + (seg[Math.min(seg.length - 1, i + 1)] as number) * f
    return hi > lo ? Math.round(((v - lo) / (hi - lo)) * 255) : 0
  })

  const record: FormCheckRecord = {
    v: RECORD_VERSION, at: input.at ?? 0, pattern: pattern.id, model: clip.model, view,
    viewOk: view === 'unknown' || view === pattern.view.best || pattern.view.ok.includes(view),
    calib: cal.kind, fps: round(tr.fps, 1), score,
    reps: results.map(r => {
      const m: Record<string, number> = {}, rr: Record<string, Level> = {}
      for (const c of r.checks) if (c.r != null && c.m != null) { m[c.id] = round(c.m); rr[c.id] = c.r }
      const p = r.rep.phases
      return { score: r.score, t: [round(r.rep.t0), round(r.rep.tMid), round(r.rep.t1)], phases: { ecc: round(p.ecc), hold: round(p.hold), con: round(p.con), rest: round(p.rest) }, m, r: rr }
    }),
    universal: Object.fromEntries(universal.map(u => [u.id, { v: round(u.v), r: u.r }])),
    signal: { lo: round(lo, 1), hi: round(hi, 1), q }
  }
  if (Object.keys(tune).length) record.tuned = tune
  if (in3d) record.in3d = true
  return { ok: true, record, detail: { pattern, side, t: tr.t, signal: main, reps: results, fps: tr.fps } }
}

export { median }
