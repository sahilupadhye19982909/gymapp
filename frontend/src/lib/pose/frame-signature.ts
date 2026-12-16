// A frame's fingerprint: the picture shrunk to 24 × 24 grey pixels. Two things read it.
//
// - Still frames. Between reps, and while a set is set up, many frames of a clip are almost the
//   same picture. StillGate lets the tracker skip a frame that barely differs from the last one it
//   looked at and reuse that one's landmarks, at most a couple in a row, so a slow phone spends its
//   time on the frames where something moves. Skipped frames keep their place on the time grid,
//   so reps and tempo are timed exactly as before.
// - Blank clips. Some Android phones film HEVC that their own WebView cannot decode: the video
//   reports a size and a length, and every frame comes out black or one flat colour. isBlank says
//   so after a few frames, instead of "no one was found" after the whole clip.
//
// The pure part (gray, diff, the gate, blank) is tested without a browser; signatureOf needs an
// OffscreenCanvas and returns null where there is none, which turns both features off.

export const SIG = 24
export type Signature = Float32Array

/** Grey levels (0 to 255) of an RGBA pixel buffer. */
export function grayOf(rgba: ArrayLike<number>): Signature {
  const n = Math.floor(rgba.length / 4)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = 0.299 * (rgba[i * 4] as number) + 0.587 * (rgba[i * 4 + 1] as number) + 0.114 * (rgba[i * 4 + 2] as number)
  return out
}

/** Mean absolute difference of two signatures, 0 to 255; Infinity when they cannot be compared. */
export function sigDiff(a: Signature | null, b: Signature | null): number {
  if (!a || !b || a.length !== b.length || !a.length) return Infinity
  let s = 0
  for (let i = 0; i < a.length; i++) s += Math.abs((a[i] as number) - (b[i] as number))
  return s / a.length
}

/** A picture with nothing in it: one flat colour (black, green, grey), the way an undecodable frame looks. */
export function isBlank(sig: Signature | null): boolean {
  if (!sig || !sig.length) return false
  let m = 0
  for (const v of sig) m += v
  m /= sig.length
  let d = 0
  for (const v of sig) d += (v - m) * (v - m)
  return Math.sqrt(d / sig.length) < 2
}

/** Below this mean change (grey levels out of 255) a frame counts as still. Camera noise is 1 to 2. */
export const STILL_DIFF = 2.5

/** Decides, frame by frame, whether the tracker has to look or can reuse the last answer. */
export class StillGate {
  private last: Signature | null = null
  private run = 0
  skipped = 0
  private maxSkip: number
  private threshold: number
  constructor(maxSkip = 2, threshold = STILL_DIFF) { this.maxSkip = maxSkip; this.threshold = threshold }
  /** `found`: whether the last frame the tracker looked at had a person. A frame is only skipped
   *  after one that had: a lost person is looked for on every frame. */
  look(sig: Signature | null, found: boolean): boolean {
    if (sig && this.last && found && this.run < this.maxSkip && sigDiff(sig, this.last) < this.threshold) {
      this.run++
      this.skipped++
      return false
    }
    this.run = 0
    if (sig) this.last = sig
    return true
  }
}

let canvas: OffscreenCanvas | null = null
let ctx: OffscreenCanvasRenderingContext2D | null = null

/** The signature of a bitmap (not closed here), or null without an OffscreenCanvas. */
export function signatureOf(src: CanvasImageSource): Signature | null {
  try {
    if (typeof OffscreenCanvas !== 'function') return null
    if (!canvas) { canvas = new OffscreenCanvas(SIG, SIG); ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null }
    if (!ctx) return null
    ctx.drawImage(src, 0, 0, SIG, SIG)
    return grayOf(ctx.getImageData(0, 0, SIG, SIG).data)
  } catch { return null }
}
