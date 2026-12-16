// The signals the checks read: one number per frame, named, so a pattern is data (patterns/*.ts)
// and not code. Everything is for one side of the body, the one the camera sees best, and one
// `dir` (+1 or -1) says which way the person faces so that "forward" is the same sign in every
// clip. Distances are centimetres from the calibration, or NaN without one.
import { LM } from '../pose/skeleton.ts'
import type { Tracks, Side } from './types.ts'
import { angleAt, angleAt3, leanFromVertical, dist, type Pt, type Pt3 } from './geometry.ts'
import { median, fillGaps } from './smooth.ts'

export interface Ctx {
  tr: Tracks
  side: Side
  /** +1 when the person faces towards +x of the image, -1 towards -x. */
  dir: 1 | -1
  /** Centimetres per pixel, or null. */
  cm: number | null
  /** Joint angles from the 3D world landmarks instead of the picture. Set when the camera is not
   *  side-on (engine.ts): seen from the front or at an angle a bent elbow looks straighter in the
   *  picture than it is, and the 3D estimate does not care where the camera stands. */
  in3d?: boolean
}

const J = (side: Side) => side === 'L'
  ? { s: LM.LEFT_SHOULDER, e: LM.LEFT_ELBOW, w: LM.LEFT_WRIST, h: LM.LEFT_HIP, k: LM.LEFT_KNEE, a: LM.LEFT_ANKLE, he: LM.LEFT_HEEL, f: LM.LEFT_FOOT_INDEX, ear: LM.LEFT_EAR }
  : { s: LM.RIGHT_SHOULDER, e: LM.RIGHT_ELBOW, w: LM.RIGHT_WRIST, h: LM.RIGHT_HIP, k: LM.RIGHT_KNEE, a: LM.RIGHT_ANKLE, he: LM.RIGHT_HEEL, f: LM.RIGHT_FOOT_INDEX, ear: LM.RIGHT_EAR }

/** Which side of the body the camera sees best, by the mean visibility of its main joints. */
export function bestSide(tr: Tracks): { side: Side; vis: { L: number; R: number } } {
  const score = (s: Side) => {
    const j = J(s)
    const ks = [j.s, j.e, j.w, j.h, j.k, j.a]
    let sum = 0, c = 0
    for (let i = 0; i < tr.n; i++) if (tr.found[i]) { for (const k of ks) sum += tr.v[k]?.[i] ?? 0; c += ks.length }
    return c ? sum / c : 0
  }
  const L = score('L'), R = score('R')
  return { side: R >= L ? 'R' : 'L', vis: { L, R } }
}

/** Which way the person faces: from heel to toes, else from hips to nose. */
export function facing(tr: Tracks, side: Side): 1 | -1 {
  const j = J(side)
  const d: number[] = []
  for (let i = 0; i < tr.n; i++) {
    if (!tr.found[i]) continue
    const fx = tr.x[j.f]?.[i], hx = tr.x[j.he]?.[i]
    if (fx != null && hx != null && !Number.isNaN(fx) && !Number.isNaN(hx) && (tr.v[j.f]?.[i] ?? 0) > 0.4) d.push(fx - hx)
  }
  let m = median(d)
  if (!(Math.abs(m) > 0)) {
    const e: number[] = []
    for (let i = 0; i < tr.n; i++) if (tr.found[i]) e.push((tr.x[LM.NOSE]?.[i] as number) - (tr.x[j.h]?.[i] as number))
    m = median(e)
  }
  return m < 0 ? -1 : 1
}

const pt = (c: Ctx, k: number, i: number): Pt => [c.tr.x[k]?.[i] as number, c.tr.y[k]?.[i] as number]
const p3 = (c: Ctx, k: number, i: number): Pt3 => {
  const w = c.tr.w as NonNullable<Tracks['w']>
  return [w.x[k]?.[i] as number, w.y[k]?.[i] as number, w.z[k]?.[i] as number]
}
/** The angle at joint `b`: in 3D when the context asks and has world landmarks, else in the picture. */
const joint = (c: Ctx, a: number, b: number, d: number, i: number) =>
  c.in3d && c.tr.w ? angleAt3(p3(c, a, i), p3(c, b, i), p3(c, d, i)) : angleAt(pt(c, a, i), pt(c, b, i), pt(c, d, i))

type Fn = (c: Ctx, j: ReturnType<typeof J>, i: number) => number
const cmOf = (c: Ctx, px: number) => (c.cm == null ? NaN : px * c.cm)

