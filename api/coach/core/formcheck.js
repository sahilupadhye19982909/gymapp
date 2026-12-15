/* Form check reports (the `formcheck` job): the Coach reads the numbers of one filmed set and
 * writes around them. Two halves, kept together so they cannot drift:
 *
 *   cleanBrief   the payload side. The app sends the numbers it measured (frontend/src/lib/form/
 *                coach-brief.js); this bounds every field again, because it is the client's.
 *                Never a video, never landmarks: there is nothing like that to send.
 *   validateFormCheck   the answer side. The model may name only checks the brief lists, may not
 *                name a weight (the progression engine alone sets loads, common.md rule 4), and
 *                its load call is held to what the numbers allow: an advisory chip, never a change.
 *
 * Plain JS with no imports from the frontend, like the rest of core/: the phone runs this file
 * too (lib/coach-local.js). */

export const LOAD_CALLS = ['keep', 'add', 'drop'];
export const FORMCHECK_MAX = { faults: 6, reps: 40, summary: 700, why: 400, line: 400, cue: 240, drill: 400 };
// The best the set can score and still be told to add load, and the worst before it is told to drop.
export const ADD_MIN_SCORE = 80;
export const DROP_BELOW_SCORE = 60;
// Form that fell this far from the first reps to the last is not a set to add weight to.
export const ADD_MAX_DROP = 10;

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const int = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
const dec = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v)) * 10) / 10 : null);
const CHECK_ID = /^[a-z][a-z0-9.-]{0,31}$/;

/** The brief as the payload carries it, or null when there is nothing usable to read. */
export function cleanBrief(raw) {
  if (!isObj(raw)) return null;
  const score = int(raw.score, 0, 100);
  const ex = isObj(raw.exercise) ? raw.exercise : {};
  const reps = (Array.isArray(raw.reps) ? raw.reps : []).slice(0, FORMCHECK_MAX.reps).map(r => int(r, 0, 100)).filter(r => r != null);
  if (score == null || !reps.length) return null;
  const set = isObj(raw.set) ? raw.set : {};
  const faults = (Array.isArray(raw.faults) ? raw.faults : []).slice(0, FORMCHECK_MAX.faults).flatMap(f => {
    if (!isObj(f) || typeof f.check !== 'string' || !CHECK_ID.test(f.check)) return [];
    const w = isObj(f.worst) ? f.worst : {};
    return [{
      check: f.check, name: str(f.name, 60) || f.check,
      reps: (Array.isArray(f.reps) ? f.reps : []).map(n => int(n, 1, FORMCHECK_MAX.reps)).filter(n => n != null).slice(0, FORMCHECK_MAX.reps),
      level: f.level === 2 ? 2 : 1,
      worst: { m: dec(w.m, -1e4, 1e4) ?? 0, target: dec(w.target, -1e4, 1e4) ?? 0, unit: str(w.unit, 4) || '' },
      cost: dec(f.cost, 0, 100) ?? 0,
      ...(f.safety === true ? { safety: true } : {})
    }];
  });
  const fat = isObj(raw.fatigue) ? raw.fatigue : null;
  const tr = isObj(raw.trend) ? raw.trend : null;
  const tempo = isObj(raw.tempo) ? raw.tempo : {};
  const pair = v => (Array.isArray(v) && v.length === 2 ? [dec(v[0], 0, 60) ?? 0, dec(v[1], 0, 60) ?? 0] : null);
  return {
    exercise: { id: str(ex.id, 64), name: str(ex.name, 80), pattern: str(ex.pattern, 24), patternName: str(ex.patternName, 40) },
    set: {
      unit: set.unit === 'lb' ? 'lb' : 'kg',
      ...['w', 'r', 'rir', 'rpe'].reduce((o, k) => { const v = dec(set[k], 0, 2000); return v == null ? o : { ...o, [k]: v }; }, {})
    },
    score,
    view: str(raw.view, 8), viewOk: raw.viewOk !== false, calib: str(raw.calib, 12),
    reps,
    faults,
    fatigue: fat ? { first: int(fat.first, 0, 100) ?? 0, last: int(fat.last, 0, 100) ?? 0, delta: int(fat.delta, -100, 100) ?? 0, reps: int(fat.reps, 0, FORMCHECK_MAX.reps) ?? 0 } : null,
    tempo: {
      target: { ecc: pair(isObj(tempo.target) ? tempo.target.ecc : null), con: pair(isObj(tempo.target) ? tempo.target.con : null) },
      reps: (Array.isArray(tempo.reps) ? tempo.reps : []).slice(0, FORMCHECK_MAX.reps).flatMap(t => isObj(t)
        ? [{ rep: int(t.rep, 1, FORMCHECK_MAX.reps) ?? 0, ecc: dec(t.ecc, 0, 600) ?? 0, hold: dec(t.hold, 0, 600) ?? 0, con: dec(t.con, 0, 600) ?? 0 }] : [])
    },
    universal: isObj(raw.universal)
      ? Object.fromEntries(Object.entries(raw.universal).filter(([k, v]) => CHECK_ID.test(k) && isObj(v)).slice(0, 8)
        .map(([k, v]) => [k, { v: dec(v.v, -1e4, 1e4) ?? 0, r: int(v.r, 0, 2) ?? 0 }]))
      : {},
    trend: tr ? {
      n: int(tr.n, 0, 50) ?? 0, scoreDelta: dec(tr.scoreDelta, -100, 100) ?? 0, lastDelta: dec(tr.lastDelta, -100, 100) ?? 0,
      direction: tr.direction === 'up' || tr.direction === 'down' ? tr.direction : 'flat',
      checks: (Array.isArray(tr.checks) ? tr.checks : []).slice(0, 6).flatMap(c => isObj(c) && typeof c.id === 'string' && CHECK_ID.test(c.id)
        ? [{ id: c.id, was: dec(c.was, 0, 2) ?? 0, now: dec(c.now, 0, 2) ?? 0, change: c.change === 'better' || c.change === 'worse' ? c.change : 'same' }] : [])
    } : null
  };
}

