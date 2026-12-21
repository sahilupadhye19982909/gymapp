// The coaches a person can pick, one per kind of training (docs/AI_COACH.md, "Training styles").
// The ids and what each coach is told live in api/coach/core (styles.js, prompts/styles/*.md),
// shared with the server and the phones; this is what the app shows for them. Every text is a
// literal t() call so check-source-strings sees each key (as GOALS in views/CoachIntake.jsx).
import { t } from './i18n.js'
import { STYLE_IDS, stylesOf } from '../../../api/coach/core/styles.js'

export { STYLE_IDS, stylesOf }

// [id, () => [name, what it coaches], icon]
export const STYLES = [
  ['strength', () => [t('Strength coach'), t('Heavy compound lifts, low reps, long rests.')], 'barbell'],
  ['bodybuilding', () => [t('Bodybuilding coach'), t('Muscle size and balance, volume per muscle.')], 'arm'],
  ['powerlifting', () => [t('Powerlifting coach'), t('Squat, bench press and deadlift, on percentages.')], 'plate'],
  ['weightlifting', () => [t('Olympic weightlifting coach'), t('The snatch and the clean and jerk.')], 'bolt'],
  ['calisthenics', () => [t('Calisthenics coach'), t('Bodyweight strength and skills, step by step.')], 'pullup'],
  ['cardio', () => [t('Cardio coach'), t('Running, cycling, rowing: endurance and fitness.')], 'figureRun'],
  ['hiit', () => [t('HIIT and conditioning coach'), t('Circuits and intervals with short rests.')], 'flame'],
  ['mobility', () => [t('Mobility coach'), t('Stretching, yoga and joint mobility.')], 'stretch'],
  ['hybrid', () => [t('General fitness coach'), t('Strength and cardio, balanced, for everyday health.')], 'heart']
]

const BY_ID = new Map(STYLES.map(s => [s[0], s]))

/** The coach's name for a style id, or null for none. */
export const coachName = id => (BY_ID.has(id) ? BY_ID.get(id)[1]()[0] : null)
/** The icon the app draws for a style, or the Coach's own when there is none. */
export const coachIcon = id => (BY_ID.has(id) ? BY_ID.get(id)[2] : 'sparkles')

/** "Strength coach", or "Strength coach, plus Cardio coach"; null when no coach is picked. */
export function coachLabel(profile) {
  const { style, style2 } = stylesOf(profile)
  if (!style) return null
  return style2 ? t('{0}, plus {1}', coachName(style), coachName(style2)) : coachName(style)
}
