// Story mode (Settings → Modules, off until switched on): your training told as an original
// shonen story. A rookie walks into a hidden dojo, trains under a gruff sensei and climbs the
// ranks from E to S, one chapter a level, against the one rival who always keeps up: yourself.
//
// Everything is read back from the log (lib/story/facts.ts), so there is nothing to sync but the
// day the story started (lib/story/prologue.ts). The parts:
//   level.ts     XP, level, rank (the arcs) and chapter
//   stats.ts     the character sheet: strength, endurance, discipline
//   quests.ts    one daily and two weekly quests, sized from your own training
//   boss.ts      boss fights against your best from before the last four weeks
//   prologue.ts  the story so far, from the training logged before it started
//   timeline.ts  the day each chapter began and what happened in it
//   copy.ts      the words: arcs, chapters, prologue, quests, bosses (in every locale pack)
import { chapterOf, levelFor, xpOf } from './level.ts'
import type { Chapter, Level, XpBreakdown } from './level.ts'
import { statsOf } from './stats.ts'
import type { CharacterStats } from './stats.ts'
import { questBoard } from './quests.ts'
import type { Quest } from './quests.ts'
import { bossesOf } from './boss.ts'
import type { Boss } from './boss.ts'
import { prologueOf, storySince } from './prologue.ts'
import type { Prologue } from './prologue.ts'
import { chaptersOf } from './timeline.ts'
import type { ChapterSpan } from './timeline.ts'
import type { ISODate, State } from '../../types/model.ts'

export interface Story {
  since: ISODate | null
  xp: XpBreakdown
  level: Level
  chapter: Chapter
  stats: CharacterStats
  quests: { today: Quest; week: Quest[]; doneCount: number }
  bosses: Boss[]
  /** The boss you are facing now: the closest one still standing. */
  boss: Boss | null
  prologue: Prologue | null
  /** Every chapter so far, the last one the chapter you are in. */
  chapters: ChapterSpan[]
}

/** The whole story as it stands on `today`. */
export function storyOf(S: State | null | undefined, today: ISODate): Story {
  const xp = xpOf(S, today)
  const level = levelFor(xp.total)
  const board = questBoard(S, today)
  const bosses = bossesOf(S, today)
  return {
    since: storySince(S),
    xp,
    level,
    chapter: chapterOf(level.n),
    stats: statsOf(S, today),
    quests: { today: board.today, week: board.week, doneCount: board.done.length },
    bosses,
    boss: bosses.find(b => !b.defeated) || null,
    prologue: prologueOf(S),
    chapters: chaptersOf(S, today),
  }
}
