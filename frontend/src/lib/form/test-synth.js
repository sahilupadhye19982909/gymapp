// A stick figure for tests: joint angles in, a clip of landmarks out, so the analysis can be tested
// with known faults and no video. Side view, facing right, the right side of the body near the
// camera (visible) and the left far (hidden, as in a real side-on clip). 6 px per centimetre on a
// 1080 x 1920 frame, a 175 cm person.
export const W = 1080, H = 1920, K = 6
const L = { shank: 43, thigh: 43, torso: 52, upper: 30, fore: 27 }
const rad = d => (d * Math.PI) / 180

/** p: { knee (interior deg), shank (lean fwd deg), lean (torso fwd deg), arm (upper arm fwd from down, deg),
 *       elbow (interior deg), heel (cm the heel is lifted), dx (cm the ankle drifts forward), farVis,
 *       tilt (the whole body tipped forward about the ankle, deg: about 78 is a plank; arms pointing
 *       at the floor then need arm = tilt), ax (the ankle's x in px, 400 by default) } */
export function figure(p) {
  const ax = (p.ax ?? 400) + (p.dx || 0) * K, ay = 1700
  const A = [ax, ay]
  const sh = rad(p.shank ?? 0)
  const Kn = [A[0] + L.shank * K * Math.sin(sh), A[1] - L.shank * K * Math.cos(sh)]
  const u = rad(180 - (p.knee ?? 178) - (p.shank ?? 0))
  const Hp = [Kn[0] - L.thigh * K * Math.sin(u), Kn[1] - L.thigh * K * Math.cos(u)]
  const ln = rad(p.lean ?? 0)
  const S = [Hp[0] + L.torso * K * Math.sin(ln), Hp[1] - L.torso * K * Math.cos(ln)]
  const al = rad(p.arm ?? 0)
  const E = [S[0] + L.upper * K * Math.sin(al), S[1] + L.upper * K * Math.cos(al)]
  const fa = rad((p.arm ?? 0) + 180 - (p.elbow ?? 175))
  const Wr = [E[0] + L.fore * K * Math.sin(fa), E[1] + L.fore * K * Math.cos(fa)]
  const rot = (dx, dy) => [S[0] + (dx * Math.cos(ln) + dy * Math.sin(ln)) * K, S[1] + (-dx * Math.sin(ln) + dy * Math.cos(ln)) * K]
  const nose = rot(9, -24), ear = rot(1, -21)
  const lift = (p.heel || 0) * K
  const heel = [A[0] - 5 * K, A[1] + 7 * K - lift], toe = [A[0] + 16 * K, A[1] + 8 * K - lift]
  const pts = new Array(33).fill(0).map(() => [0, 0])
  const near = { 12: S, 14: E, 16: Wr, 24: Hp, 26: Kn, 28: A, 30: heel, 32: toe, 8: ear, 0: nose }
  const far = { 11: S, 13: E, 15: Wr, 23: Hp, 25: Kn, 27: A, 29: heel, 31: toe, 7: ear }
  const vis = new Array(33).fill(0.9)
  for (const [k, v] of Object.entries(near)) pts[k] = v
  for (const [k, v] of Object.entries(far)) { pts[k] = [v[0] - 2, v[1]]; vis[k] = p.farVis ?? 0.05 }
  for (const k of [1, 2, 3, 4, 5, 6, 9, 10]) { pts[k] = nose; vis[k] = 0.9 }
  for (const k of [17, 19, 21]) { pts[k] = Wr; vis[k] = 0.05 }
  for (const k of [18, 20, 22]) { pts[k] = Wr; vis[k] = 0.9 }
  if (p.tilt) {
    const a = rad(p.tilt), c = Math.cos(a), s = Math.sin(a)
    for (let k = 0; k < pts.length; k++) {
      const dx = pts[k][0] - A[0], dy = pts[k][1] - A[1]
      pts[k] = [A[0] + dx * c - dy * s, A[1] + dx * s + dy * c]
    }
  }
  return { pts, vis }
}

/** A seeded little jitter, in px, so smoothing has something to do. */
const rng = seed => () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296 - 0.5

/** frame: (t seconds) => figure params. */
export function synthClip({ fps = 30, sec = 10, frame, noise = 0.8, seed = 7, model = 'full' }) {
  const r = rng(seed)
  const frames = []
  for (let i = 0; i < Math.round(fps * sec); i++) {
    const t = i / fps
    const { pts, vis } = figure(frame(t))
    const lm = []
    pts.forEach((q, k) => lm.push((q[0] + r() * 2 * noise) / W, (q[1] + r() * 2 * noise) / H, 0, vis[k]))
    frames.push({ t: Math.round(t * 1e4) / 1e4, found: true, lm })
  }
  return { width: W, height: H, model, frames }
}

/** One cycle shape: 0 at rest, 1 at the work end, smooth, period T seconds. */
export const ph = (t, T) => 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / T)
