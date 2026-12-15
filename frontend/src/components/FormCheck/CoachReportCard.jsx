// The Coach's report on a saved form check: the button that asks for it (saying plainly what is
// sent), the wait, the answer, or why there is none. The app's own numbers are always shown above
// (FormCheckResults): this adds words around them and an advisory load call. It never changes the
// plan; the progression rules still set the weight.
import { useEffect, useState } from 'react'
import { useStore } from '../../store/useStore.js'
import { t } from '../../lib/i18n.js'
import { useCoachGate } from '../../lib/use-coach-gate.js'
import { shareOf } from '../../../../api/coach/core/categories.js'
import { DEMO } from '../../lib/demo.js'
import { requestFormCheck, coachStatus, resolvePending, jobErrorText, isDeclined } from '../../lib/coach-api.js'
import { askForReport, briefFor, reportInFlight } from '../../lib/form/coach-report.js'
import { locateCheck, setReportByAt } from '../../lib/form/flow.js'
import { patternOf } from '../../lib/form/patterns/index.ts'
import { exOr } from '../../lib/exercises.ts'
import { exerciseNameText } from '../../lib/format.ts'
import { Button } from '../ui.jsx'
import Icon from '../Icon.jsx'
import './form-check.css'

const LOAD_TEXT = () => ({ keep: t('Stay at this weight'), add: t('Add load next time'), drop: t('Lower the load next time') })
const LOAD_ICON = { keep: 'minus', add: 'arrowUp', drop: 'arrowDown' }

const checkName = (pattern, id) => {
  const c = patternOf(pattern).checks.find(x => x.id === id)
  return c ? t(c.name) : id
}

/** `at` is the record's `at` (how the check is found again wherever the set has moved to). */
export default function CoachReportCard({ at }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const gate = useCoachGate()
  const hit = locateCheck(S, at)
  const fc = hit?.row?.fc
  const [busy, setBusy] = useState(() => !!reportInFlight(at))
  const [error, setError] = useState('')
  const off = !shareOf(S).formchecks

  useEffect(() => {
    const p = reportInFlight(at)
    if (!p) return undefined
    let gone = false
    setBusy(true)
    p.then(r => { if (!gone) { setBusy(false); if (!r.ok) setError(jobErrorText(r.errorClass, r.detail)) } }).catch(() => { if (!gone) setBusy(false) })
    return () => { gone = true }
  }, [at])

  if (!fc || DEMO || !gate.ok) return null
  const r = fc.report

  const ask = async () => {
    setError(''); setBusy(true)
    try {
      const brief = briefFor(useStore.getState().S, at, exerciseNameText(exOr(hit.exId)))
      if (!brief) { setBusy(false); return }
      const out = await askForReport({ brief, at }, {
        request: requestFormCheck, status: coachStatus, resolve: resolvePending,
        apply: (when, report) => { let ok = false; update(s => { ok = setReportByAt(s, when, report) }); return ok }
      })
      if (!out.ok) setError(jobErrorText(out.errorClass, out.detail))
    } catch (e) {
      if (!isDeclined(e)) setError(e?.data?.code ? jobErrorText(e.data.code) : (e?.message || t('Something went wrong on the server.')))
    } finally { setBusy(false) }
  }

  if (r) return <div className="fc-sec fc-report">
    <h4>{t('From the Coach')}</h4>
    <div>{r.summary}</div>
    {r.faults.length > 0 && <ul className="fc-checks">
      {r.faults.map(f => <li key={f.check} className="fc-check">
        <span className="dot l1" aria-hidden="true">!</span>
        <span className="nm">{checkName(fc.pattern, f.check)}</span>
        <span className="val muted small">{f.reps.length ? t('Rep {0}', f.reps.join(', ')) : ''}</span>
        <span className="cue">{f.why}</span>
      </li>)}
    </ul>}
    {r.fatigue && <div>{r.fatigue}</div>}
    {r.trend && <div>{r.trend}</div>}
    <div className="fc-cue"><Icon name="sparkles" /><div><b>{t('Next set')}</b><div>{r.cue}</div></div></div>
    {r.drill && <div><b>{t('Drill')}</b> {r.drill}</div>}
    <div className="fc-load">
      <Icon name={LOAD_ICON[r.load]} /><b>{LOAD_TEXT()[r.load]}</b>
      {r.loadWhy && <span className="muted small"> {r.loadWhy}</span>}
    </div>
    <div className="muted small fc-note">{t('Advice only. Your progression rules still choose the weight.')}</div>
    <Button size="sm" variant="ghost" icon="reset" disabled={busy || off} onClick={ask}>{busy ? t('Asking the Coach…') : t('Ask again')}</Button>
    {error && <div className="small" role="alert" style={{ color: 'var(--red)' }}>{error}</div>}
  </div>

  return <div className="fc-sec fc-report">
    <h4>{t('Coach report')}</h4>
    {off
      ? <div className="muted small">{t('Form checks are switched off under What the Coach sees.')}</div>
      : <>
        <Button icon="sparkles" disabled={busy} onClick={ask}>{busy ? t('Asking the Coach…') : t('Ask the Coach for a report')}</Button>
        <div className="muted small fc-note">{t('Sends this set’s scores and measurements to your Coach’s AI provider. Never the video.')}</div>
      </>}
    {error && <div className="small" role="alert" style={{ color: 'var(--red)' }}>{error}</div>}
  </div>
}
