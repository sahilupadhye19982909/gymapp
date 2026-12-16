// Your limits for one movement pattern (lib/form/limits.ts): each check can be switched off, and
// its two thresholds moved, for your body and your style. The next form check is scored with them;
// one already saved keeps the limits it was scored with.
import { useStore } from '../../store/useStore.js'
import { useUI } from '../../store/useUI.js'
import { t } from '../../lib/i18n.js'
import { patternOf } from '../../lib/form/patterns/index.ts'
import { limitsOf, setLimit, resetLimits, BOUNDS, STEP } from '../../lib/form/limits.ts'
import { Button, NumberField, Switch } from '../ui.jsx'
import './form-check.css'

const unitText = u => (u === 'deg' ? '°' : u === 'cm' ? 'cm' : u === '%' ? '%' : '×')
const r2 = v => Math.round(v * 100) / 100
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v))

/** Whether a pattern has any check to tune (the generic pattern has none). */
export const hasLimits = pattern => patternOf(pattern).checks.length > 0

export function limitsSheet(pattern) {
  useUI.getState().openSheet(close => <LimitsSheet pattern={pattern} close={close} />)
}

export function LimitsSheet({ pattern, close }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const p = patternOf(pattern)
  const tune = limitsOf(S, pattern)
  const onCount = p.checks.filter(c => !tune[c.id]?.off).length
  const changed = Object.keys(tune).length > 0

  // A threshold moved past the other one takes the other one along, so the pair stays in order.
  const move = (c, which, raw) => {
    if (!Number.isFinite(raw)) return
    const cur = { warn: tune[c.id]?.warn ?? c.warn, fail: tune[c.id]?.fail ?? c.fail }
    const v = r2(clamp(raw, BOUNDS[c.unit]))
    const next = { ...cur, [which]: v }
    const bad = c.op === '<=' ? next.warn > next.fail : next.warn < next.fail
    if (bad) next[which === 'warn' ? 'fail' : 'warn'] = v
    update(s => { setLimit(s, pattern, c.id, next) })
  }

  return <div className="fc-sheet fc-limits" data-fc-limits={pattern}>
    <h3>{t('Your limits: {0}', t(p.name))}</h3>
    <div className="muted small">{t('Move a limit for your body or your style, or switch a check off. Your next form check uses them; checks you saved keep the limits they were scored with.')}</div>
    <ul className="fc-lim-list">
      {p.checks.map(c => {
        const tn = tune[c.id] || {}
        const on = !tn.off
        const u = unitText(c.unit)
        const warn = tn.warn ?? c.warn, fail = tn.fail ?? c.fail
        const moved = tn.warn != null || tn.fail != null
        return <li key={c.id} className={'fc-lim' + (on ? '' : ' off')} data-check={c.id}>
          <div className="fc-lim-head">
            <span className="nm" id={'fc-lim-' + c.id}>{t(c.name)}</span>
            <Switch checked={on} aria-labelledby={'fc-lim-' + c.id} disabled={on && onCount <= 1}
              onChange={v => update(s => { setLimit(s, pattern, c.id, { off: !v }) })} />
          </div>
          {on && <>
            <div className="fc-lim-row">
              <label>
                <span>{c.op === '<=' ? t('Good up to') : t('Good from')}</span>
                <span className="measure-input"><NumberField value={warn} step={STEP[c.unit]} data-lim="warn" aria-label={t(c.name) + ': ' + (c.op === '<=' ? t('Good up to') : t('Good from'))}
                  onChange={v => move(c, 'warn', v)} /><i>{u}</i></span>
              </label>
              <label>
                <span>{c.op === '<=' ? t('Needs work past') : t('Needs work below')}</span>
                <span className="measure-input"><NumberField value={fail} step={STEP[c.unit]} data-lim="fail" aria-label={t(c.name) + ': ' + (c.op === '<=' ? t('Needs work past') : t('Needs work below'))}
                  onChange={v => move(c, 'fail', v)} /><i>{u}</i></span>
              </label>
            </div>
            <div className="fc-lim-foot">
              <span className="muted small">{moved ? t('Built in: {0} and {1}', r2(c.warn) + u, r2(c.fail) + u) : t('Built-in limits')}</span>
              {moved && <Button size="sm" variant="ghost" onClick={() => update(s => { setLimit(s, pattern, c.id, { warn: c.warn, fail: c.fail }) })}>{t('Use the built-in limits')}</Button>}
            </div>
          </>}
        </li>
      })}
    </ul>
    {onCount <= 1 && <div className="muted small fc-note">{t('At least one check stays on.')}</div>}
    <div className="fc-actions">
      {changed && <Button icon="undo" onClick={() => update(s => { resetLimits(s, pattern) })}>{t('Reset all to built-in')}</Button>}
      <Button variant="primary" onClick={close}>{t('Done')}</Button>
    </div>
  </div>
}
