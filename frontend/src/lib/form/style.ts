// The live coach per training style (docs/FORM_CHECK.md, "Live coach: per style"). The checks of
// the movement pattern score every rep the same whoever is lifting; what a coach of a style also
// watches is on top of them, from numbers the analysis already has: how long the lowering took,
// how long the work end was held, how far the rep travelled against the set's best one, and how
// long the rep took against the set's usual rep. A style cue is told only for a rep with no fault
// of its own, so a form fault (and a safety cue) is never pushed aside by it, and it changes no
// score: the saved record is the same whichever coach watched.
import type { FormCheckRecord } from './types.ts'
import type { Detail } from './engine.ts'
import type { LiveRep } from './live-coach.ts'
import { STYLE_IDS } from '../../../../api/coach/core/styles.js'

// The local `t` marks each English string for scripts/check-source-strings.mjs; the screens
// translate with the real t() (as universal-text.ts does).
const t = <S extends string>(s: S): S => s

export type StyleId = typeof STYLE_IDS[number]
export const isStyle = (v: unknown): v is StyleId => typeof v === 'string' && (STYLE_IDS as readonly string[]).includes(v)

export interface StyleLens {
  /** Shortest lowering (seconds) this coach lets pass, and what it says below it. */
  ecc?: { min: number; cue: string }
  /** Shortest hold at the work end (seconds). */
  hold?: number
  /** Share of the set's best rep's travel a rep has to reach. */
  range?: number
  /** Longest a rep may take against the set's median rep (after the first two reps). */
  pace?: number
}

const SLOW_DOWN = t('Slow down on the way down: take about two seconds.')
const CONTROL = t('Control the way down. Take your time.')

export const STYLE_LENS: Record<StyleId, StyleLens> = {
  strength: { range: 0.85 },
  bodybuilding: { ecc: { min: 2, cue: SLOW_DOWN }, range: 0.85 },
  powerlifting: { range: 0.9 },
  // The classic lifts are not among the live coach's patterns; its squats and pulls are scored as
  // they are, with no style cue on top.
  weightlifting: {},
  calisthenics: { ecc: { min: 1.5, cue: CONTROL }, range: 0.9 },
  cardio: { pace: 1.5 },
  hiit: { pace: 1.5, range: 0.8 },
  mobility: { ecc: { min: 2, cue: CONTROL }, hold: 1, range: 0.9 },
  hybrid: { range: 0.8 }
}

export const STYLE_TEXT = {
  range: { name: t('Full range'), cue: t('Go all the way, like your best rep.') },
  hold: { name: t('Pause at the end'), cue: t('Pause for a moment at the end of the range.') },
  pace: { name: t('Steady pace'), cue: t('Keep the pace steady.') },
  ecc: { name: t('Lowering speed') }
} as const

type Fault = NonNullable<LiveRep['fault']>
const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s[Math.floor((s.length - 1) / 2)] as number) : 0 }

/** What the coach of `style` says about rep `i`, or null: range first (a short rep is the bigger
 *  miss), then the lowering, the pause, the pace. */
export function styleFault(style: StyleId | null | undefined, rec: FormCheckRecord, detail: Pick<Detail, 'reps'> | null | undefined, i: number): Fault | null {
  const lens = style ? STYLE_LENS[style] : null
  const rep = rec.reps[i]
  if (!lens || !rep) return null
  const travels = (detail?.reps || []).map(r => r.rep.travel)
  const travel = travels[i]
  const best = Math.max(0, ...travels.slice(0, i + 1))
  if (lens.range && travel != null && best > 0 && i > 0 && travel < best * lens.range) {
    return { id: 'style-range', name: STYLE_TEXT.range.name, cue: STYLE_TEXT.range.cue, level: 1 }
  }
  if (lens.ecc && rep.phases.ecc > 0 && rep.phases.ecc < lens.ecc.min) {
    return { id: 'style-ecc', name: STYLE_TEXT.ecc.name, cue: lens.ecc.cue, level: 1 }
  }
  if (lens.hold && rep.phases.hold < lens.hold) {
    return { id: 'style-hold', name: STYLE_TEXT.hold.name, cue: STYLE_TEXT.hold.cue, level: 1 }
  }
  if (lens.pace && i >= 2) {
    const took = (r: FormCheckRecord['reps'][number]) => r.phases.ecc + r.phases.hold + r.phases.con
    const usual = median(rec.reps.slice(0, i).map(took))
    if (usual > 0 && took(rep) > usual * lens.pace) return { id: 'style-pace', name: STYLE_TEXT.pace.name, cue: STYLE_TEXT.pace.cue, level: 1 }
  }
  return null
}

/** The style cue the set as a whole earned: the one told for at least half of its reps. */
export function setStyleFault(style: StyleId | null | undefined, rec: FormCheckRecord, detail: Pick<Detail, 'reps'> | null | undefined): Fault | null {
  const seen = new Map<string, { n: number; f: Fault }>()
  rec.reps.forEach((_, i) => {
    const f = styleFault(style, rec, detail, i)
    if (!f) return
    const e = seen.get(f.id)
    if (e) e.n++; else seen.set(f.id, { n: 1, f })
  })
  let best: { n: number; f: Fault } | null = null
  for (const e of seen.values()) if (!best || e.n > best.n) best = e
  return best && best.n * 2 >= rec.reps.length ? best.f : null
}
