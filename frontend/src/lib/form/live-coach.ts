// The live coach's brain (README, Form check: real-time). Frames come in from the camera as they
// are tracked; every half second the whole set so far goes through the same analysis as a filmed
// clip (engine.ts analyse), so a rep is found, timed and scored by exactly the rules the results
// screen uses. A rep is announced once, as soon as it is finished and a moment of rest after it
// has been seen (so the next rep's start cannot change where it ended), with its score and the
// one thing to fix in it. When the set is over, `finish` runs the analysis a last time and gives
// the record that is saved: numbers only, as always. No picture is kept: a frame is 33 points.
import type { ClipFrame, PatternId, FormCheckRecord, Level } from './types.ts'
import { analyse, type AnalyseResult } from './engine.ts'
import { patternOfRecord, type PatternTune } from './limits.ts'
import { UNIVERSAL_TEXT } from './universal-text.ts'
import { PENALTY } from './aggregate.ts'
import { patternOf } from './patterns/index.ts'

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
}

/** Longest live set, seconds (the same cap as a filmed clip). */
export const LIVE_MAX_SEC = 90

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

export class LiveCoach {
  readonly frames: ClipFrame[] = []
  private o: Required<Omit<LiveCoachOpts, 'heightCm' | 'limits'>> & Pick<LiveCoachOpts, 'heightCm' | 'limits'>
  private lastRun = -Infinity
  private told = 0
  last: AnalyseResult | null = null

  constructor(o: LiveCoachOpts) {
    this.o = { every: 0.5, settle: 0.35, ...o }
  }

  /** A tracked frame; `t` is seconds since the set started and must rise. */
  push(f: ClipFrame): void {
    const prev = this.frames[this.frames.length - 1]
    if (prev && !(f.t > prev.t)) return
    if (f.t > LIVE_MAX_SEC) return
    this.frames.push(f)
  }

  get seconds(): number { return this.frames.length ? (this.frames[this.frames.length - 1] as ClipFrame).t : 0 }
  get full(): boolean { return this.seconds >= LIVE_MAX_SEC - 0.05 }
  /** Reps announced so far. */
  get count(): number { return this.told }

  private run(at: number): AnalyseResult {
    const r = analyse({
      clip: { width: this.o.width, height: this.o.height, model: this.o.model, frames: this.frames },
      pattern: this.o.pattern, heightCm: this.o.heightCm, limits: this.o.limits, at
    })
    this.last = r
    return r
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
    for (let i = this.told; i < reps.length; i++) {
      const rep = reps[i] as FormCheckRecord['reps'][number]
      if (!force && now - rep.t[2] < this.o.settle) break
      out.push({ n: i + 1, score: rep.score, fault: repFault(r.record, i) })
      this.told = i + 1
    }
    return out
  }

  /** The analysis of the whole set, for the results screen and to save. */
  finish(at: number): AnalyseResult {
    const r = this.run(at)
    if (r.ok) r.record.live = true
    return r
  }
}

/** What to say after a rep: its number and score, and the cue when there is one. `tr` translates. */
export function repWords(rep: LiveRep, tr: (s: string, ...a: Array<string | number>) => string): string {
  const head = tr('Rep {0}: {1}.', rep.n, rep.score)
  if (!rep.fault) return head + ' ' + tr('Good.')
  return head + ' ' + tr(rep.fault.cue)
}

/** The pattern's preferred camera angle, for the framing check. */
export const bestView = (pattern: PatternId) => patternOf(pattern).view
