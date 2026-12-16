// Story mode: what one finished workout did to the story, for the scene at the end of it
// (components/StoryFinish.jsx). Read back like everything else: the story without the workout
// and the story with it, side by side, so it tells the truth for a workout logged late or
// backdated too.
//
//   xp        what the workout added (never below 0: a backdated session can take a record off a
//             later day, and the scene is not the place to show a loss)
//   levels    the level before and after; a new rank is a new arc
//   quests    the quests the workout finished, today's and this week's
//   records   the exercises it set a new best estimated 1RM on
//   bosses    the boss fights it won
import { datedWorkouts, recordsByDay } from './facts.ts'
import { chapterOf, levelFor, xpOf } from './level.ts'
import type { Chapter, Level } from './level.ts'
import { questBoard } from './quests.ts'
import type { Quest } from './quests.ts'
import { bossesOf } from './boss.ts'
import type { Boss } from './boss.ts'
import { weekKey, weekStartOf } from '../format.ts'
import type { ISODate, State, Workout } from '../../types/model.ts'

export interface FinishRecord { exId: string; est: number; prev: number }

export interface StoryFinish {
  xp: number
  before: Level
  after: Level
  /** Levels gained, 0 for none. */
  levelsUp: number
  /** The chapter you are in after the workout; `arcUp` when it opened a new arc (rank). */
  chapter: Chapter
  arcUp: boolean
  quests: Quest[]
  records: FinishRecord[]
  bosses: Boss[]
}

/** The workouts of `S` without `w` (matched by id), as a state to read the story from. */
function without(S: State, w: Workout): State {
  const list = Array.isArray(S.workouts) ? S.workouts : []
  return { ...S, workouts: list.filter(x => x !== w && !(w?.id != null && x?.id === w.id)) }
}

/** The story the workout `w` wrote. `S` is the state with `w` already saved in it. */
export function storyFinish(S: State, w: Workout, today: ISODate): StoryFinish | null {
  if (!S || !w) return null
  const day = datedWorkouts({ workouts: [w] } as Partial<State>)[0]?.day
  if (!day) return null
  const S0 = without(S, w)
  const x0 = xpOf(S0, today), x1 = xpOf(S, today)
  const before = levelFor(x0.total), after = levelFor(x1.total)
  const ch0 = chapterOf(before.n), chapter = chapterOf(after.n)

  const done0 = new Set(questBoard(S0, today).done.map(q => q.id))
  // Only quests of the workout's own day and week can be finished by it.
  const wk = weekKey(day, weekStartOf(S))
  const quests = questBoard(S, today).done.filter(q => !done0.has(q.id) && q.key === (q.scope === 'week' ? wk : day))

  const r0 = recordsByDay(S0).get(day), r1 = recordsByDay(S).get(day)
  const records: FinishRecord[] = []
  for (const [exId, r] of r1 || []) {
    const old = r0?.get(exId)
    if (!old || r.est > old.est) records.push({ exId, est: r.est, prev: r.prev })
  }

  const won0 = new Set(bossesOf(S0, today).filter(b => b.defeated).map(b => b.exId))
  const bosses = bossesOf(S, today).filter(b => b.defeated && !won0.has(b.exId) && b.now?.d === day)

  return {
    xp: Math.max(0, x1.total - x0.total),
    before,
    after,
    levelsUp: Math.max(0, after.n - before.n),
    chapter,
    arcUp: chapter.arc > ch0.arc,
    quests,
    records,
    bosses,
  }
}
