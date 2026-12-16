// Story mode: experience, level, rank and chapter.
//
// XP comes from the whole training log, the history from before Story mode was switched on
// included (the prologue tells that part, lib/story/prologue.ts):
//   XP.session  every session
//   XP.set      every work set, up to SET_CAP a session (lib/story/facts.ts)
//   XP.record   every exercise whose estimated 1RM went past all its earlier ones
//   XP.week     every week with training, on top
//   quests      every daily and weekly quest finished (lib/story/quests.ts QUEST_XP)
// Level n starts at STEP · n(n−1)/2 XP: 0, 150, 450, 900, … Three steady sessions a week lands
// around level 15 (rank B) after a year and S rank after about four.
//
// RANKS are the story's arcs, E to S, and every level is a chapter of its arc.
import { SET_CAP, datedWorkouts, dayFacts, workSets } from './facts.ts'
import { questBoard } from './quests.ts'
import { weekKey, weekStartOf } from '../format.ts'
import type { ISODate, State } from '../../types/model.ts'

export const XP = { session: 20, set: 2, record: 15, week: 10 } as const
export const STEP = 150

export interface XpBreakdown {
  sessions: number
  sets: number
  records: number
  weeks: number
  quests: number
  total: number
}

/** Where the XP came from, counting everything logged up to and including `today`. */
export function xpOf(S: State | null | undefined, today: ISODate): XpBreakdown {
  let sessions = 0, sets = 0
  for (const { w, day } of datedWorkouts(S)) {
    if (day > today) continue
    sessions += XP.session
    sets += XP.set * Math.min(SET_CAP, workSets(w))
  }
  const days = dayFacts(S).filter(d => d.day <= today)
  const records = XP.record * days.reduce((n, d) => n + d.records, 0)
  const ws = weekStartOf(S)
  const weeks = XP.week * new Set(days.map(d => weekKey(d.day, ws))).size
  const quests = questBoard(S, today).done.reduce((n, q) => n + q.xp, 0)
  return { sessions, sets, records, weeks, quests, total: sessions + sets + records + weeks + quests }
}

/** The XP level `n` starts at. */
export const levelStart = (n: number): number => (STEP * n * (n - 1)) / 2

export interface Level {
  n: number
  xp: number
  /** XP at the start of this level and of the next. */
  start: number
  next: number
  /** XP into this level, and still needed for the next. */
  into: number
  need: number
  /** 0 to 1, through this level. */
  pct: number
}

export function levelFor(xp: number): Level {
  const p = Math.max(0, Math.floor(Number(xp) || 0))
  let n = 1
  while (levelStart(n + 1) <= p && n < 999) n++
  const start = levelStart(n), next = levelStart(n + 1)
  return { n, xp: p, start, next, into: p - start, need: next - p, pct: (p - start) / (next - start) }
}

export type RankId = 'E' | 'D' | 'C' | 'B' | 'A' | 'S'
/** The ranks, lowest first, with the level each one starts at. Each is an arc of the story. */
export const RANKS: { id: RankId; from: number }[] = [
  { id: 'E', from: 1 },
  { id: 'D', from: 5 },
  { id: 'C', from: 10 },
  { id: 'B', from: 15 },
  { id: 'A', from: 20 },
  { id: 'S', from: 30 },
]

export interface Chapter {
  /** The rank, which is also the arc. */
  rank: RankId
  /** 0 for the first arc (E). */
  arc: number
  /** The chapter number across the whole story: the level. */
  n: number
  /** 1 for the first chapter of the arc. */
  inArc: number
  /** Chapters in this arc; null for the last arc, which goes on. */
  arcLength: number | null
}

/** The chapter, and the arc it belongs to, that a level stands for. */
export function chapterOf(level: number): Chapter {
  const n = Math.max(1, Math.floor(Number(level) || 1))
  let arc = 0
  while (arc + 1 < RANKS.length && RANKS[arc + 1]!.from <= n) arc++
  const r = RANKS[arc]!
  const nxt = RANKS[arc + 1]
  return { rank: r.id, arc, n, inArc: n - r.from + 1, arcLength: nxt ? nxt.from - r.from : null }
}
