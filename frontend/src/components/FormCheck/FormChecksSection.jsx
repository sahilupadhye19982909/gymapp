// Saved form checks: a list under an exercise (every set ever checked, newest first) and a section
// of one saved workout, each opening the numbers of that set with its trend. Nothing to replay:
// only the numbers were kept.
import { useMemo } from 'react'
import { useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { t } from '../../lib/i18n.js'
import { isOn } from '../../lib/modules.js'
import { fmtDate } from '../../lib/format.ts'
import { exOr } from '../../lib/exercises.ts'
import { exerciseNameText } from '../../lib/format.ts'
import { formChecksFor, workoutFormChecks, removeSavedFormCheck } from '../../lib/form/flow.js'
import { trendOf } from '../../lib/form/trend.ts'
import { Button } from '../ui.jsx'
import FormCheckResults from './FormCheckResults.jsx'
import CoachReportCard from './CoachReportCard.jsx'
import { FormCheckBadge } from './FormCheckBadge.jsx'
import './form-check.css'

const MAX_SHOWN = 12

/** One saved check: the numbers, the trend against the ones before it, and Remove. */
function openSaved({ w, entry, set, fc, exId, title }) {
  useUI.getState().openSheet(close => <SavedCheck w={w} entry={entry} set={set} fc={fc} exId={exId} title={title} close={close} />)
}

function SavedCheck({ w, entry, set, fc, exId, title, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const earlier = formChecksFor(S, exId).map(x => x.fc).filter(x => x.at < fc.at)
  const trend = trendOf(fc, earlier)
  return <div className="fc-sheet">
    <h3>{title}</h3>
    <FormCheckResults record={fc} trend={trend}><CoachReportCard at={fc.at} /></FormCheckResults>
    <Button variant="danger" icon="trash" onClick={() => { update(s => { removeSavedFormCheck(s, w, { entry, set }) }); close() }}>{t('Remove form check')}</Button>
  </div>
}

export function FormChecksSection({ exId }) {
  const on = useStore(s => isOn(s.S, 'formcheck'))
  return on ? <FormChecksList exId={exId} /> : null
}

function FormChecksList({ exId }) {
  const S = useStore(s => s.S)
  const items = useMemo(() => formChecksFor(S, exId).slice(-MAX_SHOWN).reverse(), [S.workouts, exId])
  if (!items.length) return null
  const name = exerciseNameText(exOr(exId))
  return <div className="fc-section">
    <h4 className="sec">{t('Your form checks')}</h4>
    <div className="fc-list">
      {items.map(it => <div key={it.w.id + ':' + it.entry + ':' + it.set} className="fc-listrow">
        <span className="muted small">{fmtDate(it.d)}</span>
        <FormCheckBadge fc={it.fc} onOpen={() => openSaved({ ...it, exId, title: name + ' · ' + fmtDate(it.d, true) })} />
      </div>)}
    </div>
  </div>
}

/** The form checks of one saved workout, under its sets. */
export function WorkoutFormChecks({ w }) {
  const on = useStore(s => isOn(s.S, 'formcheck'))
  const items = useMemo(() => workoutFormChecks(w), [w])
  if (!on || !items.length) return null
  return <div className="fc-section">
    <h4 className="sec">{t('Form checks')}</h4>
    <div className="fc-list">
      {items.map(it => {
        const name = exerciseNameText(exOr(it.exId))
        return <div key={it.entry + ':' + it.set} className="fc-listrow">
          <span className="small">{name}</span>
          <FormCheckBadge fc={it.fc} onOpen={() => openSaved({ w, entry: it.entry, set: it.set, fc: it.fc, exId: it.exId, title: name })} />
        </div>
      })}
    </div>
  </div>
}
