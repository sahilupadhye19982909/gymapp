// The results of a form check: the clip with its skeleton (while it is still in memory), the
// score and the rep chips, the signal, what to fix first, the phase times, how form changed over
// the set and since last time, and every check. Works from the saved record alone too, which is
// all History has: no clip, one rep's signal.
import { useMemo, useState } from 'react'
import { t } from '../../lib/i18n.js'
import { localReport } from '../../lib/form/local-report.ts'
import { patternOfRecord } from '../../lib/form/limits.ts'
import Icon from '../Icon.jsx'
import Replay from './Replay.jsx'
import SignalChart from './SignalChart.jsx'
import RepStrip, { tone } from './RepStrip.jsx'
import ChecksList from './ChecksList.jsx'
import { limitsSheet, hasLimits } from './LimitsSheet.jsx'
import { Button } from '../ui.jsx'
import './form-check.css'

const mmss = s => { const m = Math.floor(s / 60), r = Math.round(s % 60); return m + ':' + String(r).padStart(2, '0') }
const unitText = u => (u === 'deg' ? '°' : u === 'cm' ? ' cm' : u === '%' ? ' %' : u === 's' ? ' s' : '')
const r1 = v => Math.round(v * 10) / 10
const VIEW_WORDS = () => ({ side: t('from the side'), front: t('from the front'), 45: t('from an angle') })

/** The 48 quantised points kept with a record, back as values. */
export const signalOf = rec => {
  const s = rec.signal
  if (!s) return null
  const q = s.q
  return { times: q.map((_, i) => i / (q.length - 1)), values: q.map(v => s.lo + (v / 255) * (s.hi - s.lo)) }
}

export default function FormCheckResults({ record, video, detail, trend, children }) {
  const [rep, setRep] = useState(null)
  const [head, setHead] = useState(null)
  const p = patternOfRecord(record)
  const rpt = useMemo(() => localReport(record), [record])
  const loop = rep != null && record.reps[rep] ? [record.reps[rep].t[0], record.reps[rep].t[2]] : null
  const live = video && detail
  const chart = detail
    ? { times: detail.t, values: detail.signal, reps: record.reps.map(r => ({ t0: r.t[0], t1: r.t[2] })) }
    : (() => { const s = signalOf(record); return s ? { ...s, reps: [{ t0: 0, t1: 1 }] } : null })()
  const worstCm = record.calib === 'none'

  return <div className="fc-sheet">
    <div className="fc-score" aria-live="polite">
      <b className={tone(record.score)}>{record.score}</b><span>{t('out of 100')}</span>
      <span style={{ marginInlineStart: 'auto' }} className="muted small">{t(p.name)} · {t('{0} reps', record.reps.length)}</span>
    </div>

    {!record.viewOk && <div className="fc-warn" role="note"><Icon name="info" /><span>{t('This clip was filmed {0}. This exercise is best checked {1}, so some checks may be off.', VIEW_WORDS()[record.view] || t('from a different angle'), VIEW_WORDS()[p.view.best])}</span></div>}

    {record.live && !live && <div className="muted small fc-note" data-live-note><Icon name="camera" /> {t('Checked live with the camera. No video was kept, so there is no replay.')}</div>}
    {live && <Replay url={video.url} frames={video.frames} loop={loop} onTime={live ? setHead : undefined} label={t('Your set with the tracked skeleton')} />}

    <RepStrip scores={record.reps.map(r => r.score)} active={rep} onPick={setRep} />
    {chart && <SignalChart {...chart} active={rep} head={live ? head : null} label={t('Joint angle over the set')} />}
    {live && <div className="muted small fc-note">{rep == null ? t('Tap a rep to watch just that one.') : t('Playing rep {0} on a loop. Tap it again for the whole set.', rep + 1)}</div>}

    {rpt.cue && <div className="fc-cue"><Icon name="sparkles" /><div><b>{t('Work on this first')}</b><div>{t(rpt.cue)}</div></div></div>}
    {!rpt.cue && <div className="fc-cue"><Icon name="check" /><div>{t('No faults to fix. Keep it up.')}</div></div>}

    {children}

    {rpt.faults.length > 0 && <div className="fc-sec">
      <h4>{t('What went wrong')}</h4>
      <ul className="fc-checks">
        {rpt.faults.slice(0, 4).map(f => <li key={f.id} className="fc-check">
          <span className={'dot l' + f.level} aria-hidden="true">{f.level === 2 ? '×' : '!'}</span>
          <span className="nm">{t(f.name)}</span>
          <span className="val">{r1(f.worst.m)}{unitText(f.worst.unit)} <span className="muted small">/ {r1(f.worst.target)}{unitText(f.worst.unit)}</span></span>
          <span className="cue muted small">{t('Rep {0}', f.reps.join(', '))} · {mmss(f.at)}</span>
        </li>)}
      </ul>
    </div>}

    {rpt.fatigue && <div className="fc-sec">
      <h4>{t('Form from first rep to last')}</h4>
      <div>{rpt.fatigue.delta >= -3
        ? t('Form held up: {0} on the first reps, {1} on the last.', rpt.fatigue.first, rpt.fatigue.last)
        : t('Form dropped {0} points: {1} on the first reps, {2} on the last.', -rpt.fatigue.delta, rpt.fatigue.first, rpt.fatigue.last)}</div>
    </div>}

    {trend && <div className="fc-sec">
      <h4>{t('Compared with last times')}</h4>
      <div className="fc-trend">
        <Icon name={trend.direction === 'up' ? 'arrowUp' : trend.direction === 'down' ? 'arrowDown' : 'minus'} />
        <span>{trend.direction === 'flat'
          ? t('About the same as your last {0} checks of this exercise.', trend.n)
          : trend.direction === 'up'
            ? t('{0} points better than your last {1} checks of this exercise.', trend.scoreDelta, trend.n)
            : t('{0} points worse than your last {1} checks of this exercise.', -trend.scoreDelta, trend.n)}</span>
      </div>
    </div>}

    <div className="fc-sec">
      <h4>{t('Tempo')}</h4>
      <table className="fc-table">
        <thead><tr><th>{t('Rep')}</th><th>{t('Lowering')}</th><th>{t('Hold')}</th><th>{t('Lifting')}</th></tr></thead>
        <tbody>
          {record.reps.map((r, i) => {
            const e = r.phases.ecc, c = r.phases.con, [e0, e1] = p.tempo.ecc, [c0, c1] = p.tempo.con
            return <tr key={i}>
              <td>{i + 1}</td>
              <td className={e < e0 || e > e1 ? 'out' : ''}>{r1(e)} s</td>
              <td>{r1(r.phases.hold)} s</td>
              <td className={c < c0 || c > c1 ? 'out' : ''}>{r1(c)} s</td>
            </tr>
          })}
          <tr className="muted"><td>{t('Target')}</td><td>{p.tempo.ecc.join('–')} s</td><td /><td>{p.tempo.con.join('–')} s</td></tr>
        </tbody>
      </table>
    </div>

    <div className="fc-sec">
      <h4>{rep == null ? t('All checks, worst rep') : t('Checks for rep {0}', rep + 1)}</h4>
      <ChecksList record={record} rep={rep} />
      {worstCm && <div className="muted small fc-note">{t('Add your height so distances can be measured in centimetres.')}</div>}
      {hasLimits(record.pattern) && <Button size="sm" icon="slider" data-fc-limits-open onClick={() => limitsSheet(record.pattern)}>{t('Change the limits')}</Button>}
    </div>
  </div>
}
