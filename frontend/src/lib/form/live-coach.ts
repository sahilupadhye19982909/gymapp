// The live coach's brain (README, Form check: real-time). Frames come in from the camera as they
// are tracked; every half second the whole set so far goes through the same analysis as a filmed
// clip (engine.ts analyse), so a rep is found, timed and scored by exactly the rules the results
// screen uses. A rep is announced once, as soon as it is finished and a moment of rest after it
// has been seen (so the next rep's start cannot change where it ended), with its score and the
// one thing to fix in it. When the set is over, `finish` runs the analysis a last time and gives
// the record that is saved: numbers only, as always. No picture is kept: a frame is 33 points.
//
// So the saved numbers describe the set and nothing around it: the second before "Go" joins the
// set (a first rep started on "1" is still whole), and what comes after the set is cut off before
// the last analysis: the walk back to the phone (the body leaves the picture) and a long still
// stand once the reps are over. The coach also knows when the set is over on its own (no rep and
// no movement for a few seconds), so nobody has to walk to the phone to end it.
import type { ClipFrame, PatternId, FormCheckRecord, Level } from './types.ts'
import { analyse, type AnalyseResult } from './engine.ts'
import { patternOfRecord, type PatternTune } from './limits.ts'
import { UNIVERSAL_TEXT } from './universal-text.ts'
import { PENALTY } from './aggregate.ts'
import { patternOf } from './patterns/index.ts'
import { LM } from '../pose/skeleton.ts'
import { styleFault, type StyleId } from './style.ts'

export interface LiveRep {
  /** 1-based. */
  n: number
  score: number
  /** The check that cost this rep the most, when it was not a pass: its name and its cue (English keys). */
  fault: { id: string; name: string; cue: string; level: 1 | 2 } | null
}

export interface LiveCoachOpts {
  pattern: PatternId
  width: number
  height: number
  model: 'full' | 'lite'
  heightCm?: number | null
  limits?: PatternTune | null
  /** Seconds between analyses. */
  every?: number
  /** Seconds of tracking after a rep's end before it is announced. */
  settle?: number
  /** Seconds without a rep or a movement, after the first rep, before the set ends on its own. */
  autoEnd?: number
  /** The training style whose coach is watching (style.ts): what it adds to a rep with no fault. */
  style?: StyleId | null
}

/** Longest live set, seconds (the same cap as a filmed clip). */
export const LIVE_MAX_SEC = 90
/** A hands-free set ends after this many seconds with no new rep and no movement. */
export const AUTO_END_SEC = 6
/** The screen counts the hands-free end down over its last seconds. */
export const AUTO_END_WARN = 3
/** Seconds of frames from before "Go" that join the set. */
export const PREROLL_SEC = 1
/** Kept after the body was last wholly in the picture, and after the last rep or movement, when the set is cut. */
const VIEW_PAD = 0.5
const REST_PAD = 1.5
/** Movement: a joint travelling this share of the torso's length within MOVE_DT seconds. Tracking
 *  jitter is about a hundredth of it; the slowest lowering of a curl is several times it. */
const MOVE = 0.06
const MOVE_DT = 0.5
/** The joints whose movement keeps a set going. */
const MOVERS = [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER, LM.LEFT_ELBOW, LM.RIGHT_ELBOW, LM.LEFT_WRIST, LM.RIGHT_WRIST,
  LM.LEFT_HIP, LM.RIGHT_HIP, LM.LEFT_KNEE, LM.RIGHT_KNEE, LM.LEFT_ANKLE, LM.RIGHT_ANKLE]

/** How far the body moved between two frames, in torso lengths: the joint that moved the most,
 *  among those seen well in both. Null when the torso cannot be measured. */
export function movementOf(a: ArrayLike<number>, b: ArrayLike<number>, width: number, height: number): number | null {
  const x = (lm: ArrayLike<number>, k: number) => (lm[k * 4] as number) * width
  const y = (lm: ArrayLike<number>, k: number) => (lm[k * 4 + 1] as number) * height
  const seen = (lm: ArrayLike<number>, k: number) => (lm[k * 4 + 3] as number) >= 0.5
  let torso = 0
  for (const [s, h] of [[LM.LEFT_SHOULDER, LM.LEFT_HIP], [LM.RIGHT_SHOULDER, LM.RIGHT_HIP]] as const) {
    if (seen(b, s) && seen(b, h)) torso = Math.max(torso, Math.hypot(x(b, s) - x(b, h), y(b, s) - y(b, h)))
  }
  if (!(torso > 0)) return null
  let most = 0
  for (const k of MOVERS) {
    if (!seen(a, k) || !seen(b, k)) continue
    most = Math.max(most, Math.hypot(x(a, k) - x(b, k), y(a, k) - y(b, k)) / torso)
  }
  return most
}

