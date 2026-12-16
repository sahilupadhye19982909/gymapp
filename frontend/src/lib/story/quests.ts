// Story mode: quests. One daily quest and two weekly ones, picked so that every device picks the
// same, and sized from your own recent training so they ask a little more than usual, never a
// number out of a stranger's programme.
//
//   daily   one of: work sets, different exercises, minutes in the gym, a record. Picked by the
//           date. Its goal comes from the last RECENT training days before it. Minutes are only
//           offered when most of those days have a clock (imported sessions often do not).
//   weekly  "train N times" every week, N from the last WEEKS_BACK weeks, and one of: work sets
//           for the week (a tenth above the usual), or a record. Picked by the week.
//
// Read back, like everything in the story: the quests of a past day or week are the ones it would
// have shown then, so finishing an old week's quest still counts after an import, and a deleted
// workout can undo one. The goal of a quest only reads training from before it, so logging today
// never moves today's goal.
import { addDays, clamp, dayFacts, hash, median } from './facts.ts'
import type { DayFacts } from './facts.ts'
import { weekKey, weekStartOf } from '../format.ts'
import type { ISODate, State } from '../../types/model.ts'

export type DayQuestKind = 'sets' | 'exercises' | 'minutes' | 'record'
export type WeekQuestKind = 'sessions' | 'weekSets' | 'record'

export interface Quest {
  /** Stable: the same quest has the same id on every device, e.g. 'd:2026-12-16' or 'w2:2026-12-14'. */
  id: string
  scope: 'day' | 'week'
  kind: DayQuestKind | WeekQuestKind
  /** The day, or the first day of the week, it belongs to. */
  key: ISODate
  goal: number
  progress: number
  done: boolean
  xp: number
}

export const QUEST_XP = { day: 25, week: 50 } as const
/** How many earlier training days size a daily quest. */
export const RECENT = 8
/** How many earlier weeks size a weekly quest. */
export const WEEKS_BACK = 4

const DAY_KINDS: DayQuestKind[] = ['sets', 'exercises', 'record']
const round5 = (n: number): number => Math.round(n / 5) * 5

/** The daily quest of `day`. `prior` is the training days before it, oldest first. */
export function dayQuest(day: ISODate, prior: DayFacts[], facts: DayFacts | null): Quest {
  const recent = prior.slice(-RECENT)
  const kinds: DayQuestKind[] = [...DAY_KINDS]
  const timed = recent.filter(d => d.timed > 0)
  if (recent.length >= 3 && timed.length * 2 >= recent.length) kinds.push('minutes')
  const kind = kinds[hash('d:' + day) % kinds.length]!
  let goal = 1, progress = 0
  if (kind === 'sets') {
    goal = recent.length ? clamp(Math.round(median(recent.map(d => d.sets))) + 2, 6, 40) : 10
    progress = facts?.sets || 0
  } else if (kind === 'exercises') {
    goal = recent.length ? clamp(Math.round(median(recent.map(d => d.exercises))) + 1, 3, 10) : 4
    progress = facts?.exercises || 0
  } else if (kind === 'minutes') {
    goal = clamp(round5(median(timed.map(d => d.minutes))), 20, 120)
    progress = facts?.minutes || 0
  } else {
    progress = facts?.records || 0
  }
  return { id: 'd:' + day, scope: 'day', kind, key: day, goal, progress, done: progress >= goal, xp: QUEST_XP.day }
}

export interface WeekTally { sessions: number; sets: number; records: number }

export function weekTallies(days: DayFacts[], ws: number): Map<ISODate, WeekTally> {
  const out = new Map<ISODate, WeekTally>()
  for (const d of days) {
    const k = weekKey(d.day, ws)
    const t = out.get(k) || { sessions: 0, sets: 0, records: 0 }
    t.sessions += d.sessions
    t.sets += d.sets
    t.records += d.records
    out.set(k, t)
  }
  return out
}

/** The two weekly quests of the week starting `key`. `first` is the first week with training. */
export function weekQuests(key: ISODate, tallies: Map<ISODate, WeekTally>, first: ISODate | null): Quest[] {
  // The weeks before this one that the profile already trained in (the ones before the first
  // workout ever say nothing about how often you train).
  const back: WeekTally[] = []
  for (let i = 1; i <= WEEKS_BACK; i++) {
    const k = addDays(key, -7 * i)
    if (!first || k < first) break
    back.push(tallies.get(k) || { sessions: 0, sets: 0, records: 0 })
  }
  const now = tallies.get(key) || { sessions: 0, sets: 0, records: 0 }
  const avg = (f: (t: WeekTally) => number): number => back.reduce((n, t) => n + f(t), 0) / back.length
  const sessionsGoal = back.length ? clamp(Math.round(avg(t => t.sessions)), 1, 6) : 3
  const quests: Quest[] = [
    { id: 'w1:' + key, scope: 'week', kind: 'sessions', key, goal: sessionsGoal, progress: now.sessions, done: now.sessions >= sessionsGoal, xp: QUEST_XP.week },
  ]
  const second: WeekQuestKind = hash('w:' + key) % 2 ? 'record' : 'weekSets'
  if (second === 'weekSets') {
    const goal = back.length ? Math.max(10, round5(avg(t => t.sets) * 1.1)) : 30
    quests.push({ id: 'w2:' + key, scope: 'week', kind: 'weekSets', key, goal, progress: now.sets, done: now.sets >= goal, xp: QUEST_XP.week })
  } else {
    quests.push({ id: 'w2:' + key, scope: 'week', kind: 'record', key, goal: 1, progress: now.records, done: now.records >= 1, xp: QUEST_XP.week })
  }
  return quests
}

export interface QuestBoard {
  /** Today's daily quest. */
  today: Quest
  /** This week's two quests. */
  week: Quest[]
  /** Every quest finished up to and including today, old weeks and days included. */
  done: Quest[]
}

/** The quests of `today` and this week, and every quest ever finished. */
export function questBoard(S: State | null | undefined, today: ISODate): QuestBoard {
  const days = dayFacts(S).filter(d => d.day <= today)
  const ws = weekStartOf(S)
  const done: Quest[] = []
  days.forEach((d, i) => {
    const q = dayQuest(d.day, days.slice(Math.max(0, i - RECENT), i), d)
    if (q.done) done.push(q)
  })
  const tallies = weekTallies(days, ws)
  const first = days.length ? weekKey(days[0]!.day, ws) : null
  const thisWeek = weekKey(today, ws)
  for (const k of tallies.keys()) {
    if (k === thisWeek) continue
    for (const q of weekQuests(k, tallies, first)) if (q.done) done.push(q)
  }
  const week = weekQuests(thisWeek, tallies, first)
  for (const q of week) if (q.done) done.push(q)
  const last = days[days.length - 1]
  const todayFacts = last && last.day === today ? last : null
  const prior = todayFacts ? days.slice(0, -1) : days
  const todayQuest = dayQuest(today, prior.slice(-RECENT), todayFacts)
  // Today's quest is already in `done` when it is finished: it was read with the other days.
  return { today: todayQuest, week, done }
}
