// Smoothing the landmark tracks. Pose trackers jitter by a few pixels frame to frame and drop a
// landmark now and then (an arm behind the body). A landmark seen with low visibility is a gap;
// short gaps are bridged by a straight line, then every series goes through a One Euro filter
// (Casiez et al.): heavy smoothing while the point is slow, little while it moves, so a fast rep
// is not flattened and a held position does not shimmer. Before that, a single-frame jump away
// and back (the tracker mistaking one joint for another for a frame) is taken out (despike), and a
// gap with known motion on both sides is bridged by a curve rather than a straight line.
import type { Clip, Tracks } from './types.ts'

const LM = 33
const MIN_VIS = 0.3
const MAX_GAP_SEC = 0.5
/** A one-frame jump smaller than this share of the frame is never called a spike. */
const SPIKE_FLOOR = 0.04
/** The same for the world landmarks, in metres. */
const SPIKE_FLOOR_M = 0.08

/** Fills NaN runs shorter than `maxGap` samples; longer ones stay NaN. Where the samples on both
 *  sides say how the point was moving, the gap is a cubic (Hermite) curve that leaves and arrives
 *  at those speeds, so an elbow hidden at the bottom of a curl comes back as a turn and not a
 *  straight cut across it. The curve may not stray further past the two ends than the motion on
 *  either side justifies; without that motion the gap is a straight line, as it always was. */
export function fillGaps(a: number[], maxGap: number): number[] {
  const out = a.slice()
  const at = (k: number) => (k >= 0 && k < a.length ? a[k] as number : NaN)
  let i = 0
  while (i < out.length) {
    if (!Number.isNaN(out[i])) { i++; continue }
    let j = i
    while (j < out.length && Number.isNaN(out[j])) j++
    const left = at(i - 1), right = at(j)
    if (j - i <= maxGap && !Number.isNaN(left) && !Number.isNaN(right)) {
      const span = j - i + 1                       // samples from left (0) to right (span)
      const mL = at(i - 2), mR = at(j + 1)
      const hermite = !Number.isNaN(mL) && !Number.isNaN(mR) && span >= 3
      // Slopes per sample on each side; how far past the ends the curve may go.
      const sL = left - mL, sR = mR - right
      const lo = Math.min(left, right), hi = Math.max(left, right)
      const room = hermite ? Math.max(Math.abs(sL), Math.abs(sR)) * span / 4 : 0
      for (let k = i; k < j; k++) {
        const u = (k - i + 1) / span
        let v = left + (right - left) * u
        if (hermite) {
          const u2 = u * u, u3 = u2 * u
          v = (2 * u3 - 3 * u2 + 1) * left + (u3 - 2 * u2 + u) * sL * span + (-2 * u3 + 3 * u2) * right + (u3 - u2) * sR * span
          v = Math.min(hi + room, Math.max(lo - room, v))
        }
        out[k] = v
      }
    }
    i = j
  }
  return out
}

/** Takes out single-sample spikes: a value that jumps away from both neighbours, by more than
 *  `floor` and many times the series' usual step, while the neighbours agree with each other.
 *  That is the tracker swapping a joint for a moment (a wrist for a knee), not a movement; the
 *  sample becomes a gap that fillGaps bridges. */
export function despike(a: number[], floor: number): number[] {
  const steps: number[] = []
  for (let i = 1; i < a.length; i++) {
    const d = Math.abs((a[i] as number) - (a[i - 1] as number))
    if (Number.isFinite(d)) steps.push(d)
  }
  const lim = Math.max(floor, 8 * median(steps))
  if (!Number.isFinite(lim)) return a.slice()
  const out = a.slice()
  for (let i = 1; i < a.length - 1; i++) {
    const p = a[i - 1] as number, x = a[i] as number, q = a[i + 1] as number
    if (Number.isNaN(p) || Number.isNaN(x) || Number.isNaN(q)) continue
    if (Math.abs(x - p) > lim && Math.abs(x - q) > lim && Math.abs(p - q) < lim / 2) out[i] = NaN
  }
  return out
}

