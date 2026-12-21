/* The Coach's training styles: one coach per kind of training (docs/AI_COACH.md, "Training
 * styles"). A person picks a main style and may add a second (`coachProfile.style`, `style2`);
 * the main style's brief (prompts/styles/<id>.md) joins the rules of every job, the second's
 * follows it, and both steer which exercises the library slice offers.
 *
 * Shared with the phones (lib/coach-local.js runs the same core) and with the live coach
 * (frontend lib/form/style.ts reads the ids from here), so the list exists once. */

export const STYLE_IDS = Object.freeze([
  'strength', 'bodybuilding', 'powerlifting', 'weightlifting', 'calisthenics',
  'cardio', 'hiit', 'mobility', 'hybrid'
]);

const KNOWN = new Set(STYLE_IDS);

/** A style id, or null for anything else (an old profile, a typo, a style this build dropped). */
export const styleOf = v => (typeof v === 'string' && KNOWN.has(v) ? v : null);

/** The main style and a second one that differs from it; the second never stands alone. */
export function stylesOf(profile) {
  const style = styleOf(profile?.style);
  const style2 = style ? styleOf(profile?.style2) : null;
  return { style, style2: style2 === style ? null : style2 };
}

/* Words that steer the library slice (library.js focusOf) toward a style's exercises: the
 * catalogue's own types (calisthenics, mobility, stretching, yoga, olympic, plyometrics) and the
 * cardio body part. A style whose exercises are the ordinary lifts needs none. */
export const STYLE_FOCUS = Object.freeze({
  weightlifting: 'olympic',
  calisthenics: 'calisthenics',
  cardio: 'cardio',
  hiit: 'plyometrics cardio',
  mobility: 'mobility stretching yoga'
});
