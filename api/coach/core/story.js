/* Story mode chapters (the `story` job): the Coach retells one chapter of the lifter's own story
 * (frontend/src/lib/story/, docs/dev/STORY.md) as a short scene. Two halves, kept together so
 * they cannot drift:
 *
 *   cleanStoryBrief   the payload side. The app sends the chapter's facts and the plain version
 *                     it already shows (frontend/src/lib/story/brief.ts); this bounds every field
 *                     again, because it is the client's. Numbers, dates and exercise names only:
 *                     no plan, no notes, no body data.
 *   validateStory     the answer side. A title and a few short paragraphs, no plan changes, and
 *                     no weight that is not one of the chapter's own estimates: a story may tell
 *                     what was lifted, never invent it or say what to lift next.
 *
 * Plain JS with no imports from the frontend, like the rest of core/: the phone runs this file
 * too (lib/coach-local.js). */

export const RANKS = ['E', 'D', 'C', 'B', 'A', 'S'];
export const STORY_MAX = {
  title: 80, line: 400, lines: 6, minLines: 2,
  name: 80, records: 5, bosses: 3, baseLines: 8, baseLine: 400, arc: 60
};

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v, n) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null);
const int = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : null);
const dec = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.max(lo, Math.min(hi, v)) * 10) / 10 : null);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = v => (typeof v === 'string' && DAY.test(v) ? v : null);

function cleanText(raw, maxLines, maxLine) {
  if (!isObj(raw)) return null;
  const title = str(raw.title, STORY_MAX.title);
  const lines = (Array.isArray(raw.lines) ? raw.lines : []).map(l => str(l, maxLine)).filter(Boolean).slice(0, maxLines);
  return title && lines.length ? { title, lines } : null;
}

/** The brief as the payload carries it, or null when there is no chapter to tell. */
export function cleanStoryBrief(raw) {
  if (!isObj(raw) || !isObj(raw.chapter)) return null;
  const c = raw.chapter;
  const n = int(c.n, 1, 999);
  if (n == null || !RANKS.includes(c.rank)) return null;
  const base = cleanText(raw.base, STORY_MAX.baseLines, STORY_MAX.baseLine);
  if (!base) return null;
  const records = (Array.isArray(raw.records) ? raw.records : []).slice(0, STORY_MAX.records).flatMap(r => {
    if (!isObj(r)) return [];
    const exercise = str(r.exercise, STORY_MAX.name), est = dec(r.est, 0, 2000), prev = dec(r.prev, 0, 2000);
    return exercise && est ? [{ exercise, est, ...(prev ? { prev } : {}), ...(day(r.day) ? { day: r.day } : {}) }] : [];
  });
  const bosses = (Array.isArray(raw.bosses) ? raw.bosses : []).slice(0, STORY_MAX.bosses).flatMap(b => {
    if (!isObj(b)) return [];
    const exercise = str(b.exercise, STORY_MAX.name), shadow = dec(b.shadow, 0, 2000);
    const best = dec(b.best, 0, 2000);
    return exercise && shadow ? [{ exercise, shadow, ...(best ? { best } : {}), defeated: b.defeated === true }] : [];
  });
  return {
    chapter: {
      n, rank: c.rank, inArc: int(c.inArc, 1, 999) ?? 1,
      arc: str(c.arc, STORY_MAX.arc) || '',
      current: c.current === true
    },
    from: day(raw.from), to: day(raw.to),
    sessions: int(raw.sessions, 0, 100000) ?? 0,
    sets: int(raw.sets, 0, 1000000) ?? 0,
    unit: raw.unit === 'lb' ? 'lb' : 'kg',
    records,
    bosses,
    base,
    ...(cleanText(raw.previous, STORY_MAX.baseLines, STORY_MAX.baseLine) ? { previous: cleanText(raw.previous, STORY_MAX.baseLines, STORY_MAX.baseLine) } : {})
  };
}

// A weight in the text: a number with a unit after it, in the spellings the models use.
const WEIGHT = /(\d+(?:[.,]\d+)?)\s?(?:kg|kgs|kilos?|kilograms?|lb|lbs|pounds?)\b/gi;

/** The weights a scene may name: the chapter's own estimates, as they are or rounded. */
function allowedWeights(brief) {
  const out = new Set();
  const add = v => { if (v > 0) for (const x of [v, Math.round(v), Math.round(v * 2) / 2, Math.round(v * 10) / 10]) out.add(x); };
  for (const r of brief.records) { add(r.est); add(r.prev || 0); }
  for (const b of brief.bosses) { add(b.shadow); add(b.best || 0); }
  return out;
}

// User-facing text in the app has no em dashes; a model writes them by habit.
const plain = s => s.replace(/\s*—\s*/g, ', ').replace(/,\s*,/g, ',');

const fail = errors => ({ ok: false, errors });

/**
 * @param data the model's answer, `brief` the cleaned brief the job was built from.
 * @returns { ok, proposal: { scene, summary } } | { ok:false, errors }
 */
export function validateStory(data, brief) {
  if (!isObj(data)) return fail(['the answer was not an object']);
  if (!brief) return fail(['there is no chapter to tell']);
  const errors = [];
  if (data.nochange) errors.push('a chapter was requested — "nochange" is not an answer here; write the scene');
  if (Array.isArray(data.changes) && data.changes.length) errors.push('a chapter carries no plan changes — drop "changes"');
  const title = str(data.title, STORY_MAX.title);
  if (!title) errors.push(`title is required — the chapter's title, at most ${STORY_MAX.title} characters`);
  if (data.lines != null && !Array.isArray(data.lines)) errors.push('lines must be an array of short paragraphs');
  const lines = (Array.isArray(data.lines) ? data.lines : []).map(l => str(l, STORY_MAX.line)).filter(Boolean);
  if (lines.length < STORY_MAX.minLines || lines.length > STORY_MAX.lines) {
    errors.push(`lines must hold ${STORY_MAX.minLines} to ${STORY_MAX.lines} short paragraphs, each at most ${STORY_MAX.line} characters`);
  }
  const ok = allowedWeights(brief);
  for (const [k, v] of [['title', title], ...lines.map((l, i) => [`lines[${i}]`, l])]) {
    if (!v) continue;
    for (const m of v.matchAll(WEIGHT)) {
      const n = Number(m[1].replace(',', '.'));
      if (!ok.has(n)) errors.push(`${k} names ${m[0]}, which is not one of the chapter's estimates — tell only the numbers in the payload, never a weight to lift`);
    }
  }
  if (errors.length) return fail(errors);
  const scene = { title: plain(title), lines: lines.slice(0, STORY_MAX.lines).map(plain) };
  return { ok: true, proposal: { scene, summary: scene.title } };
}
