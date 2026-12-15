// Which way the camera looks at the person: the width of the shoulders against the length of the
// torso. Seen from the side the shoulders overlap (a small ratio), from the front they are as wide
// as the torso is long. Raw landmark positions are used, visible or not, because the model places
// the far shoulder well even when it is hidden.
import { LM } from '../pose/skeleton.ts'
import type { Clip, ViewId } from './types.ts'

export function viewRatio(clip: Clip): number | null {
  const r: number[] = []
  for (const f of clip.frames) {
    if (!f.found) continue
    const g = (k: number): [number, number] => [(f.lm[k * 4] as number) * clip.width, (f.lm[k * 4 + 1] as number) * clip.height]
    const ls = g(LM.LEFT_SHOULDER), rs = g(LM.RIGHT_SHOULDER), lh = g(LM.LEFT_HIP), rh = g(LM.RIGHT_HIP)
    const sw = Math.abs(ls[0] - rs[0])
    const ms: [number, number] = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2]
    const mh: [number, number] = [(lh[0] + rh[0]) / 2, (lh[1] + rh[1]) / 2]
    const torso = Math.hypot(ms[0] - mh[0], ms[1] - mh[1])
    if (torso > 0) r.push(sw / torso)
  }
  if (r.length < 3) return null
  r.sort((a, b) => a - b)
  return r[r.length >> 1] as number
}

export function viewOf(clip: Clip): ViewId {
  const r = viewRatio(clip)
  if (r == null) return 'unknown'
  return r < 0.25 ? 'side' : r < 0.7 ? '45' : 'front'
}
