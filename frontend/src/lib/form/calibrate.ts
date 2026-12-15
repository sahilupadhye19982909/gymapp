// Pixels to centimetres from the person's height (docs/FORM_CHECK.md, "Calibration").
//
// 1. Standing frames (legs and hips straight, nose, shoulders, hips, knees and heels all seen):
//    nose to the middle of the heels is about 93 % of a person's height, and a straight line, so
//    it does not depend on the pose. The median over those frames gives the scale.
// 2. Otherwise the length of the three big segments (shoulder to hip, hip to knee, knee to
//    ankle) is about 79 % of height. It is measured on whichever frames show all of them, and
//    marked "estimated" because it is a little less exact (the body is not a straight line).
// 3. An upper-body clip (a curl filmed from the waist up): shoulder to hip is about 30 % of height.
// Without a height, or without any of them, there is no scale and checks that need centimetres are
// left out rather than guessed.
import { LM } from '../pose/skeleton.ts'
import type { Tracks, Side } from './types.ts'
import { median } from './smooth.ts'
import { angleAt } from './geometry.ts'

export const NOSE_TO_HEEL = 0.93
export const SEGMENTS = 0.79
export const TORSO = 0.30
const SEEN = 0.5

export interface Calibration { cmPerPx: number | null; kind: 'height' | 'estimated' | 'none' }

const ids = (s: Side) => s === 'L'
  ? { s: LM.LEFT_SHOULDER, h: LM.LEFT_HIP, k: LM.LEFT_KNEE, a: LM.LEFT_ANKLE, he: LM.LEFT_HEEL }
  : { s: LM.RIGHT_SHOULDER, h: LM.RIGHT_HIP, k: LM.RIGHT_KNEE, a: LM.RIGHT_ANKLE, he: LM.RIGHT_HEEL }

const seen = (tr: Tracks, k: number, i: number) => (tr.v[k]?.[i] ?? 0) >= SEEN
const px = (tr: Tracks, k: number, i: number): [number, number] => [tr.x[k]?.[i] as number, tr.y[k]?.[i] as number]

export function calibrate(tr: Tracks, heightCm: number | null | undefined, side: Side): Calibration {
  if (!(typeof heightCm === 'number' && heightCm > 100 && heightCm < 250)) return { cmPerPx: null, kind: 'none' }
  const j = ids(side)
  const standing: number[] = [], segs: number[] = [], torso: number[] = []
  for (let i = 0; i < tr.n; i++) {
    if (!tr.found[i]) continue
    if (seen(tr, j.s, i) && seen(tr, j.h, i)) { const S0 = px(tr, j.s, i), H0 = px(tr, j.h, i); torso.push(Math.hypot(S0[0] - H0[0], S0[1] - H0[1])) }
    const all = [LM.NOSE, j.s, j.h, j.k, j.a].every(k => seen(tr, k, i))
    if (!all) continue
    const S = px(tr, j.s, i), H = px(tr, j.h, i), K = px(tr, j.k, i), A = px(tr, j.a, i)
    segs.push(Math.hypot(S[0] - H[0], S[1] - H[1]) + Math.hypot(H[0] - K[0], H[1] - K[1]) + Math.hypot(K[0] - A[0], K[1] - A[1]))
    if (seen(tr, j.he, i)) {
      const knee = angleAt(H, K, A), hip = angleAt(S, H, K)
      if (knee > 165 && hip > 165) {
        const N = px(tr, LM.NOSE, i), HE = px(tr, j.he, i)
        standing.push(Math.hypot(N[0] - HE[0], N[1] - HE[1]))
      }
    }
  }
  if (standing.length >= 5) return { cmPerPx: (heightCm * NOSE_TO_HEEL) / median(standing), kind: 'height' }
  if (segs.length >= 5) return { cmPerPx: (heightCm * SEGMENTS) / median(segs), kind: 'estimated' }
  if (torso.length >= 5) return { cmPerPx: (heightCm * TORSO) / median(torso), kind: 'estimated' }
  return { cmPerPx: null, kind: 'none' }
}
