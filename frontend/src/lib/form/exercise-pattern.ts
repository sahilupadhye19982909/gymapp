// Which movement pattern an exercise follows (docs/FORM_CHECK.md, section 3). openGym has more than
// 5,600 exercises, so checks are written per pattern, and each exercise is mapped to one:
//
//   1. a small table of overrides by exercise id, for lifts the rules get wrong;
//   2. ordered rules over the exercise's name, with exclusions (stretches, jumps, holds...);
//   3. nothing: the exercise gets the universal checks only (pattern 'generic').
//
// Names are the English catalogue names, lower case, so a variant that only points at another
// exercise (`variantOf`) is resolved by the caller first. A custom exercise is mapped by the same
// name rules and has its own `category`.
import type { PatternId } from './types.ts'

export interface ExerciseLike {
  id?: string
  name?: string
  category?: string | null
  equipment?: string | null
  target?: string | null
}

export interface PatternMatch {
  pattern: PatternId
  /** True when a pattern's checks apply but the exercise is done on a machine, a sled or a band,
   *  where the path is guided and some checks mean less. */
  guided: boolean
  /** Why: 'override', 'rule' or 'none'. */
  by: 'override' | 'rule' | 'none'
}

/** Exercises the rules get wrong, by catalogue id. 'generic' switches the checks off. */
export const OVERRIDES: Record<string, PatternId> = {
  '0549': 'generic' // kettlebell swing: a hip hinge, but the load swings and the hips drive it
}

/** Never mapped: not a lifting movement a rep detector can follow. */
const NOT_REPS = /\b(stretch|stretching|jump|jumping|plyo|hop|bound|hold|isometric|iso hold|walk|walking|crawl|carry|sprint|run|jog|march|rotation|twist|roll|circle|swing)\b/
const NOT_CATEGORY = new Set(['stretching', 'yoga', 'mobility', 'cardio', 'plyometrics', 'pilates', 'rehab', 'combat'])

type Rule = { pattern: PatternId; match: RegExp; not?: RegExp }
const RULES: Rule[] = [
  { pattern: 'hinge', match: /deadlift|good morning|hip thrust|glute bridge|romanian|rack pull|hyperextension|back extension|pull[- ]through/ },
  { pattern: 'lunge', match: /lunge|split squat|step[- ]?up|pistol|bulgarian|single[- ]leg squat|one[- ]leg squat|cossack/, not: /curl|calf|press up|push[- ]?up/ },
  { pattern: 'squat', match: /squat|leg press|hack/, not: /curl|calf|step out|row|press up|pull[- ]?up|push[- ]?up/ },
  { pattern: 'vpull', match: /pull[- ]?up|chin[- ]?up|pulldown|pull[- ]down/, not: /straight[- ]arm|scapular|archer|negative|towel|lean/ },
  { pattern: 'hpull', match: /\brow\b/, not: /upright|rear delt|face pull/ },
  { pattern: 'vpush', match: /overhead press|shoulder press|military press|push press|arnold press|seated press|behind[- ]the[- ]neck press/, not: /handstand|step[- ]?up|lunge/ },
  { pattern: 'hpush.pushup', match: /push[- ]?up/, not: /plank|clap|pike|handstand/ },
  { pattern: 'hpush', match: /bench press|chest press|\bdips?\b|floor press|dumbbell press|incline press|decline press/, not: /shoulder|overhead/ },
  { pattern: 'arm.raise', match: /lateral raise|front raise|side raise/, not: /leg|knee|hip|rear/ },
  { pattern: 'arm.ext', match: /triceps extension|skull ?crusher|kickback|pushdown|push[- ]down|french press/, not: /leg|glute|donkey|hip|butt|knee|calf/ },
  { pattern: 'arm', match: /\bcurl\b|curls/, not: /wrist|leg curl|hamstring|nordic|reverse wrist|finger|neck|spider crawl/ }
]

const GUIDED = /machine|lever|smith|sled|band|cable|suspen|assisted|leg press|hack|bodyweight? machine/

export function patternFor(ex: ExerciseLike | null | undefined): PatternMatch {
  if (!ex) return { pattern: 'generic', guided: false, by: 'none' }
  if (ex.id && OVERRIDES[ex.id]) {
    const p = OVERRIDES[ex.id] as PatternId
    return { pattern: p, guided: false, by: p === 'generic' ? 'none' : 'override' }
  }
  const name = String(ex.name || '').toLowerCase().replace(/\s+/g, ' ').trim()
  if (!name) return { pattern: 'generic', guided: false, by: 'none' }
  if (ex.category && NOT_CATEGORY.has(String(ex.category).toLowerCase())) return { pattern: 'generic', guided: false, by: 'none' }
  if (NOT_REPS.test(name)) return { pattern: 'generic', guided: false, by: 'none' }
  for (const r of RULES) {
    if (r.match.test(name) && !(r.not && r.not.test(name))) {
      const guided = GUIDED.test(name) || GUIDED.test(String(ex.equipment || '').toLowerCase())
      return { pattern: r.pattern, guided, by: 'rule' }
    }
  }
  return { pattern: 'generic', guided: false, by: 'none' }
}

/** Whether Form Check has pattern checks for this exercise (otherwise only the universal ones). */
export const hasPatternChecks = (ex: ExerciseLike | null | undefined) => patternFor(ex).pattern !== 'generic'
