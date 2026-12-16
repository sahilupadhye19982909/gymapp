// Story mode on Home (lib/story/, docs/dev/STORY.md): your rank, the chapter you are in, how far
// to the next level and today's quest. A tap opens the story (views/Story.jsx). Only with the
// module on (Home's `on('story')`), and drawn from the log alone, so it needs nothing stored.
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { storyOf } from '../lib/story/index.ts'
import { chapterTitle, questText } from '../lib/story/copy.ts'
import { fmtNum, todayISO } from '../lib/format.ts'
import { t } from '../lib/i18n.js'
import CardHead from './CardHead.jsx'
import Icon from './Icon.jsx'
import './Story.css'

/**
 * The story as it stands today, read again only when something it reads from changes. The read
 * is a few milliseconds on a long log (lib/story/facts.ts keeps the day summaries per list).
 */
export function useStory(S, today = todayISO()) {
  return useMemo(() => storyOf(S, today),
    [S?.workouts, S?.oneRmFormula, S?.keyLifts, S?.story, S?.weekStart, S?.unit, S?.customEx, today])
}

/** "100 XP to level 3" */
export const xpText = level => t('{0} XP to level {1}', fmtNum(level.need), level.n + 1)

export function QuestRow({ q }) {
  const pct = Math.min(1, q.progress / q.goal)
  return <div className={'story-quest' + (q.done ? ' done' : '')}>
    <span className="box" aria-hidden="true">{q.done ? <Icon name="check" /> : null}</span>
    <span className="qt">{questText(q)}</span>
    <span className="qn">{q.done ? <span className="xp">+{q.xp} XP</span> : fmtNum(Math.min(q.progress, q.goal)) + ' / ' + fmtNum(q.goal)}</span>
    {!q.done && <span className="story-bar thin" role="presentation"><i style={{ width: pct * 100 + '%' }} /></span>}
    {q.done && <span className="vh">{t('Done')}</span>}
  </div>
}

export function StoryCard({ S }) {
  const nav = useNavigate()
  const story = useStory(S)
  const { level, chapter } = story
  return <div className="card tap-host story-card story-hero" data-rank={chapter.rank}>
    <CardHead glyph={<span className="story-rank sm">{chapter.rank}</span>}
      eyebrow={t('Level {0}', level.n)} title={chapterTitle(chapter.n)}
      open={{ onClick: () => nav('/story') }} action={<Icon name="chevronRight" className="chev" />} />
    <div className="story-bar xp" role="progressbar" aria-label={xpText(level)}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level.pct * 100)}>
      <i style={{ width: level.pct * 100 + '%' }} />
    </div>
    <div className="story-xp-line"><span>{xpText(level)}</span></div>
    <QuestRow q={story.quests.today} />
  </div>
}
