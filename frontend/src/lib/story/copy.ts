// Story mode: the words. Every line is written inside t() or tn() here, so
// scripts/check-source-strings.mjs finds it and every locale pack carries it. The engine
// (lib/story/*.ts) stays free of i18n.
//
// THE STORY. An original shonen training arc: a rookie at a hidden dojo, a gruff sensei, ranks
// from E to S and the shadow of your past self as the rival. Plain words, short sentences, no em
// dashes. These templates are the whole story without an AI coach; with one, the coach may
// rewrite a chapter from the same facts (docs/dev/STORY.md), and these stay the fallback.
//
// Lines are picked by the chapter's number, never at random, so a chapter reads the same every
// time it is opened and on every device.
import { t, tn } from '../i18n-core.ts'
import { fmtDate, fmtWeight, exerciseNameText } from '../format.ts'
import { EXIDX } from '../exercises.ts'
import { chapterOf } from './level.ts'
import type { RankId } from './level.ts'
import { highlightOf } from './timeline.ts'
import type { ChapterSpan } from './timeline.ts'
import type { Prologue } from './prologue.ts'
import type { Quest } from './quests.ts'
import type { Boss } from './boss.ts'
import type { State } from '../../types/model.ts'

/** The name of an exercise as the app shows it, or '' when it is not known. */
export function exerciseLabel(exId: string, S?: Partial<State> | null): string {
  const ex = EXIDX[exId] || (Array.isArray(S?.customEx) ? S.customEx.find(c => c?.id === exId) : null)
  return ex ? exerciseNameText(ex) : ''
}

/** An estimate in the profile's unit, to the half: "117.5 kg". */
export const estText = (est: number, S?: Partial<State> | null): string => fmtWeight(Math.round(est * 2) / 2, S?.unit === 'lb' ? 'lb' : 'kg')

/** The arc a rank stands for: its title and the line that opens it. */
export function arcCopy(rank: RankId): { title: string; intro: string } {
  switch (rank) {
    case 'E': return { title: t('The Dojo Gate'), intro: t('A rookie stands at the gate of a hidden dojo. The sensei does not even look up.') }
    case 'D': return { title: t('Iron Habits'), intro: t('The rookie is gone. In their place stands someone who shows up. The sensei finally learns your name.') }
    case 'C': return { title: t('The Shadow Rival'), intro: t('A shadow follows you into the dojo. It lifts what you lifted last month, and it never gets tired.') }
    case 'B': return { title: t('The Mountain Trial'), intro: t('The sensei leads you up the mountain. The air gets thinner. The bar does not get lighter.') }
    case 'A': return { title: t('The Hundred Battles'), intro: t('The other students go quiet when you walk in. You do not notice. You are counting reps.') }
    default: return { title: t('Beyond the Limit'), intro: t('There is no rank above this one. There is only the next session.') }
  }
}

const openers = (): string[] => [
  t('Morning. The dojo smells of chalk and stubbornness.'),
  t('Rain on the roof, iron in your hands.'),
  t('The sensei taps the bar twice. That means: again.'),
  t('Somewhere a rival is resting. You are not.'),
]

const closings = (): string[] => [
  t('“Strength is patience with a barbell,” says the sensei.'),
  t('“Rest well. Tomorrow we go again,” says the sensei.'),
  t('“Your only rival is who you were yesterday,” says the sensei.'),
  t('“That was a real rep,” says the sensei, and almost smiles.'),
]

/** The heading of a chapter: "Chapter 7: The Shadow Rival". */
export const chapterTitle = (n: number): string => t('Chapter {0}: {1}', n, arcCopy(chapterOf(n).rank).title)

export interface ChapterText { title: string; lines: string[] }

/** A chapter told from its facts. */
export function chapterText(ch: ChapterSpan, S?: Partial<State> | null): ChapterText {
  const c = chapterOf(ch.n)
  const lines: string[] = []
  // The first chapter of an arc opens with the arc; the others with a line of their own.
  if (c.inArc === 1) lines.push(arcCopy(c.rank).intro)
  else { const o = openers(); lines.push(o[(ch.n - 1) % o.length]!) }
  if (ch.sessions > 0) lines.push(tn('You came back to the dojo {0} time.', 'You came back to the dojo {0} times.', ch.sessions))
  const top = highlightOf(ch.records)
  const name = top ? exerciseLabel(top.exId, S) : ''
  if (top && name) lines.push(t('Your {0} broke through: {1} estimated.', name, estText(top.est, S)))
  else if (ch.sessions > 0 && !ch.current) lines.push(t('No new records this chapter. The sensei only nodded, and that is rare enough.'))
  if (ch.current) lines.push(t('This chapter is still being written.'))
  else { const cl = closings(); lines.push(cl[(ch.n - 1) % cl.length]!) }
  return { title: chapterTitle(ch.n), lines }
}

/** The prologue told from its facts. */
export function prologueText(p: Prologue, S?: Partial<State> | null): ChapterText {
  const lines = [
    t('Long before the dojo found you, you were already training.'),
    t('Your first session was on {0}.', fmtDate(p.first, true, true)),
    tn('{0} session before the story began.', '{0} sessions before the story began.', p.sessions),
  ]
  const name = p.signature ? exerciseLabel(p.signature.exId, S) : ''
  if (name) lines.push(t('Your signature technique: {0}.', name))
  lines.push(t('The sensei reads your log in silence, then says one word: “Again.”'))
  return { title: t('Prologue: Before the Gate'), lines }
}

/** "Rank B" */
export const rankLabel = (rank: RankId): string => t('Rank {0}', rank)

/** The line for reaching a level: a new rank says so, any other level opens its chapter. */
export function levelUpText(n: number): string {
  const c = chapterOf(n)
  return c.inArc === 1 && n > 1 ? t('Rank up! You are now rank {0}.', c.rank) : t('Level up! Chapter {0} begins.', n)
}

/** A quest as a goal: "Do 14 work sets today". */
export function questText(q: Quest): string {
  switch (q.kind) {
    case 'sets': return tn('Do {0} work set today', 'Do {0} work sets today', q.goal)
    case 'exercises': return tn('Train {0} different exercise today', 'Train {0} different exercises today', q.goal)
    case 'minutes': return tn('Train for {0} minute today', 'Train for {0} minutes today', q.goal)
    case 'sessions': return tn('Train {0} time this week', 'Train {0} times this week', q.goal)
    case 'weekSets': return tn('Do {0} work set this week', 'Do {0} work sets this week', q.goal)
    default: return q.scope === 'week' ? t('Set a record this week') : t('Set a record today')
  }
}

/** A boss as the screen names it: its title and what it takes to win. */
export function bossText(b: Boss, S?: Partial<State> | null): { title: string; goal: string } {
  const name = exerciseLabel(b.exId, S) || t('Unknown exercise')
  return {
    title: t('The shadow of your {0}', name),
    goal: b.defeated ? t('Defeated!') : t('Beat {0} estimated to win.', estText(b.shadow.est, S)),
  }
}
