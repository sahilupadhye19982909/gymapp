// The live coach's script for each movement pattern (docs/FORM_CHECK.md, "Live coach: guided"):
// what to say to get into position, what to check in the starting position before the countdown,
// what to say on "Go", the short cues that coach each rep as it happens (on the way out, at the
// turn), the warnings when the form breaks mid-rep, what to say when the set is over, and the
// score at the end. Pure: the words are English keys (translated where they are said) and the
// checks read one tracked frame at a time.
//
// Everything checked live here is an angle, so it works without the height calibration, and is
// read from one frame (lightly smoothed over time by `RepGuide`), so it is said while it happens.
// The scores themselves still come from the full analysis (engine.ts) after each rep.
import type { ClipFrame, FormCheckRecord, PatternId, Side, Tracks } from './types.ts'
import { series, bestSide, facing, type Ctx } from './signals.ts'
import { patternOf } from './patterns/index.ts'
import { repFault, type LiveRep } from './live-coach.ts'
import { UNIVERSAL_TEXT } from './universal-text.ts'

const t = <S extends string>(s: S): S => s

/** A condition on one signal of one frame. `abs`: the value's size, whatever its sign. `rel`: the
 *  change since the rep began (or since the position was taken), for "keep still" checks. */
export interface Cond { signal: string; op: '>=' | '<='; v: number; abs?: boolean; rel?: boolean; say: string }

export interface Guide {
  /** Said once the camera has you in the picture. */
  setup: string
  /** The starting position: each must hold before the countdown starts. */
  start: Cond[]
  /** Said on "Go". */
  go: string
  /** Said as a rep leaves the starting position, and at its turn (the work end). */
  out: string
  turn: string
  /** Said at most once a rep, as soon as one holds for a moment. */
  watch: Cond[]
  /** Said when the set is over. */
  exit: string
}

const STAND = { signal: 'kneeAngle', op: '>=', v: 155, say: t('Stand tall to start.') } as const