/** The check that cost rep `i` the most, by weight × penalty; tempo counts at half the tempo weight. */
export function repFault(rec: FormCheckRecord, i: number): LiveRep['fault'] {
  const rep = rec.reps[i]
  if (!rep) return null
  const p = patternOfRecord(rec)
  let best: { cost: number; f: NonNullable<LiveRep['fault']> } | null = null
  for (const [id, lv] of Object.entries(rep.r) as Array<[string, Level]>) {
    if (!lv) continue
    const c = p.checks.find(x => x.id === id)
    let f: NonNullable<LiveRep['fault']> | null = null, w = 0
    if (c) { f = { id, name: c.name, cue: c.cue, level: lv as 1 | 2 }; w = c.weight }
    else if (id === 'tempo-ecc' || id === 'tempo-con') {
      const u = UNIVERSAL_TEXT[id]
      const kind = id === 'tempo-ecc' ? 'ecc' : 'con'
      const slow = (rep.m[id] ?? 0) > p.tempo[kind][1]
      if (u) { f = { id, name: u.name, cue: slow && u.cueSlow ? u.cueSlow : u.cue, level: lv as 1 | 2 }; w = 5 }
    }
    if (!f) continue
    const cost = w * PENALTY[lv]
    if (!best || cost > best.cost) best = { cost, f }
  }
  return best ? best.f : null
}

/** When a rep's movement was over: the work end, the hold there and the way back. The rep's own end
 *  (`t[2]`) also takes in the rest after it, which for the last rep of a set runs on to the end. */
export function repDone(rep: FormCheckRecord['reps'][number], firstPhase: 'ecc' | 'con'): number {
  const back = firstPhase === 'ecc' ? rep.phases.con : rep.phases.ecc
  return Math.min(rep.t[2], rep.t[1] + rep.phases.hold + back)
}

export class LiveCoach {
  readonly frames: ClipFrame[] = []
  private o: Required<Omit<LiveCoachOpts, 'heightCm' | 'limits' | 'style'>> & Pick<LiveCoachOpts, 'heightCm' | 'limits' | 'style'>
  private lastRun = -Infinity
  private told = 0
  /** End of the last announced rep, and of the last rep the analysis has found, seconds. */
  private toldEnd = 0
  private repEnd = 0
  /** When the body last moved, and was last wholly in the picture. */
  private movedAt = 0
  private inViewAt = 0
  /** The frame movement is measured against (about MOVE_DT seconds back). */
  private ref = 0
  last: AnalyseResult | null = null

  constructor(o: LiveCoachOpts) {
    this.o = { every: 0.5, settle: 0.35, autoEnd: AUTO_END_SEC, ...o }
  }

  /** A tracked frame; `t` is seconds since the set started and must rise. `inView`: the whole
   *  body is in the picture (framing.ts inView); without it, a frame with a person counts as in view. */
  push(f: ClipFrame, inView: boolean = f.found): void {
    const prev = this.frames[this.frames.length - 1]
    if (prev && !(f.t > prev.t)) return
    if (f.t > LIVE_MAX_SEC) return
    if (!this.frames.length) { this.movedAt = f.t; this.inViewAt = f.t }
    this.frames.push(f)
    if (inView) this.inViewAt = f.t
    if (!f.found) return
    while (this.ref < this.frames.length - 1 && f.t - (this.frames[this.ref + 1] as ClipFrame).t >= MOVE_DT) this.ref++
    const r = this.frames[this.ref] as ClipFrame
    if (r === f || !r.found || f.t - r.t < MOVE_DT * 0.8) return
    const m = movementOf(r.lm, f.lm, this.o.width, this.o.height)
    if (m != null && m >= MOVE) this.movedAt = f.t
  }

  get seconds(): number { return this.frames.length ? (this.frames[this.frames.length - 1] as ClipFrame).t : 0 }
  get full(): boolean { return this.seconds >= LIVE_MAX_SEC - 0.05 }
  /** Reps announced so far. */
  get count(): number { return this.told }
  /** Seconds since the last rep ended or the body last moved, whichever was later. */
  get idle(): number { return Math.max(0, this.seconds - Math.max(this.repEnd, this.movedAt)) }
  /** Seconds until a hands-free set ends on its own; null before the first rep. */
  get endsIn(): number | null { return this.told ? Math.max(0, this.o.autoEnd - this.idle) : null }
  /** The set is over: a rep was told, and nothing has happened since for `autoEnd` seconds. */
  get endDue(): boolean { return this.told > 0 && this.idle >= this.o.autoEnd }

  private run(at: number, frames: ClipFrame[] = this.frames): AnalyseResult {
    const r = analyse({
      clip: { width: this.o.width, height: this.o.height, model: this.o.model, frames },
      pattern: this.o.pattern, heightCm: this.o.heightCm, limits: this.o.limits, at
    })
    this.last = r
    return r
  }

  /** Where the set ends for the saved analysis, or null to keep every frame: a little after the
   *  body was last wholly in the picture, or after the last rep or movement, whichever is sooner,
   *  but never before the end of a rep that was already announced. */
  cutAt(): number | null {
    const active = Math.max(this.repEnd, this.movedAt)
    const cut = Math.max(Math.min(this.inViewAt + VIEW_PAD, active + REST_PAD), this.toldEnd + VIEW_PAD)
    return cut < this.seconds - 0.05 ? cut : null
  }

