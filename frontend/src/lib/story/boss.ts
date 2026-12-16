// Story mode: boss fights against your past self.
//
// The boss of a lift is your own shadow: the best estimated 1RM (lib/onerm.ts e1rmSeries) you set
// before the last WINDOW days. You beat it by going past it inside the window, so a boss always
// asks for a real record, and once beaten the next one is the new number, a few weeks on.
// Your rival is never another person: nothing here leaves the profile.
//
// The lifts fought are the key lifts picked in Stats (lib/key-lifts.ts), or else the CANDIDATES
// lifts trained most in the last LOOKBACK days. A lift with nothing logged before the window has
// no shadow yet, so no boss.
import { addDays, datedWorkouts, isDay, trainedExercises } from './facts.ts'
import { e1rmSeries, formulaOf } from '../onerm.ts'
import { keyLiftsOf } from '../key-lifts.ts'
import type { ISODate, State } from '../../types/model.ts'

export const WINDOW = 28
export const LOOKBACK = 90
export const CANDIDATES = 3

export interface BestOn { est: number; d: ISODate; w: number; r: number }

export interface Boss {
  exId: string
  /** The shadow: your best before the window. */
  shadow: BestOn
  /** Your best inside the window, or null when the lift was not trained in it. */
  now: BestOn | null
  /** now ÷ shadow, 0 when not trained in the window. Above 1 is a win. */
  pct: number
  defeated: boolean
}

/** The lifts the bosses are picked from. */
export function bossLifts(S: State | null | undefined, today: ISODate): string[] {
  const keys = keyLiftsOf(S)
  if (keys.length) return keys
  const since = addDays(today, -LOOKBACK)
  const count = new Map<string, number>()
  for (const { w, day } of datedWorkouts(S)) {
    if (day < since || day > today) continue
    for (const id of trainedExercises(w)) count.set(id, (count.get(id) || 0) + 1)
  }
  return [...count.entries()]
    // An exercise without an estimate (a plank, a run, an assisted machine) cannot be a boss.
    .filter(([id]) => !!S && e1rmSeries(S, id, formulaOf(S)).length > 0)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, CANDIDATES)
    .map(([id]) => id)
}

/** The boss of one lift, or null when there is no shadow to fight yet. */
export function bossOf(S: State, exId: string, today: ISODate): Boss | null {
  const from = addDays(today, -(WINDOW - 1))
  let shadow: BestOn | null = null, now: BestOn | null = null
  for (const p of e1rmSeries(S, exId, formulaOf(S))) {
    if (!isDay(p.d) || !(p.y > 0) || p.d > today) continue
    const b = { est: p.y, d: p.d, w: p.w, r: p.r }
    if (p.d < from) { if (!shadow || p.y > shadow.est) shadow = b }
    else if (!now || p.y > now.est) now = b
  }
  if (!shadow) return null
  const pct = now ? now.est / shadow.est : 0
  return { exId, shadow, now, pct, defeated: !!now && now.est > shadow.est }
}

/** Every boss, the one closest to falling first, the beaten ones last. */
export function bossesOf(S: State | null | undefined, today: ISODate): Boss[] {
  if (!S) return []
  const out: Boss[] = []
  for (const id of bossLifts(S, today)) {
    const b = bossOf(S, id, today)
    if (b) out.push(b)
  }
  return out.sort((a, b) => Number(a.defeated) - Number(b.defeated) || b.pct - a.pct)
}

/** The boss you are facing now: the closest one still standing, or null. */
export const currentBoss = (S: State | null | undefined, today: ISODate): Boss | null =>
  bossesOf(S, today).find(b => !b.defeated) || null

/** How far below the shadow the boss's health bar starts full: 10 %. */
export const HP_SPAN = 0.1

/**
 * The boss's health, 0 to 1, for its bar: full while your best in the window is HP_SPAN or more
 * below the shadow (or you have not trained the lift in it), empty once you beat it.
 */
export function bossHp(b: Boss): number {
  if (b.defeated) return 0
  if (!b.now) return 1
  return Math.min(1, Math.max(0, (1 - b.pct) / HP_SPAN))
}