export const GUIDES: Record<PatternId, Guide> = {
  squat: {
    setup: t('Get into position: stand tall, feet about shoulder width apart, side on to the phone.'),
    start: [STAND, { signal: 'hipAngle', op: '>=', v: 150, say: t('Stand tall to start.') }],
    go: t('Go. Sit down slowly.'),
    out: t('Down slowly.'), turn: t('Drive up.'),
    watch: [{ signal: 'torsoLean', op: '<=', v: 70, say: t('Chest up.') }],
    exit: t('Set done. Stand tall, then rack or set down the weight.')
  },
  hinge: {
    setup: t('Get into position: stand tall with the weight, feet under your hips, side on to the phone.'),
    start: [{ signal: 'hipAngle', op: '>=', v: 150, say: t('Stand tall with the weight to start.') }],
    go: t('Go. Push your hips back.'),
    out: t('Hips back.'), turn: t('Drive your hips forward.'),
    watch: [],
    exit: t('Set done. Stand tall, then set the weight down with a flat back.')
  },
  hpull: {
    setup: t('Get into position: brace your torso, arms long, side on to the phone.'),
    start: [{ signal: 'elbowAngle', op: '>=', v: 140, say: t('Start with your arms long.') }],
    go: t('Go. Pull.'),
    out: t('Pull.'), turn: t('Lower slowly.'),
    watch: [{ signal: 'torsoLean', op: '<=', v: 20, abs: true, rel: true, say: t('Keep your torso still.') }],
    exit: t('Set done. Set the weight down and rest.')
  },
  vpull: {
    setup: t('Get into position: hang with straight arms, side on to the phone.'),
    start: [{ signal: 'elbowAngle', op: '>=', v: 150, say: t('Start from a hang with straight arms.') }],
    go: t('Go. Pull.'),
    out: t('Pull.'), turn: t('Lower all the way.'),
    watch: [],
    exit: t('Set done. Step down and rest.')
  },
  hpush: {
    setup: t('Get into position: lie back, the weight over your shoulders, side on to the phone.'),
    start: [{ signal: 'elbowAngle', op: '>=', v: 150, say: t('Start with your arms straight, the weight over your shoulders.') }],
    go: t('Go. Lower slowly.'),
    out: t('Lower slowly.'), turn: t('Press.'),
    watch: [],
    exit: t('Set done. Rack the weight and rest.')
  },
  'hpush.pushup': {
    setup: t('Get into position: a plank, hands under your shoulders, body in one straight line, side on to the phone.'),
    start: [
      { signal: 'torsoLean', op: '>=', v: 50, abs: true, say: t('Get down into a plank.') },
      { signal: 'elbowAngle', op: '>=', v: 150, say: t('Straighten your arms to start.') },
      { signal: 'bodyLine', op: '>=', v: 155, say: t('Line up your hips with your shoulders and ankles.') }
    ],
    go: t('Go. Lower yourself slowly.'),
    out: t('Lower slowly.'), turn: t('Push.'),
    watch: [{ signal: 'bodyLine', op: '>=', v: 150, say: t('Hips in line.') }],
    exit: t('Set done. Drop to your knees and rest.')
  },
  vpush: {
    setup: t('Get into position: stand tall, the weight at your shoulders, side on to the phone.'),
    start: [
      { signal: 'elbowAngle', op: '<=', v: 115, say: t('Hold the weight at your shoulders to start.') },
      { signal: 'leanBack', op: '<=', v: 15, say: t('Stand upright to start.') }
    ],
    go: t('Go. Press.'),
    out: t('Press.'), turn: t('Lower to your shoulders.'),
    watch: [{ signal: 'leanBack', op: '<=', v: 20, say: t('Do not lean back.') }],
    exit: t('Set done. Lower the weight and rest.')
  },
  arm: {
    setup: t('Get into position: stand tall, arms straight at your sides, side on to the phone.'),
    start: [{ signal: 'elbowAngle', op: '>=', v: 140, say: t('Let your arm hang straight to start.') }],
    go: t('Go. Curl.'),
    out: t('Curl.'), turn: t('Lower slowly.'),
    watch: [{ signal: 'torsoLean', op: '<=', v: 15, abs: true, rel: true, say: t('Stand still.') }],
    exit: t('Set done. Lower the weight and rest.')
  },
  'arm.ext': {
    setup: t('Get into position: elbow bent and still, side on to the phone.'),
    start: [{ signal: 'elbowAngle', op: '<=', v: 120, say: t('Start with your elbow bent.') }],
    go: t('Go. Extend.'),
    out: t('Extend.'), turn: t('Back slowly.'),
    watch: [{ signal: 'torsoLean', op: '<=', v: 15, abs: true, rel: true, say: t('Stand still.') }],
    exit: t('Set done. Lower the weight and rest.')
  },
  'arm.raise': {
    setup: t('Get into position: stand tall, arms down at your sides, side on to the phone.'),
    start: [{ signal: 'shoulderAngle', op: '<=', v: 35, say: t('Start with your arms down by your sides.') }],
    go: t('Go. Raise.'),
    out: t('Raise.'), turn: t('Lower slowly.'),
    watch: [{ signal: 'torsoLean', op: '<=', v: 15, abs: true, rel: true, say: t('Stand still.') }],
    exit: t('Set done. Lower the weight and rest.')
  },
  lunge: {
    setup: t('Get into position: stand tall, feet under your hips, side on to the phone.'),
    start: [STAND],
    go: t('Go. Step and lower slowly.'),
    out: t('Down slowly.'), turn: t('Drive up.'),
    watch: [{ signal: 'torsoLean', op: '<=', v: 40, say: t('Stay tall.') }],
    exit: t('Set done. Stand tall and rest.')
  },
  generic: {
    setup: t('Get into position, side on to the phone, your whole body in the picture.'),
    start: [],
    go: t('Go.'),
    out: '', turn: '',
    watch: [],
    exit: t('Set done. Rest.')
  }
}

export const guideOf = (id: PatternId | string): Guide => GUIDES[id as PatternId] ?? GUIDES.generic

/** One frame as a one-frame track, for the signals of signals.ts. `side` and `dir` are kept once
 *  known (a single frame is a poor judge of which side the camera sees best). */
export function frameCtx(f: Pick<ClipFrame, 'found' | 'lm'>, width: number, height: number, side?: Side, dir?: 1 | -1): Ctx {
  const x: number[][] = [], y: number[][] = [], v: number[][] = []
  for (let k = 0; k < 33; k++) {
    const vis = f.found ? (f.lm[k * 4 + 3] as number) ?? 0 : 0
    const ok = f.found && vis >= 0.3
    x.push([ok ? (f.lm[k * 4] as number) * width : NaN])
    y.push([ok ? (f.lm[k * 4 + 1] as number) * height : NaN])
    v.push([vis])
  }
  const tr: Tracks = { n: 1, t: [0], fps: 30, x, y, v, found: [f.found], w: null, width, height }
  const s = side ?? bestSide(tr).side
  return { tr, side: s, dir: dir ?? facing(tr, s), cm: null }
}

