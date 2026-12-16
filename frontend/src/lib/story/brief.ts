// Story mode: what goes to the Coach when it is asked to tell a chapter (the `story` job,
// api/coach/core/story.js, which bounds it all again). One chapter's facts, with exercises by the
// name the lifter sees, and the plain version the app already shows, so the scene keeps its facts.
// Nothing else about the lifter: no plan, no notes, no body weight, no other sessions.
//
// `sig` is the chapter's fingerprint. A scene is kept with the fingerprint it was told from
// (lib/story/scenes.ts) and shown only while the chapter still reads the same: the chapter you
// are in changes with every session, a finished one only if its history is edited.
import { chapterOf } from './level.ts'
import { arcCopy, chapterText, exerciseLabel } from './copy.ts'
import type { ChapterText } from './copy.ts'
import { sceneOf } from './scenes.ts'
import type { Story } from './index.ts'
import type { RankId } from './level.ts'
import type { ISODate, State } from '../../types/model.ts'

export const BRIEF_RECORDS = 5

export interface StoryBrief {
  chapter: { n: number; rank: RankId; inArc: number; arc: string; current: boolean }
  from: ISODate | null
  to: ISODate | null
  sessions: number
  sets: number
  unit: 'kg' | 'lb'
  records: { exercise: string; est: number; prev?: number; day: ISODate }[]
  bosses: { exercise: string; shadow: number; best?: number; defeated: boolean }[]
  base: ChapterText
  previous?: ChapterText
}

// The estimates as the plain version shows them (copy.ts estText), so the scene can quote either.
const half = (v: number): number => Math.round(v * 2) / 2

/** The brief for chapter `n` of `story`, and its fingerprint; null for a chapter not there. */
export function storyBrief(S: State, story: Story, n: number): { brief: StoryBrief; sig: string } | null {
  const ch = story.chapters.find(c => c.n === n)
  if (!ch) return null
  const c = chapterOf(n)
  const records = [...ch.records]
    .sort((a, b) => (b.prev > 0 ? b.est / b.prev : 0) - (a.prev > 0 ? a.est / a.prev : 0) || (a.day < b.day ? 1 : -1))
    .map(r => ({ exercise: exerciseLabel(r.exId, S), est: half(r.est), ...(r.prev > 0 ? { prev: half(r.prev) } : {}), day: r.day }))
    .filter(r => r.exercise)
    .slice(0, BRIEF_RECORDS)
  // The boss fights are today's: they belong to the chapter being written, not an old one.
  const bosses = ch.current
    ? story.bosses.map(b => ({ exercise: exerciseLabel(b.exId, S), shadow: half(b.shadow.est), ...(b.now ? { best: half(b.now.est) } : {}), defeated: b.defeated })).filter(b => b.exercise)
    : []
  const before = story.chapters.find(x => x.n === n - 1)
  const previous = before ? (sceneOf(S, before.n, null) || chapterText(before, S)) : null
  const brief: StoryBrief = {
    chapter: { n, rank: c.rank, inArc: c.inArc, arc: arcCopy(c.rank).title, current: ch.current },
    from: ch.from, to: ch.to, sessions: ch.sessions, sets: ch.sets,
    unit: S.unit === 'lb' ? 'lb' : 'kg',
    records, bosses,
    base: chapterText(ch, S),
    ...(previous ? { previous: { title: previous.title, lines: previous.lines } } : {}),
  }
  const sig = [n, ch.current ? 'c' : 'd', ch.sessions, ch.sets, ch.records.length, ch.to || '', bosses.filter(b => b.defeated).length].join(':')
  return { brief, sig }
}