// A weight in the text: the Coach may talk about form, never about what to load.
const WEIGHT = /\b\d+(?:[.,]\d+)?\s?(?:kg|kgs|kilos?|kilograms?|lb|lbs|pounds?)\b/i;

/** What the numbers allow as a load call: the model's call, lowered when it asks for more than
 *  they support. Exported so the app and the tests say the same thing. */
export function allowedLoad(brief, asked) {
  const rir = brief.set.rir;
  const level2 = brief.faults.some(f => f.level === 2);
  const safety = brief.faults.some(f => f.safety);
  const droppedFar = brief.fatigue && brief.fatigue.delta <= -ADD_MAX_DROP;
  const mayAdd = brief.score >= ADD_MIN_SCORE && !level2 && !safety && !droppedFar && (rir == null || rir >= 1);
  const mustDrop = brief.score < DROP_BELOW_SCORE || safety;
  if (asked === 'add') return mayAdd ? 'add' : 'keep';
  if (asked === 'drop') return mustDrop ? 'drop' : 'keep';
  return 'keep';
}

const fail = errors => ({ ok: false, errors });

/**
 * @param data the model's answer, `brief` the cleaned brief the job was built from.
 * @returns { ok, proposal } | { ok:false, errors }
 */
export function validateFormCheck(data, brief) {
  if (!isObj(data)) return fail(['the answer was not an object']);
  if (!brief) return fail(['there is no form check to read']);
  const errors = [];
  if (data.nochange) errors.push('a form check report was requested — "nochange" is not an answer here');
  if (Array.isArray(data.changes) && data.changes.length) errors.push('a form check report carries no plan changes — drop "changes"');
  const summary = str(data.summary, FORMCHECK_MAX.summary);
  if (!summary) errors.push('summary is required — two or three sentences on how the set looked');
  const cue = str(data.cue, FORMCHECK_MAX.cue);
  if (!cue) errors.push('cue is required — one short thing to think about on the next set');
  if (!LOAD_CALLS.includes(data.load)) errors.push(`load must be one of: ${LOAD_CALLS.join(', ')}`);
  const known = new Map(brief.faults.map((f, i) => [f.check, i]));
  const faults = [];
  if (data.faults != null && !Array.isArray(data.faults)) errors.push('faults must be an array');
  (Array.isArray(data.faults) ? data.faults : []).forEach((f, k) => {
    if (!isObj(f)) { errors.push(`faults[${k}] is not an object`); return; }
    if (!known.has(f.check)) { errors.push(`faults[${k}].check "${f.check}" is not one of the faults listed in the payload: ${[...known.keys()].join(', ') || '(none)'}`); return; }
    const why = str(f.why, FORMCHECK_MAX.why);
    if (!why) { errors.push(`faults[${k}].why is required — say what the numbers show`); return; }
    const own = new Set(brief.faults[known.get(f.check)].reps);
    const reps = (Array.isArray(f.reps) ? f.reps : []).filter(n => own.has(n));
    faults.push({ check: f.check, reps: reps.length ? reps : [...own], why });
  });
  const drill = str(data.drill, FORMCHECK_MAX.drill);
  if (brief.faults.length && !drill) errors.push('drill is required when there are faults — one exercise or cue drill that fixes the first one');
  const text = { summary, cue, drill, fatigue: str(data.fatigue, FORMCHECK_MAX.line), trend: str(data.trend, FORMCHECK_MAX.line), loadWhy: str(data.loadWhy, FORMCHECK_MAX.line) };
  for (const [k, v] of Object.entries(text)) if (v && WEIGHT.test(v)) errors.push(`${k} names a weight — never say how much to lift; the progression rules set loads`);
  if (errors.length) return fail(errors);
  // Ranked as the app ranked them, not as the model happened to list them; no repeats.
  const seen = new Set();
  const ranked = faults.filter(f => !seen.has(f.check) && seen.add(f.check)).sort((a, b) => known.get(a.check) - known.get(b.check)).slice(0, 4);
  const load = allowedLoad(brief, data.load);
  const clamped = load !== data.load;
  return {
    ok: true,
    proposal: {
      report: {
        summary, faults: ranked,
        fatigue: brief.fatigue ? text.fatigue : null,
        trend: brief.trend ? text.trend : null,
        cue, drill: drill || '', load,
        // A reason that argued for the call that was lowered would now contradict the chip.
        loadWhy: clamped ? null : text.loadWhy,
        ...(clamped ? { clamped: true } : {})
      },
      summary
    }
  };
}