/** A signal's value in one frame (NaN when its joints are not seen). */
export const frameValue = (c: Ctx, name: string): number => series(c, name)[0] as number

/** Whether `c` holds for value `x` (with `base`, the value it is measured from for `rel`). */
export function holds(c: Cond, x: number, base = 0): boolean {
  if (!Number.isFinite(x)) return true            // not seen: not called a fault
  let v = c.rel ? x - base : x
  if (c.abs) v = Math.abs(v)
  return c.op === '>=' ? v >= c.v : v <= c.v
}

/** The first starting-position condition this frame breaks, or null when the position is right. */
export function positionIssue(g: Guide, c: Ctx): Cond | null {
  for (const cond of g.start) if (!holds(cond, frameValue(c, cond.signal))) return cond
  return null
}

export type RepCue = { kind: 'out' | 'turn' | 'watch'; say: string }

/** Follows the reps as they happen, frame by frame, on the pattern's main signal: says the `out`
 *  cue as a rep leaves the start, the `turn` cue once it has turned at the work end, and a `watch`
 *  warning (at most one a rep) when the form breaks for a moment. The rest level is learnt from the
 *  starting position and follows it slowly between reps. */
export class RepGuide {
  private g: Guide
  private main: string
  private sign: 1 | -1
  private travel: number
  private width: number
  private height: number
  private side?: Side
  private dir?: 1 | -1
  private w = NaN
  private lastT = NaN
  private rest = NaN
  private peak = -Infinity
  private state: 'rest' | 'out' | 'back' = 'rest'
  private base: Record<string, number> = {}
  private warned = false
  private breakSince: number | null = null
  /** The phase the rep is in, for the screen. */
  phase: 'rest' | 'out' | 'back' = 'rest'

  constructor(pattern: PatternId, width: number, height: number) {
    const p = patternOf(pattern)
    this.g = guideOf(pattern)
    this.main = p.mainSignal
    this.sign = p.workIs === 'max' ? 1 : -1
    this.travel = p.minTravel
    this.width = width; this.height = height
  }

  private ctx(f: Pick<ClipFrame, 'found' | 'lm'>): Ctx {
    const c = frameCtx(f, this.width, this.height, this.side, this.dir)
    if (!this.side) { this.side = c.side; this.dir = c.dir }
    return c
  }

  /** A frame of the starting position (before Go): learns the rest level and the baselines. */
  settle(f: ClipFrame): void {
    if (!f.found) return
    const c = this.ctx(f)
    const x = this.sign * frameValue(c, this.main)
    if (Number.isFinite(x)) this.rest = Number.isNaN(this.rest) ? x : this.rest + 0.3 * (x - this.rest)
    for (const w of this.g.watch) if (w.rel) { const b = frameValue(c, w.signal); if (Number.isFinite(b)) this.base[w.signal] = b }
  }

  /** A frame of the set; returns what to say now, if anything. */
  see(f: ClipFrame): RepCue | null {
    if (!f.found) return null
    const c = this.ctx(f)
    const raw = this.sign * frameValue(c, this.main)
    if (!Number.isFinite(raw)) return null
    // Smoothed with a time constant of a tenth of a second, whatever the frame rate.
    const dt = Number.isFinite(this.lastT) ? Math.max(0, f.t - this.lastT) : 1
    this.lastT = f.t
    const a = 1 - Math.exp(-dt / 0.1)
    this.w = Number.isNaN(this.w) ? raw : this.w + a * (raw - this.w)
    if (Number.isNaN(this.rest)) this.rest = this.w
    const T = this.travel, w = this.w
    let cue: RepCue | null = null
    if (this.state === 'rest') {
      if (w > this.rest + 0.5 * T) {
        this.state = 'out'; this.peak = w; this.warned = false; this.breakSince = null
        for (const cond of this.g.watch) if (cond.rel) { const b = frameValue(c, cond.signal); if (Number.isFinite(b) && !(cond.signal in this.base)) this.base[cond.signal] = b }
        if (this.g.out) cue = { kind: 'out', say: this.g.out }
      } else {
        this.rest += Math.min(1, dt / 2) * (w - this.rest)
        for (const cond of this.g.watch) if (cond.rel) { const b = frameValue(c, cond.signal); if (Number.isFinite(b)) this.base[cond.signal] = b }
      }
    } else if (this.state === 'out') {
      this.peak = Math.max(this.peak, w)
      if (this.peak >= this.rest + 0.8 * T && w < this.peak - 0.2 * T) {
        this.state = 'back'
        if (this.g.turn) cue = { kind: 'turn', say: this.g.turn }
      } else if (w < this.rest + 0.3 * T) this.state = 'rest'   // a twitch, not a rep
    } else if (w < this.rest + 0.3 * T) this.state = 'rest'
    this.phase = this.state
    // Mid-rep warnings: held for a quarter of a second, once a rep.
    if (this.state !== 'rest' && !this.warned && !cue) {
      const broke = this.g.watch.find(cond => !holds(cond, frameValue(c, cond.signal), this.base[cond.signal] ?? 0))
      if (!broke) this.breakSince = null
      else if (this.breakSince == null) this.breakSince = f.t
      else if (f.t - this.breakSince >= 0.25) { this.warned = true; cue = { kind: 'watch', say: broke.say } }
    }
    return cue
  }
}

