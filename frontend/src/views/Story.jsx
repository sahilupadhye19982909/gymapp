// Story mode (Settings → Modules; lib/story/, docs/dev/STORY.md): your training as an original
// shonen story. One page, top to bottom: who you are now (rank, level, the character sheet),
// what to do (quests), who to beat (your own shadow), and the story so far, the chapter you are
// in first, the earlier ones folded, and the prologue last.
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { fmtNum } from '../lib/format.ts'
import { arcCopy, bossText, chapterText, estText, prologueText, rankLabel } from '../lib/story/copy.ts'
import { bossHp } from '../lib/story/boss.ts'
import { STAT_MAX } from '../lib/story/stats.ts'
import { useStory, xpText, QuestRow } from '../components/StoryCard.jsx'
import Icon from '../components/Icon.jsx'
import '../components/Story.css'

function Bar({ pct, kind = '', label }) {
  const v = Math.round(Math.min(1, Math.max(0, pct)) * 100)
  return <span className={'story-bar' + (kind ? ' ' + kind : '')} role="progressbar" aria-label={label}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}><i style={{ width: v + '%' }} /></span>
}

function Chapter({ text }) {
  return <div className="story-ch">{text.lines.map((l, i) => <p key={i}>{l}</p>)}</div>
}

export default function Story() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const story = useStory(S)
  const { level, chapter, stats, quests, bosses, chapters, prologue } = story
  const arc = arcCopy(chapter.rank)
  const now = chapters[chapters.length - 1]
  const nowText = chapterText(now, S)
  const earlier = chapters.slice(0, -1).reverse()
  const stat = [['Strength', t('Strength'), stats.strength], ['Endurance', t('Endurance'), stats.endurance], ['Discipline', t('Discipline'), stats.discipline]]
  return <div className="story" data-rank={chapter.rank}>
    <div className="hdr"><button className="iconbtn" data-back="/home" onClick={() => nav('/home')} aria-label={t('Home')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, marginInlineStart: 12 }}><h1>{t('Story mode')}</h1><div className="sub">{arc.title}</div></div></div>

    {/* Who you are now. */}
    <section className="story-panel story-hero" aria-label={t('Character')}>
      <div className="story-hero-row">
        <span className="story-rank" aria-hidden="true">{chapter.rank}</span>
        <div className="story-hero-t">
          <span className="lbl2">{t('Level {0}', level.n)}</span>
          <span className="tt">{rankLabel(chapter.rank)}</span>
        </div>
      </div>
      <div style={{ marginTop: 12 }}><Bar pct={level.pct} kind="xp" label={xpText(level)} /></div>
      <div className="story-xp-line"><span>{xpText(level)}</span><span>{fmtNum(level.xp)} XP</span></div>
      <div className="story-stats" style={{ marginTop: 14 }}>
        {stat.map(([k, label, v]) => <div key={k} className="story-stat">
          <span>{label}</span><Bar pct={v / STAT_MAX} kind="thin" label={label} /><b>{v}</b>
        </div>)}
      </div>
    </section>

    {/* What to do. */}
    <section className="story-panel">
      <h2>{t('Quests')}</h2>
      <div className="story-quests">
        <div className="story-q-h">{t('Today')}</div>
        <QuestRow q={quests.today} />
        <div className="story-q-h">{t('This week')}</div>
        {quests.week.map(q => <QuestRow key={q.id} q={q} />)}
      </div>
    </section>

    {/* Who to beat: your own shadow. */}
    <section className="story-panel">
      <h2>{t('Boss fights')}</h2>
      {bosses.length ? bosses.map(b => {
        const bt = bossText(b, S)
        return <div key={b.exId} className={'story-boss' + (b.defeated ? ' won' : '')}>
          <span className="bt">{bt.title}</span>
          <Bar pct={bossHp(b)} kind="hp" label={bt.title} />
          <span className="bg">{bt.goal}{' '}
            {b.now ? t('Your best now: {0}', estText(b.now.est, S)) : t('Not trained in the last four weeks.')}</span>
        </div>
      }) : <p className="story-empty">{t('No shadow to fight yet. Train a lift for a few weeks and its shadow will appear.')}</p>}
    </section>

    {/* The story so far. */}
    <section className="story-panel">
      <h3 className="story-ch-t">{nowText.title}</h3>
      {now.sessions || chapters.length > 1 ? <Chapter text={nowText} />
        : <p className="story-empty">{arc.intro} {t('Start training and the first chapter writes itself.')}</p>}
    </section>

    {(earlier.length > 0 || prologue) && <section className="story-panel story-chs">
      <h2>{t('Earlier chapters')}</h2>
      {earlier.map(ch => {
        const text = chapterText(ch, S)
        return <details key={ch.n}><summary>{text.title}</summary><Chapter text={text} /></details>
      })}
      {prologue && (() => {
        const text = prologueText(prologue, S)
        return <details><summary>{text.title}</summary><Chapter text={text} /></details>
      })()}
    </section>}
  </div>
}
