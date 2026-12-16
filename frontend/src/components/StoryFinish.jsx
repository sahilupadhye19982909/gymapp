// Story mode at the end of a workout (sheets.jsx FinishSummary, with the module on): one manga
// panel with the XP the session earned, the bar filling up, and what it did to the story, a new
// level or rank, quests cleared and boss fights won (lib/story/finish.ts). When nothing big
// happened the sensei says a word. Records already have their own lines in the summary above.
import { useMemo } from 'react'
import { storyFinish } from '../lib/story/finish.ts'
import { bossText, chapterTitle, levelUpText, questText } from '../lib/story/copy.ts'
import { hash } from '../lib/story/facts.ts'
import { fmtNum, todayISO } from '../lib/format.ts'
import { t } from '../lib/i18n.js'
import { xpText } from './StoryCard.jsx'
import Icon from './Icon.jsx'
import './Story.css'

const senseiLines = () => [
  t('The sensei nods. That is all you get, and it is enough.'),
  t('Another page turned. Your shadow falls a little further behind.'),
  t('The dojo is quiet again. You will be back.'),
]

export default function StoryFinish({ S, w }) {
  // Read again only when what the story reads from changes, not for a photo added below.
  const f = useMemo(() => storyFinish(S, w, todayISO()), // eslint-disable-line react-hooks/exhaustive-deps
    [S?.workouts, S?.oneRmFormula, S?.keyLifts, S?.weekStart, S?.unit, S?.customEx, w?.id])
  if (!f) return null
  const { after, chapter } = f
  const lines = []
  if (f.levelsUp) lines.push({ k: 'lv', icon: 'bolt', text: levelUpText(after.n), big: true })
  for (const q of f.quests) lines.push({ k: 'q' + q.id, icon: 'check', text: t('Quest cleared: {0}', questText(q)), xp: q.xp })
  for (const b of f.bosses) lines.push({ k: 'b' + b.exId, icon: 'trophy', text: t('Boss defeated: {0}', bossText(b, S).title) })
  if (!lines.length) { const s = senseiLines(); lines.push({ k: 's', text: s[hash(String(w?.id ?? '')) % s.length], quiet: true }) }
  // The bar fills from where the workout found you; across a level it starts from empty.
  const from = f.levelsUp ? 0 : f.before.pct
  return <div className="story-panel story-hero story-fin" data-rank={chapter.rank} data-story-finish>
    <div className="story-hero-row">
      <span className={'story-rank sm' + (f.arcUp ? ' up' : '')} aria-hidden="true">{chapter.rank}</span>
      <div className="story-hero-t">
        <span className="lbl2">{chapterTitle(chapter.n)}</span>
        <span className="story-fin-xp">+{fmtNum(f.xp)} XP</span>
      </div>
    </div>
    <div className="story-bar xp" role="progressbar" aria-label={xpText(after)}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(after.pct * 100)}
      style={{ '--from': from * 100 + '%' }}>
      <i style={{ width: after.pct * 100 + '%' }} />
    </div>
    <div className="story-xp-line"><span>{t('Level {0}', after.n)}</span><span>{xpText(after)}</span></div>
    <ul className="story-fin-lines">
      {lines.map(l => <li key={l.k} className={(l.big ? 'big' : '') + (l.quiet ? ' quiet' : '')}>
        {l.icon && <Icon name={l.icon} />}<span>{l.text}</span>{l.xp ? <span className="xp">+{l.xp} XP</span> : null}
      </li>)}
    </ul>
  </div>
}
