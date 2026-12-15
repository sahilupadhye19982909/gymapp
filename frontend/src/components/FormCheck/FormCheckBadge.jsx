// The small score chip under a set row (and in History) that has a form check.
import { t } from '../../lib/i18n.js'
import Icon from '../Icon.jsx'
import { tone } from './RepStrip.jsx'
import './form-check.css'

export function FormCheckBadge({ fc, onOpen }) {
  return <button type="button" className="fc-badge" onClick={onOpen} aria-label={t('Form score {0}', fc.score)}>
    <Icon name="figureStrength" />
    <span>{t('Form')}</span>
    <b className={tone(fc.score)}>{fc.score}</b>
  </button>
}
