// Draws the tracked skeleton on a 2D canvas: the replay of a filmed clip and the live coach's
// camera view use the same bones and colours.
import { BONES } from './skeleton.ts'

export const MIN_VIS = 0.3

/** `lm`: 33 × (x, y, z, visibility), 0 to 1 across a `w` × `h` frame. `tint` colours the bones. */
export function drawSkeleton(g: CanvasRenderingContext2D, lm: ArrayLike<number>, w: number, h: number, tint = '#2ee6a6'): void {
  const P = (k: number): [number, number, number] => [(lm[k * 4] as number) * w, (lm[k * 4 + 1] as number) * h, lm[k * 4 + 3] as number]
  g.lineWidth = Math.max(2, w / 220)
  g.strokeStyle = tint
  g.lineCap = 'round'
  for (const [a, b] of BONES) {
    const A = P(a), B = P(b)
    if (A[2] < MIN_VIS || B[2] < MIN_VIS) continue
    g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke()
  }
  g.fillStyle = '#ffb020'
  for (let k = 11; k < 33; k++) { const p = P(k); if (p[2] < MIN_VIS) continue; g.beginPath(); g.arc(p[0], p[1], g.lineWidth * 1.3, 0, 7); g.fill() }
}
