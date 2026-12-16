// Shapes shared by the form-analysis library (docs/FORM_CHECK.md). Pure data, no imports.

export type PatternId =
  | 'squat' | 'hinge' | 'hpull' | 'vpull' | 'hpush' | 'hpush.pushup' | 'vpush'
  | 'arm' | 'arm.ext' | 'arm.raise' | 'lunge' | 'generic'
export type ViewId = 'side' | 'front' | '45' | 'unknown'
export type Level = 0 | 1 | 2 // pass, warn, fail

/** A recorded clip: what lib/pose produces and lib/form/fixtures stores. */
/** `lm`: 33 × (x, y, z, visibility), 0 to 1 across the frame. `wl`: 33 × (x, y, z) in metres,
 *  hip-centred (the tracker's 3D estimate); absent in clips recorded before it was kept. */
export interface ClipFrame { t: number; found: boolean; lm: ArrayLike<number>; wl?: ArrayLike<number> }
export interface Clip {
  width: number
  height: number
  model: 'full' | 'lite'
  frames: ClipFrame[]
}

/** The tracks the analysis works on: pixel coordinates, one entry per frame. */
export interface Tracks {
  n: number
  t: number[]
  fps: number
  /** x[k][i], y[k][i], v[k][i]: landmark k at frame i, pixels and visibility. */
  x: number[][]
  y: number[][]
  v: number[][]
  /** Which frames hold a person. */
  found: boolean[]
  /** The world landmarks, smoothed the same way (metres): w.x[k][i]. Null when the clip has none. */
  w: { x: number[][]; y: number[][]; z: number[][] } | null
  width: number
  height: number
}

export type Side = 'L' | 'R'
/** `work` is the value at the work extreme of the rep (its middle point). */
export type Agg = 'min' | 'max' | 'range' | 'mean' | 'first' | 'last' | 'absmax' | 'work'

/** One check of a pattern, as data. The measured value is `signal` (a series from signals.ts)
 *  aggregated over the rep with `agg`. For op '<=' a value up to `warn` passes, up to `fail`
 *  warns and beyond fails; for '>=' a value from `warn` up passes, down to `fail` warns, below
 *  fails. `weight` is its share of the rep score; `cm` marks a check that needs the height
 *  calibration and is left out ("not measured") without it. */
export interface Check {
  id: string
  name: string
  signal: string
  agg: Agg
  op: '<=' | '>='
  warn: number
  fail: number
  weight: number
  cue: string
  unit: 'deg' | 'cm' | '%' | 'x'
  cm?: boolean
}

export interface Pattern {
  id: PatternId
  name: string
  /** The series reps are found on, and whether the work end of a rep is its low or high point. */
  mainSignal: string
  workIs: 'min' | 'max'
  /** What the first half of a rep is called: lowering (ecc) or lifting (con). */
  firstPhase: 'ecc' | 'con'
  /** Seconds, [low, high], for the lowering and the lifting part. */
  tempo: { ecc: [number, number]; con: [number, number] }
  /** Reps whose travel is under this many units of the main signal are not counted. */
  minTravel: number
  view: { best: ViewId; ok: ViewId[]; hint: string }
  checks: Check[]
  /** Unit of the main signal, for the chart. */
  unit: 'deg' | 'cm'
}

export interface Rep {
  /** Frame indexes: start (rest), work extreme, end (rest). */
  i0: number; iMid: number; i1: number
  /** Seconds. */
  t0: number; tMid: number; t1: number
  /** Time spent in each part of the rep, seconds. */
  phases: { ecc: number; hold: number; con: number; rest: number }
  /** Travel of the main signal, in its unit. */
  travel: number
}

export interface RepCheck { id: string; m: number | null; r: Level | null }
export interface RepResult { rep: Rep; score: number; checks: RepCheck[] }

export interface FormCheckRecord {
  v: 1
  at: number
  pattern: PatternId
  model: 'full' | 'lite'
  view: ViewId
  viewOk: boolean
  calib: 'height' | 'estimated' | 'none'
  fps: number
  score: number
  reps: Array<{
    score: number
    /** [start, work extreme, end] in seconds. */
    t: [number, number, number]
    phases: { ecc: number; hold: number; con: number; rest: number }
    /** Measured value by check id; absent when not measured. */
    m: Record<string, number>
    /** 0 pass, 1 warn, 2 fail, by check id. */
    r: Record<string, Level>
  }>
  /** Set-level checks: ROM consistency, symmetry, form drop-off. */
  universal: Record<string, { v: number; r: Level }>
  /** The main signal of the best rep, 48 points, quantised to 0..255 between lo and hi. */
  signal?: { lo: number; hi: number; q: number[] }
  report?: import("./report.ts").FormCheckReport
  /** The person's own limits this set was scored with (limits.ts), only where they differ from
   *  the built-in checks: a check switched off, or its warn and fail moved. */
  tuned?: Record<string, { off?: true; warn?: number; fail?: number }>
  /** Joint angles were measured from the tracker's 3D landmarks (the camera was not side-on). */
  in3d?: true
  /** How it was tracked: live from the camera, or from a recorded clip (absent). */
  live?: true
}
