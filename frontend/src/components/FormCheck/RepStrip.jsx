import { t } from '../../lib/i18n.js'

export const tone = score => (score >= 80 ? 'fc-good' : score >= 60 ? 'fc-mid' : 'fc-bad')
/** The same three bands in words, so a score never rests on its colour alone. */
export const toneWord = score => (score >= 80 ? t('Good form') : score >= 60 ? t('Some to fix') : t('Needs work'))

/** One chip per rep with its score; a tap picks the rep (and, with the clip, plays it). */
export default function RepStrip({ scores, active, onPick }) {
  return <div className="fc-reps" role="group" aria-label={t('Reps')}>
    {scores.map((s, i) => <button key={i} type="button" className={'fc-chip ' + tone(s)} aria-pressed={active === i}
      aria-label={t('Rep {0}: {1} out of 100', i + 1, s)} onClick={() => onPick(active === i ? null : i)}>
      <small>{i + 1}</small><b>{s}</b>
    </button>)}
  </div>
}