/** Series by name. A name here is what a pattern's check `signal` refers to. */
const FN: Record<string, Fn> = {
  elbowAngle: (c, j, i) => joint(c, j.s, j.e, j.w, i),
  kneeAngle: (c, j, i) => joint(c, j.h, j.k, j.a, i),
  hipAngle: (c, j, i) => joint(c, j.s, j.h, j.k, i),
  /** Arm raised from the side: the angle at the shoulder between the hip and the elbow. */
  shoulderAngle: (c, j, i) => joint(c, j.h, j.s, j.e, i),
  /** Lean of the torso from upright, forward positive (0 upright, 90 horizontal). */
  torsoLean: (c, j, i) => leanFromVertical(pt(c, j.h, i), pt(c, j.s, i), c.dir),
  /** Lean towards the back only (0 when upright or forward). */
  leanBack: (c, j, i) => Math.max(0, -leanFromVertical(pt(c, j.h, i), pt(c, j.s, i), c.dir)),
  /** Shoulder-to-hip length in pixels (see torsoLenPct). */
  torsoLen: (c, j, i) => dist(pt(c, j.s, i), pt(c, j.h, i)),
  /** Elbow in front of (+) or behind (-) the shoulder, cm. A pinned elbow stays put. */
  elbowFwd: (c, j, i) => cmOf(c, (((c.tr.x[j.e]?.[i] as number) - (c.tr.x[j.s]?.[i] as number)) * c.dir)),
  /** Hip position along the floor, cm: its range over a rep is how far the hips drift. */
  hipX: (c, j, i) => cmOf(c, (c.tr.x[j.h]?.[i] as number) * c.dir),
  /** Knee in front of (+) or behind (-) the toes, cm. */
  kneeOverToe: (c, j, i) => cmOf(c, (((c.tr.x[j.k]?.[i] as number) - (c.tr.x[j.f]?.[i] as number)) * c.dir)),
  /** Hip below (+) or above (-) the knee, cm: 0 is parallel. */
  hipBelowKnee: (c, j, i) => cmOf(c, (c.tr.y[j.h]?.[i] as number) - (c.tr.y[j.k]?.[i] as number)),
  /** Hand in front of (+) or behind (-) the middle of the foot, cm: the bar path against mid-foot. */
  handOverFoot: (c, j, i) => cmOf(c, (((c.tr.x[j.w]?.[i] as number) - ((c.tr.x[j.he]?.[i] as number) + (c.tr.x[j.f]?.[i] as number)) / 2) * c.dir)),
  /** Hand in front of (+) or behind (-) the shoulder, cm. */
  handOverShoulder: (c, j, i) => cmOf(c, (((c.tr.x[j.w]?.[i] as number) - (c.tr.x[j.s]?.[i] as number)) * c.dir)),
  /** Hand below (+) or above (-) the hip, cm. */
  handBelowHip: (c, j, i) => cmOf(c, (c.tr.y[j.w]?.[i] as number) - (c.tr.y[j.h]?.[i] as number)),
  /** Nose above (+) the wrist, cm: chin over the bar when it is above. */
  noseAboveHand: (c, j, i) => cmOf(c, (c.tr.y[j.w]?.[i] as number) - (c.tr.y[LM.NOSE]?.[i] as number)),
  /** Ear to shoulder, cm: it shrinks when the shoulders shrug up. */
  earToShoulder: (c, j, i) => cmOf(c, (c.tr.y[j.s]?.[i] as number) - (c.tr.y[j.ear]?.[i] as number)),
  /** Heel above (+) its own standing height, cm. Needs the baseline, see `heelRise` below. */
  heelY: (c, j, i) => cmOf(c, -(c.tr.y[j.he]?.[i] as number)),
  /** Line shoulder-hip-ankle, 180 straight. */
  bodyLine: (c, j, i) => joint(c, j.s, j.h, j.a, i),
  /** The hip and shoulder heights, cm, for how hips and shoulders rise together. */
  hipUp: (c, j, i) => cmOf(c, -(c.tr.y[j.h]?.[i] as number)),
  shoulderUp: (c, j, i) => cmOf(c, -(c.tr.y[j.s]?.[i] as number)),
}

export const SIGNAL_NAMES = [...Object.keys(FN), 'heelRise', 'torsoLenPct']

/** One series, by name, over every frame of the clip (NaN where a joint is not seen). */
export function series(c: Ctx, name: string): number[] {
  const j = J(c.side)
  const n = c.tr.n
  const raw = (nm: string) => { const f = FN[nm] as Fn; const a = new Array<number>(n); for (let i = 0; i < n; i++) a[i] = c.tr.found[i] ? f(c, j, i) : NaN; return a }
  if (name === 'heelRise') {
    // Against the heel's own standing height: the lowest it was (its largest y).
    const y = raw('heelY') // -y in cm, so the standing height is the minimum
    const base = median(y.filter(v => !Number.isNaN(v)).sort((a, b) => a - b).slice(0, Math.max(3, Math.floor(n * 0.2))))
    return y.map(v => v - base)
  }
  if (name === 'torsoLenPct') {
    const l = raw('torsoLen'); const m = median(l)
    return l.map(v => (v / m) * 100)
  }
  if (!FN[name]) throw new Error(`unknown signal: ${name}`)
  return raw(name)
}

/** The signal with gaps bridged, for finding reps. Frames with no value left stay NaN. */
export const filled = (a: number[], fps: number) => fillGaps(a, Math.max(1, Math.round(fps * 0.5)))
