// Smoothing the landmark tracks. Pose trackers jitter by a few pixels frame to frame and drop a
// landmark now and then (an arm behind the body). A landmark seen with low visibility is a gap;
// short gaps are bridged by a straight line, then every series goes through a One Euro filter
// (Casiez et al.): heavy smoothing while the point is slow, little while it moves, so a fast rep
// is not flattened and a held position does not shimmer.
import type { Clip, Tracks } from './types.ts'

const LM = 33
const MIN_VIS = 0.3
const MAX_GAP_SEC = 0.5

/** Fills NaN runs shorter than `maxGap` samples by interpolation; longer ones stay NaN. */
export function fillGaps(a: number[], maxGap: number): number[] {
  const out = a.slice()
  let i = 0
  while (i < out.length) {
    if (!Number.isNaN(out[i])) { i++; continue }
    let j = i
    while (j < out.length && Number.isNaN(out[j])) j++
    const left = i > 0 ? out[i - 1] as number : NaN
    const right = j < out.length ? out[j] as number : NaN
    if (j - i <= maxGap && !Number.isNaN(left) && !Number.isNaN(right)) {
      for (let k = i; k < j; k++) out[k] = left + (right - left) * ((k - i + 1) / (j - i + 1))
    }
    i = j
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
    x.push(oneEuro(fillGaps(rx, maxGap), fps))
    y.push(oneEuro(fillGaps(ry, maxGap), fps))
    v.push(rv)
  }
  return { n, t, fps, x, y, v, found: fr.map(f => f.found), width: clip.width, height: clip.height }
}
