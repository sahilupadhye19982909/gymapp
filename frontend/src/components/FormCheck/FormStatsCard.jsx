// Stats' Form part (README, Form check: Using the results): the score over time of one exercise,
// the faults that come up most often and how the score holds up from set to set. The numbers come
// from lib/form/stats.ts; this only draws them. A tap on a point's date opens nothing new: the
// saved checks are already listed under the exercise and the workout.
import { useMemo, useState } from 'react'
import { t, tn } from '../../lib/i18n.js'
import { fmtNum } from '../../lib/format.ts'
import { exOr } from '../../lib/exercises.ts'
import { exerciseNameText } from '../../lib/format.ts'
import { formStats } from '../../lib/form/stats.ts'
import LineChart from '../LineChart.jsx'
import { BarRow } from '../StatBars.jsx'
import { Button, Segmented, SelectRow } from '../ui.jsx'
import { tone } from './RepStrip.jsx'
import { limitsSheet, hasLimits } from './LimitsSheet.jsx'
import './form-check.css'

const nameOf = id => exerciseNameText(exOr(id))
const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + fmtNum(Math.abs(v))

export default function FormStatsCard({ S }) {
  const all = useMemo(() => formStats(S.workouts), [S.workouts])
  const [pick, setPick] = useState(null)
  const [scope, setScope] = useState('ex')
  const ex = all.exercises.find(e => e.exId === pick) || all.exercises[0]
  const narrowed = useMemo(() => (ex && scope === 'ex' ? formStats(S.workouts, { exId: ex.exId }) : all), [S.workouts, ex?.exId, scope, all])
  if (!ex) return null

  const pts = ex.points.map(p => ({ t: p.at, y: p.score, d: p.d }))
  const name = nameOf(ex.exId)
  const { faults, fatigue } = narrowed
  const top = faults[0]
  // The pattern the picked exercise was last checked as: its limits are the ones to change.
  const pattern = ex.pattern

  return <div className="card fc-stats" data-form-stats>
    <h2>{t('Form score')}</h2>
    {all.exercises.length > 1 && <SelectRow icon="figureStrength" title={t('Exercise')} value={ex.exId}
      options={all.exercises.map(e => ({ value: e.exId, label: nameOf(e.exId) }))} onChange={setPick} />}
    <div className="fc-stats-sum" data-form-summary>
      <span>{t('Last')} <b className={tone(ex.last)}>{ex.last}</b></span>
      <span>{t('Best')} <b className={tone(ex.best)}>{ex.best}</b></span>
      {ex.delta != null && <span className="muted">{t('{0} against your earlier checks', signed(ex.delta))}</span>}
    </div>
    {pts.length > 1
      ? <div className="chart"><LineChart points={pts} h={130} unit="/100" ariaLabel={t('Form score') + ': ' + name} /></div>
      : <div className="muted small">{t('Check {0} again to see your form over time.', name)}</div>}

    {all.exercises.length > 1 && <Segmented className="fc-stats-scope" value={scope} onChange={setScope}
      options={[{ value: 'ex', label: t('This exercise') }, { value: 'all', label: t('All exercises') }]} />}

    <h4 className="sec">{t('Most common faults')}</h4>
    {faults.length
      ? <>
        {faults.map(f => <BarRow key={f.key} label={t(f.name)} fill={f.sets / f.measured} tone={f.fails ? 'above' : 'neutral'}
          value={t('{0} of {1}', f.sets, f.measured)}
          ariaLabel={t('{0}: in {1} of {2} checked sets', t(f.name), f.sets, f.measured)} data-fault={f.key} />)}
        <div className="small fc-stats-cue">{t('Work on this first: {0}', t(top.cue))}</div>
      </>
      : <div className="muted small">{t('No faults in these checks. Keep it up.')}</div>}

    <h4 className="sec">{t('Fatigue across sets')}</h4>
    {fatigue
      ? <>
        {fatigue.bySet.map(s => <BarRow key={s.n} label={t('Set {0}', s.n)} fill={s.mean / 100} tone="acc"
          value={fmtNum(s.mean)} ariaLabel={t('Set {0}: {1} out of 100', s.n, fmtNum(s.mean))} data-fatigue-set={s.n} />)}
        <div className="small muted" data-fatigue-note>{
          fatigue.delta <= -5 ? t('Your form slips by {0} points from the first filmed set to the last. Rest longer or stop a set earlier.', fmtNum(Math.abs(fatigue.delta)))
            : t('Your form holds from the first filmed set to the last ({0} points).', signed(fatigue.delta))
        } {tn('From {0} workout.', 'From {0} workouts.', fatigue.sessions)}</div>
      </>
      : <div className="muted small">{t('Film two or more sets of an exercise in one workout to see how your form holds up.')}</div>}

    {pattern && hasLimits(pattern) && <Button size="sm" variant="ghost" icon="slider" data-fc-limits-open onClick={() => limitsSheet(pattern)}>{t('Limits for {0}', name)}</Button>}
  </div>
}