/** One Euro filter over a series sampled at `fps`. NaN passes through and restarts the filter. */
export function oneEuro(a: number[], fps: number, minCutoff = 1.2, beta = 0.02, dCutoff = 1): number[] {
  const alpha = (cutoff: number) => { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau * fps) }
  const out = new Array<number>(a.length).fill(NaN)
  let prevX = NaN, prevD = 0
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as number
    if (Number.isNaN(x)) { prevX = NaN; prevD = 0; continue }
    if (Number.isNaN(prevX)) { out[i] = x; prevX = x; prevD = 0; continue }
    const d = (x - prevX) * fps
    const ad = alpha(dCutoff)
    const dHat = ad * d + (1 - ad) * prevD
    const ax = alpha(minCutoff + beta * Math.abs(dHat))
    const xHat = ax * x + (1 - ax) * prevX
    out[i] = xHat; prevX = xHat; prevD = dHat
  }
  return out
}

export const median = (a: number[]): number => {
  const b = a.filter(x => !Number.isNaN(x)).sort((p, q) => p - q)
  if (!b.length) return NaN
  const m = b.length >> 1
  return b.length % 2 ? b[m] as number : ((b[m - 1] as number) + (b[m] as number)) / 2
}

/** The frames of a clip as smoothed pixel tracks. Frames with no person are gaps. */
export function tracksOf(clip: Clip): Tracks {
  const fr = clip.frames
  const n = fr.length
  const t = fr.map(f => f.t)
  const dts: number[] = []
  for (let i = 1; i < n; i++) dts.push((t[i] as number) - (t[i - 1] as number))
  const dt = median(dts)
  const fps = dt > 0 ? 1 / dt : 30
  const maxGap = Math.max(1, Math.round(MAX_GAP_SEC * fps))
  const x: number[][] = [], y: number[][] = [], v: number[][] = []
  for (let k = 0; k < LM; k++) {
    const rx = new Array<number>(n), ry = new Array<number>(n), rv = new Array<number>(n)
    for (let i = 0; i < n; i++) {
      const f = fr[i] as Clip['frames'][number]
      const vis = f.found ? (f.lm[k * 4 + 3] ?? 0) : 0
      rv[i] = vis
      const ok = f.found && vis >= MIN_VIS
      rx[i] = ok ? (f.lm[k * 4] as number) * clip.width : NaN
      ry[i] = ok ? (f.lm[k * 4 + 1] as number) * clip.height : NaN
    }
    const floor = SPIKE_FLOOR * Math.max(clip.width, clip.height)
    x.push(oneEuro(fillGaps(despike(rx, floor), maxGap), fps))
    y.push(oneEuro(fillGaps(despike(ry, floor), maxGap), fps))
    v.push(rv)
  }
  // The world landmarks (metres, hip-centred), the same way, where every frame with a person has them.
  let w: Tracks['w'] = null
  if (fr.some(f => f.found) && fr.every(f => !f.found || (f.wl && f.wl.length >= LM * 3))) {
    const wx: number[][] = [], wy: number[][] = [], wz: number[][] = []
    for (let k = 0; k < LM; k++) {
      const ax = new Array<number>(n), ay = new Array<number>(n), az = new Array<number>(n)
      for (let i = 0; i < n; i++) {
        const f = fr[i] as Clip['frames'][number]
        const ok = f.found && (v[k]?.[i] ?? 0) >= MIN_VIS
        ax[i] = ok ? (f.wl as ArrayLike<number>)[k * 3] as number : NaN
        ay[i] = ok ? (f.wl as ArrayLike<number>)[k * 3 + 1] as number : NaN
        az[i] = ok ? (f.wl as ArrayLike<number>)[k * 3 + 2] as number : NaN
      }
      wx.push(oneEuro(fillGaps(despike(ax, SPIKE_FLOOR_M), maxGap), fps))
      wy.push(oneEuro(fillGaps(despike(ay, SPIKE_FLOOR_M), maxGap), fps))
      wz.push(oneEuro(fillGaps(despike(az, SPIKE_FLOOR_M), maxGap), fps))
    }
    w = { x: wx, y: wy, z: wz }
  }
  return { n, t, fps, x, y, v, w, found: fr.map(f => f.found), width: clip.width, height: clip.height }
}