/** The one thing to say about a finished set: the fault that cost the most reps (ties: the
 *  costlier), else a set-level check that failed, else null for a clean set. */
export function setFault(rec: FormCheckRecord): NonNullable<LiveRep['fault']> | null {
  const seen = new Map<string, { n: number; f: NonNullable<LiveRep['fault']> }>()
  rec.reps.forEach((_, i) => {
    const f = repFault(rec, i)
    if (!f) return
    const e = seen.get(f.id)
    if (e) { e.n++; if (f.level > e.f.level) e.f = f } else seen.set(f.id, { n: 1, f })
  })
  let best: { n: number; f: NonNullable<LiveRep['fault']> } | null = null
  for (const e of seen.values()) if (!best || e.n > best.n || (e.n === best.n && e.f.level > best.f.level)) best = e
  if (best) return best.f
  for (const [id, u] of Object.entries(rec.universal)) {
    const text = UNIVERSAL_TEXT[id]
    if (u.r === 2 && text) return { id, name: text.name, cue: text.cue, level: 2 }
  }
  return null
}

/** What to say once the set is checked: the score, and the main thing to work on. `style` is the
 *  style coach's own point (style.ts setStyleFault), said when the form gave nothing to fix. */
const SCORE = t('Your score: {0} out of 100.'), MAIN = t('Main thing to work on:'), CLEAN = t('Clean set. Well done.')
export function scoreWords(rec: FormCheckRecord, tr: (s: string, ...a: Array<string | number>) => string, style: NonNullable<LiveRep['fault']> | null = null): string {
  const head = tr(SCORE, rec.score)
  const f = setFault(rec) ?? style
  return f ? head + ' ' + tr(MAIN) + ' ' + tr(f.cue) : head + ' ' + tr(CLEAN)
}

/** Rough seconds a phrase takes to say, to keep short cues from piling up behind longer ones. */
export const speakSecs = (text: string, rate = 1): number => (0.4 + text.length * 0.065) / Math.max(0.5, rate)

/** One voice, several speakers: a cue that may be dropped (a rep cue) is said only when nothing
 *  else is still being said, so the voice never falls behind the set. */
export class VoiceLane {
  private busyUntil = 0
  private rate: number
  constructor(rate = 1) { this.rate = rate }
  /** Nothing is being said at `now`. */
  free(now: number): boolean { return now >= this.busyUntil }
  /** Forget what was queued: something that cuts it off (a countdown number) is said next. */
  clear(): void { this.busyUntil = 0 }
  /** Whether to say `text` at time `now` (seconds). */
  take(text: string, now: number, droppable = false): boolean {
    if (!text) return false
    if (droppable && now < this.busyUntil) return false
    this.busyUntil = Math.max(now, this.busyUntil) + speakSecs(text, this.rate)
    return true
  }
}

/** Says a setup problem (out of the picture, the wrong starting position) once it has held for a
 *  moment, and again only when it changes or after a while: helpful, never a nag. */
export class IssueVoice {
  private key: string | null = null
  private since = 0
  private said: string | null = null
  private saidAt = -Infinity
  private hold: number
  private again: number
  constructor(hold = 1.2, again = 8) { this.hold = hold; this.again = again }
  /** The issue seen at `t` (null when all is well); returns the issue to say now, if any. */
  see(t: number, key: string | null): string | null {
    if (key !== this.key) { this.key = key; this.since = t }
    if (key == null || t - this.since < this.hold) return null
    if (key === this.said && t - this.saidAt < this.again) return null
    this.said = key; this.saidAt = t
    return key
  }
}
