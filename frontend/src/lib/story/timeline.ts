// Story mode: when each chapter began, and what happened in it.
//
// The XP of lib/story/level.ts, credited to the day it was earned:
//   sessions, sets and records  on the day they were logged
//   the week                    on the first training day of the week
//   a daily quest               on its day
//   a weekly quest              on the day its goal was reached
// so the running total on the last day is xpOf(S, today).total (the tests hold them together),
// and the day each level was reached is where its chapter begins.
//
// Chapter n holds the training after level n was reached, up to and including the day level n + 1
// was: the session that finishes a chapter belongs to it. Chapter 1 starts with the first session.
import { SET_CAP, datedWorkouts, dayFacts, recordsByDay, workSets } from './facts.ts'
import type { DayFacts } from './facts.ts'
import { RECENT, dayQuest, weekQuests, weekTallies } from './quests.ts'
import type { Quest } from './quests.ts'
import { XP, levelFor } from './level.ts'
import { weekKey, weekStartOf } from '../format.ts'
import type { ISODate, State } from '../../types/model.ts'

export interface XpDay { day: ISODate; xp: number; total: number }

const metricOf = (q: Quest, d: DayFacts): number => (q.kind === 'sessions' ? d.sessions : q.kind === 'weekSets' ? d.sets : d.records)

/** XP per training day up to `today`, oldest first, with the running total. */
export function xpTimeline(S: State | null | undefined, today: ISODate): XpDay[] {
  const days = dayFacts(S).filter(d => d.day <= today)
  if (!days.length) return []
  const xp = new Map<ISODate, number>(days.map(d => [d.day, 0]))
  const add = (day: ISODate, n: number) => xp.set(day, (xp.get(day) || 0) + n)
  for (const { w, day } of datedWorkouts(S)) {
    if (day > today) continue
    add(day, XP.session + XP.set * Math.min(SET_CAP, workSets(w)))
  }
  const ws = weekStartOf(S)
  const seen = new Set<ISODate>()
  const byWeek = new Map<ISODate, DayFacts[]>()
  days.forEach((d, i) => {
    add(d.day, XP.record * d.records)
    const k = weekKey(d.day, ws)
    if (!seen.has(k)) { seen.add(k); add(d.day, XP.week) }
    byWeek.set(k, [...(byWeek.get(k) || []), d])
    const q = dayQuest(d.day, days.slice(Math.max(0, i - RECENT), i), d)
    if (q.done) add(d.day, q.xp)
  })
  const tallies = weekTallies(days, ws)
  const first = weekKey(days[0]!.day, ws)
  for (const [k, list] of byWeek) {
    for (const q of weekQuests(k, tallies, first)) {
      if (!q.done) continue
      let run = 0
      const at = list.find(d => (run += metricOf(q, d)) >= q.goal)
      if (at) add(at.day, q.xp)
    }
  }
  let total = 0
  return days.map(d => { const n = xp.get(d.day) || 0; total += n; return { day: d.day, xp: n, total } })
}

/** The day each level from 2 up was reached: [{ n, day }], oldest first. */
export function levelUps(timeline: XpDay[]): { n: number; day: ISODate }[] {
  const out: { n: number; day: ISODate }[] = []
  let level = 1
  for (const d of timeline) {
    const n = levelFor(d.total).n
    while (level < n) out.push({ n: ++level, day: d.day })
  }
  return out
}

export interface ChapterRecord { exId: string; day: ISODate; est: number; prev: number }

export interface ChapterSpan {
  n: number
  /** The first and last day trained in it; null for a chapter passed through in one day. */
  from: ISODate | null
  to: ISODate | null
  /** The chapter you are in now, still being written. */
  current: boolean
  sessions: number
  sets: number
  records: ChapterRecord[]
}

/** Every chapter so far, from the first to the one you are in. */
export function chaptersOf(S: State | null | undefined, today: ISODate): ChapterSpan[] {
  const timeline = xpTimeline(S, today)
  const ups = levelUps(timeline)
  const days = dayFacts(S).filter(d => d.day <= today)
  const recs = recordsByDay(S)
  const last = ups.length + 1
  const out: ChapterSpan[] = []
  for (let n = 1; n <= last; n++) {
    const after = n === 1 ? null : ups[n - 2]!.day
    const upTo = n === last ? null : ups[n - 1]!.day
    const span = days.filter(d => (after === null || d.day > after) && (upTo === null || d.day <= upTo))
    const records: ChapterRecord[] = []
    for (const d of span) for (const [exId, r] of recs.get(d.day) || []) records.push({ exId, day: d.day, est: r.est, prev: r.prev })
    out.push({
      n,
      from: span[0]?.day || null,
      to: span[span.length - 1]?.day || null,
      current: n === last,
      sessions: span.reduce((s, d) => s + d.sessions, 0),
      sets: span.reduce((s, d) => s + d.sets, 0),
      records,
    })
  }
  return out
}

/** The record of a chapter worth telling: the biggest step over the best before it. */
export function highlightOf(records: ChapterRecord[]): ChapterRecord | null {
  let best: ChapterRecord | null = null
  for (const r of records) {
    const step = r.prev > 0 ? r.est / r.prev : 0
    const bestStep = best && best.prev > 0 ? best.est / best.prev : -1
    if (step > bestStep || (step === bestStep && best && r.day > best.day)) best = r
  }
  return best
}
