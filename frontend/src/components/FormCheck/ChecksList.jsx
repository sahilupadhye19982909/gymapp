import { t } from '../../lib/i18n.js'
import { patternOfRecord, offChecks } from '../../lib/form/limits.ts'
import { UNIVERSAL_TEXT } from '../../lib/form/universal-text.ts'

const MARK = ['✓', '!', '×']
const unitText = u => (u === 'deg' ? '°' : u === 'cm' ? ' cm' : u === '%' ? ' %' : u === 's' ? ' s' : u === 'x' ? '' : '')
const fmt = (v, u) => (Math.round(v * 10) / 10) + unitText(u)

/** The checks of one rep (`rep`: a record rep) or, with none, of the whole set: pass, warn or fail,
 *  what was measured against what it is held to, and the cue for anything that was not a pass. */
export default function ChecksList({ record, rep }) {
  const p = patternOfRecord(record)
  const off = offChecks(record)
  const reps = rep == null ? record.reps : [record.reps[rep]].filter(Boolean)
  const rows = []
  const ids = [...p.checks.map(c => c.id), 'tempo-ecc', 'tempo-con']
  for (const id of ids) {
    const lv = reps.map(r => r.r[id]).filter(l => l != null)
    if (!lv.length) continue
    const c = p.checks.find(x => x.id === id)
    const level = Math.max(...lv)
    const ms = reps.map(r => r.m[id]).filter(m => m != null)
    const worst = c ? (c.op === '<=' ? Math.max(...ms) : Math.min(...ms)) : null
    const u = UNIVERSAL_TEXT[id]
    const kind = id === 'tempo-ecc' ? 'ecc' : id === 'tempo-con' ? 'con' : null
    const tempoMean = kind ? ms.reduce((s, x) => s + x, 0) / ms.length : null
    const target = c ? c.warn : null
    rows.push({
      id, level,
      name: c ? t(c.name) : t(u?.name ?? id),
      val: c ? fmt(worst, c.unit) : fmt(tempoMean, 's'),
      goal: c ? (c.op === '<=' ? '≤ ' : '≥ ') + fmt(target, c.unit) : (p.tempo[kind][0] + '–' + p.tempo[kind][1] + ' s'),
      cue: level ? (c ? t(c.cue) : t(u?.cue ?? '')) : ''
    })
  }
  const miss = p.checks.filter(c => reps.every(r => r.r[c.id] == null))
  return <>
    <ul className="fc-checks">
      {rows.map(r => <li key={r.id} className="fc-check">
        <span className={'dot l' + r.level} aria-hidden="true">{MARK[r.level]}</span>
        <span className="nm">{r.name}<span className="vh"> {[t('Good'), t('Close'), t('Needs work')][r.level]}</span></span>
        <span className="val">{r.val} <span className="muted small">/ {r.goal}</span></span>
        {r.cue && <span className="cue">{r.cue}</span>}
      </li>)}
    </ul>
    {off.length > 0 && <div className="muted small fc-note" data-fc-off>{t('Switched off in your limits: {0}.', off.map(c => t(c.name)).join(', '))}</div>}
    {miss.length > 0 && <div className="muted small fc-note">{t('Not measured: {0}. They need your height and your knees or feet in the frame.', miss.map(c => t(c.name)).join(', '))}</div>}
  </>
}
