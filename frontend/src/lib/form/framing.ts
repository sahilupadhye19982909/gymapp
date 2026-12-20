// Filming help for the live coach: is the whole body in the frame, at a distance the tracker can
// work with, from the angle the exercise is checked from? Read from one tracked frame (and a few
// in a row before the set starts, `FramingWatch`), so the person can fix the phone before the
// first rep instead of finding out from the results. Pure.
import { LM } from '../pose/skeleton.ts'
import type { PatternId, ViewId } from './types.ts'
import { patternOf } from './patterns/index.ts'

export type FramingIssue = 'no-person' | 'not-whole' | 'too-far' | 'too-close' | 'angle'
export interface Framing { ok: boolean; issue: FramingIssue | null; view: ViewId }

/** The points that must be in the frame for the checks: head, shoulders, hips, knees, ankles. */
const KEY = [LM.NOSE, LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_HIP, LM.RIGHT_HIP, LM.LEFT_KNEE, LM.RIGHT_KNEE, LM.LEFT_ANKLE, LM.RIGHT_ANKLE]
const EDGE = 0.02
/** The body (its key points, along whichever of the frame's height or width it lies) should fill
 *  at least this much of it: standing it is the height, lying (a push-up, a bench) the width. */
export const MIN_BODY = 0.4
/** And at most this much, leaving room to move. */
export const MAX_BODY = 0.95

/** The view from one frame: the shoulders' width against the torso's length (as view.ts does for a clip). */
export function frameView(lm: ArrayLike<number>, width: number, height: number): ViewId {
  const g = (k: number): [number, number] => [(lm[k * 4] as number) * width, (lm[k * 4 + 1] as number) * height]
  const ls = g(LM.LEFT_SHOULDER), rs = g(LM.RIGHT_SHOULDER), lh = g(LM.LEFT_HIP), rh = g(LM.RIGHT_HIP)
  const torso = Math.hypot((ls[0] + rs[0]) / 2 - (lh[0] + rh[0]) / 2, (ls[1] + rs[1]) / 2 - (lh[1] + rh[1]) / 2)
  if (!(torso > 0)) return 'unknown'
  const r = Math.abs(ls[0] - rs[0]) / torso
  return r < 0.25 ? 'side' : r < 0.7 ? '45' : 'front'
}

/** How one frame is framed. `found` false: nobody seen. */
export function framingOf(found: boolean, lm: ArrayLike<number>, width: number, height: number, pattern: PatternId): Framing {
  if (!found) return { ok: false, issue: 'no-person', view: 'unknown' }
  const view = frameView(lm, width, height)
  // Each side's ankle, knee and hip may hide behind the other leg from the side: one of each pair is enough.
  const seen = (k: number) => (lm[k * 4 + 3] as number) >= 0.5
  const inside = (k: number) => { const x = lm[k * 4] as number, y = lm[k * 4 + 1] as number; return x > EDGE && x < 1 - EDGE && y > EDGE && y < 1 - EDGE }
  const pairOk = (a: number, b: number) => (seen(a) && inside(a)) || (seen(b) && inside(b))
  const whole = seen(LM.NOSE) && inside(LM.NOSE) &&
    pairOk(LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER) && pairOk(LM.LEFT_HIP, LM.RIGHT_HIP) &&
    pairOk(LM.LEFT_KNEE, LM.RIGHT_KNEE) && pairOk(LM.LEFT_ANKLE, LM.RIGHT_ANKLE)
  const ys = KEY.map(k => lm[k * 4 + 1] as number), xs = KEY.map(k => lm[k * 4] as number)
  const span = Math.max(Math.max(...ys) - Math.min(...ys), Math.max(...xs) - Math.min(...xs))
  if (!whole) return { ok: false, issue: span > MAX_BODY ? 'too-close' : 'not-whole', view }
  if (span > MAX_BODY) return { ok: false, issue: 'too-close', view }
  if (span < MIN_BODY) return { ok: false, issue: 'too-far', view }
  const want = patternOf(pattern).view
  if (view !== want.best && !want.ok.includes(view)) return { ok: false, issue: 'angle', view }
  return { ok: true, issue: null, view }
}

/** The whole body is in the picture, whatever the distance or the angle: what the set's numbers
 *  need. During the set the coach cuts what comes after the body last was (the walk to the phone). */
export const inView = (f: Framing): boolean => f.issue !== 'no-person' && f.issue !== 'not-whole' && f.issue !== 'too-close'

/** Framing held over time: ready once it has been fine for `hold` seconds in a row; the issue
 *  shown is the one seen most in the last second, so one odd frame does not make it flicker. */
export class FramingWatch<I extends string = FramingIssue> {
  private okSince: number | null = null
  private recent: Array<{ t: number; issue: I | null }> = []
  private hold: number
  constructor(hold = 1) { this.hold = hold }
  /** `f.issue` may be any string: the live coach also holds the starting position this way. */
  see(t: number, f: { ok: boolean; issue: I | null }): { ready: boolean; issue: I | null } {
    this.recent.push({ t, issue: f.issue })
    while (this.recent.length && (this.recent[0] as { t: number }).t < t - 1) this.recent.shift()
    if (f.ok) { if (this.okSince == null) this.okSince = t } else this.okSince = null
    const ready = this.okSince != null && t - this.okSince >= this.hold
    const counts = new Map<I | null, number>()
    for (const r of this.recent) counts.set(r.issue, (counts.get(r.issue) ?? 0) + 1)
    let issue: I | null = null, most = -1
    for (const [k, n] of counts) if (n > most) { most = n; issue = k }
    return { ready, issue: ready ? null : issue }
  }
}