  /** Runs the analysis when it is due and returns the reps finished since the last call. */
  update(at = 0, force = false): LiveRep[] {
    const now = this.seconds
    // The whole set is analysed each time, so a long set is analysed a little less often:
    // every half second up to 30 s, then stretching to about every 1.5 s at the 90 s limit.
    const every = Math.max(this.o.every, now / 60)
    if (!force && now - this.lastRun < every) return []
    this.lastRun = now
    if (this.frames.length < 12) return []
    const r = this.run(at)
    if (!r.ok) return []
    const out: LiveRep[] = []
    const reps = r.record.reps
    const first = patternOf(this.o.pattern).firstPhase
    const lastRep = reps[reps.length - 1]
    if (lastRep) this.repEnd = Math.max(this.repEnd, repDone(lastRep, first))
    for (let i = this.told; i < reps.length; i++) {
      const rep = reps[i] as FormCheckRecord['reps'][number]
      if (!force && now - rep.t[2] < this.o.settle) break
      out.push({ n: i + 1, score: rep.score, fault: repFault(r.record, i) ?? styleFault(this.o.style, r.record, r.detail, i) })
      this.told = i + 1
      this.toldEnd = repDone(rep, first)
    }
    return out
  }

  /** The analysis of the set, for the results screen and to save: up to `cutAt` when that still
   *  finds the set, else every frame. */
  finish(at: number): AnalyseResult {
    const cut = this.cutAt()
    let r: AnalyseResult | null = null
    if (cut != null) {
      r = this.run(at, this.frames.filter(f => f.t <= cut))
      if (r.ok && r.record.reps.length < this.told) r = null
    }
    if (!r || !r.ok) r = this.run(at)
    if (r.ok) r.record.live = true
    return r
  }
}

/** How much the voice says. `guide` coaches each rep as it happens (guide.ts: the way out, the
 *  turn, a warning when the form breaks) and after it says its number and the fix, the score
 *  coming at the end of the set; `all` says each rep's number, score and fix or "Good."; `fixes`
 *  the number and the fix when there is one; `count` the number alone. Every one of them says how
 *  to get into position, "Go", the end of the set and its score. */
export type VoiceDetail = 'guide' | 'all' | 'fixes' | 'count'
export const VOICE_DETAILS: readonly VoiceDetail[] = ['guide', 'all', 'fixes', 'count']

/** What to say after a rep. `tr` translates. */
export function repWords(rep: LiveRep, tr: (s: string, ...a: Array<string | number>) => string, detail: VoiceDetail = 'all'): string {
  if (detail === 'count') return String(rep.n)
  if (detail === 'fixes' || detail === 'guide') return rep.fault ? String(rep.n) + '. ' + tr(rep.fault.cue) : String(rep.n)
  const head = tr('Rep {0}: {1}.', rep.n, rep.score)
  if (!rep.fault) return head + ' ' + tr('Good.')
  return head + ' ' + tr(rep.fault.cue)
}

/** The frames of the last `sec` seconds before the set starts, so a rep begun on "1" is whole. */
export class Preroll {
  private frames: ClipFrame[] = []
  private sec: number
  constructor(sec = PREROLL_SEC) { this.sec = sec }
  add(f: ClipFrame): void {
    this.frames.push(f)
    while (this.frames.length && (this.frames[0] as ClipFrame).t < f.t - this.sec) this.frames.shift()
  }
  /** The frames kept, oldest first, and empties the buffer. */
  take(): ClipFrame[] { const out = this.frames; this.frames = []; return out }
}

export type TrackingIssue = 'lost' | 'slow'
/** Below this many tracked frames a second, reps are timed and scored on too few points. */
export const SLOW_FPS = 8
/** Nobody tracked for this long, after someone was: say so. */
export const LOST_SEC = 1.5

/** How well the tracker keeps up, from the frames it delivers: frames a second over the last
 *  few seconds, and how long nobody has been tracked. Fed before and during the set. */
export class TrackingWatch {
  private times: number[] = []
  private seenAt: number | null = null
  private last = 0
  private window: number
  constructor(window = 3) { this.window = window }
  see(t: number, found: boolean): void {
    this.times.push(t)
    this.last = t
    if (found) this.seenAt = t
    while (this.times.length && (this.times[0] as number) < t - this.window) this.times.shift()
  }
  /** Tracked frames a second; null until a full window has been seen. */
  get fps(): number | null {
    const n = this.times.length
    if (n < 2) return null
    const span = (this.times[n - 1] as number) - (this.times[0] as number)
    return span >= this.window * 0.9 ? (n - 1) / span : null
  }
  /** Seconds since a person was last tracked; 0 before anyone was. */
  get lostFor(): number { return this.seenAt == null ? 0 : this.last - this.seenAt }
  get issue(): TrackingIssue | null {
    if (this.lostFor >= LOST_SEC) return 'lost'
    const fps = this.fps
    return fps != null && fps < SLOW_FPS ? 'slow' : null
  }
}

/** The pattern's preferred camera angle, for the framing check. */
export const bestView = (pattern: PatternId) => patternOf(pattern).view
