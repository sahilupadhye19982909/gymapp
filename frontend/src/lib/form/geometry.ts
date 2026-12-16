// Plain 2D geometry on pixel points. y grows downward, as in an image.
export type Pt = readonly [number, number]

/** The angle at `b` between the rays to `a` and `c`, in degrees (0 to 180). NaN if a point is missing. */
export function angleAt(a: Pt, b: Pt, c: Pt): number {
  const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - b[0], vy = c[1] - b[1]
  const d = Math.hypot(ux, uy) * Math.hypot(vx, vy)
  if (!(d > 0)) return NaN
  return Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / d))) * 180 / Math.PI
}

/** How far the line from `from` to `to` leans from straight up, in degrees, positive towards
 *  +x (`dir` flips the sign so that "forward" is positive whichever way the person faces). */
export function leanFromVertical(from: Pt, to: Pt, dir: 1 | -1): number {
  const dx = (to[0] - from[0]) * dir, dy = from[1] - to[1]
  return Math.atan2(dx, dy) * 180 / Math.PI
}

export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1])

export type Pt3 = readonly [number, number, number]
/** The angle at `b` between `a` and `c` in 3D, degrees (0 to 180). NaN if a point is missing. */
export function angleAt3(a: Pt3, b: Pt3, c: Pt3): number {
  const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], v = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]
  const d = Math.hypot(u[0] as number, u[1] as number, u[2] as number) * Math.hypot(v[0] as number, v[1] as number, v[2] as number)
  if (!(d > 0)) return NaN
  const dot = (u[0] as number) * (v[0] as number) + (u[1] as number) * (v[1] as number) + (u[2] as number) * (v[2] as number)
  return Math.acos(Math.max(-1, Math.min(1, dot / d))) * 180 / Math.PI
}
