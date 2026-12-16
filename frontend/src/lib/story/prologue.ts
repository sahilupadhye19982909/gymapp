// Story mode: the prologue, and the one thing the story stores.
//
// `S.story = { since }`: the day Story mode was first switched on. A plain profile setting, stamped
// and merged as a whole (lib/sync-merge.ts stampEdits); an older app carries it along untouched.
// Switching the module off and on again keeps the first day, so the prologue never changes.
//
// The prologue is the training logged before that day, told once as the story so far. The XP of
// that training counts in full (lib/story/level.ts): the prologue is the recap, not a reset.
import { dayFacts, datedWorkouts, isDay, trainedExercises } from './facts.ts'
import { weekKey, weekStartOf } from '../format.ts'
import { isOn } from '../modules.js'
import type { ISODate, State } from '../../types/model.ts'

export interface StoryState { since?: ISODate }

/** The day Story mode started, or null when it never has. */
export function storySince(S: Partial<State> | null | undefined): ISODate | null {
  const st = S?.story as StoryState | undefined
  return st && typeof st === 'object' && isDay(st.since) ? st.since : null
}

/** Marks the start of the story in a draft state (useStore update). A start already made stays. */
export function startStory(s: Partial<State>, today: ISODate): void {
  if (storySince(s) || !isDay(today)) return
  const prev = s.story && typeof s.story === 'object' ? s.story as StoryState : {}
  s.story = { ...prev, since: today }
}

/**
 * After a change to the modules (a switch, a preset): when it left Story mode on, the story starts
 * today, unless it started before. Mutates the draft `s`.
 */
export function noteStoryStart(s: Partial<State>, today: ISODate): void {
  if (isOn(s, 'story')) startStory(s, today)
}

export interface Prologue {
  /** The first day trained, and the last one before the story started. */
  first: ISODate
  last: ISODate
  sessions: number
  sets: number
  records: number
  /** Weeks with training. */
  weeks: number
  /** The exercise trained in the most sessions, and in how many. */
  signature: { exId: string; sessions: number } | null
}

/** The training before the story started, or null when there was none. */
export function prologueOf(S: State | null | undefined, since: ISODate | null = storySince(S)): Prologue | null {
  if (!since) return null
  const days = dayFacts(S).filter(d => d.day < since)
  if (!days.length) return null
  const ws = weekStartOf(S)
  const count = new Map<string, number>()
  for (const { w, day } of datedWorkouts(S)) {
    if (day >= since) continue
    for (const id of trainedExercises(w)) count.set(id, (count.get(id) || 0) + 1)
  }
  let signature: Prologue['signature'] = null
  for (const [exId, n] of count) {
    if (!signature || n > signature.sessions || (n === signature.sessions && exId < signature.exId)) signature = { exId, sessions: n }
  }
  return {
    first: days[0]!.day,
    last: days[days.length - 1]!.day,
    sessions: days.reduce((n, d) => n + d.sessions, 0),
    sets: days.reduce((n, d) => n + d.sets, 0),
    records: days.reduce((n, d) => n + d.records, 0),
    weeks: new Set(days.map(d => weekKey(d.day, ws))).size,
    signature,
  }
}
