/* The form check report (the `formcheck` job): the payload carries one set's numbers and nothing
 * else about the plan, the answer may only name faults the app listed, never a weight, and its
 * load call is held to what the numbers allow (core/formcheck.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { tempData } from './helpers.mjs';

tempData();
const payloadLib = await import('../coach/core/payload.js');
const { runPipeline } = await import('../coach/core/pipeline.js');
const { validateFormCheck } = await import('../coach/core/validate.js');
const { cleanBrief, allowedLoad } = await import('../coach/core/formcheck.js');
const { SCHEMAS } = await import('../coach/core/schemas.js');
const { strictSchema } = await import('../coach/core/adapters/openai.js');
const { OPTIONAL_CATEGORIES, shareOf } = await import('../coach/core/categories.js');

const brief = (over = {}) => ({
  exercise: { id: '0294', name: 'Dumbbell curl', pattern: 'arm', patternName: 'Arm curl' },
  set: { unit: 'kg', w: 14, r: 10, rir: 2 },
  score: 72, view: 'side', viewOk: true, calib: 'height', reps: [80, 74, 70, 64],
  faults: [
    { check: 'torso-swing', name: 'Torso swing', reps: [3, 4], level: 2, worst: { m: 21.4, target: 8, unit: 'deg' }, cost: 9.5 },
    { check: 'tempo-ecc', name: 'Lowering speed', reps: [1, 2, 3, 4], level: 1, worst: { m: 0.5, target: 1, unit: 's' }, cost: 2 }
  ],
  fatigue: { first: 80, last: 64, delta: -16, reps: 4 },
  tempo: { target: { ecc: [1, 3], con: [0.6, 2] }, reps: [{ rep: 1, ecc: 0.7, hold: 0.1, con: 1, }] },
  universal: { 'rom-consistency': { v: 4, r: 0 } },
  trend: { n: 2, scoreDelta: 5, lastDelta: 3, direction: 'up', checks: [{ id: 'torso-swing', was: 1.5, now: 1, change: 'better' }] },
  ...over
});
const S = {
  unit: 'kg', lang: 'en',
  routines: [{ id: 'arms', name: 'Arms', prog: 'double', ex: [{ id: '0294', sets: 3, reps: 10, weight: 14, repsMin: 8 }] }],
  workouts: [{ id: 'w1', d: '2026-10-20', name: 'Arms', entries: [{ id: '0294', sets: [{ w: 14, r: 10, done: true }] }] }],
  coach: { consent: { agreedAt: 1 } }
};
const good = {
  coach_contract: 1,
  summary: 'A 72 for this set, held back by torso swing on the last two reps.',
  faults: [{ check: 'torso-swing', reps: [3, 4], why: 'Your torso swung 21 degrees against a limit of 8.' }],
  fatigue: 'Form dropped 16 points from the first reps to the last.',
  trend: 'Five points better than your earlier checks.',
  cue: 'Ribs down, elbows pinned.',
  drill: 'Do the next set with your back against a wall.',
  load: 'keep', loadWhy: 'Fix the swing before adding load.'
};

test('the payload is the one set and its plan line, not the plan', () => {
  const p = payloadLib.build(S, { handle: 'h'.repeat(16), kind: 'formcheck', formcheck: brief() });
  assert.equal(p.task, 'formcheck');
  assert.equal(p.plan, null);
  assert.equal(p.formcheck.exercise.id, '0294');
  assert.equal(p.progression.prog, 'double');
  assert.equal(p.library, undefined);
  assert.equal(p.muscles, undefined);
  assert.equal(p.conversation, undefined);
  const text = JSON.stringify(p);
  assert.ok(!/landmark|"lm"|blob:/.test(text));
});

test('switched off under What the Coach sees, nothing is read', () => {
  assert.ok(OPTIONAL_CATEGORIES.some(c => c.id === 'formchecks' && c.on));
  const off = { ...S, coach: { ...S.coach, share: { formchecks: false } } };
  assert.equal(shareOf(off).formchecks, false);
  assert.equal(payloadLib.build(off, { handle: 'h'.repeat(16), kind: 'formcheck', formcheck: brief() }).formcheck, null);
});

test('cleanBrief bounds what the client sent', () => {
  assert.equal(cleanBrief(null), null);
  assert.equal(cleanBrief({ score: 80, reps: [] }), null);
  const c = cleanBrief(brief({
    score: 900, reps: Array(200).fill(70), exercise: { id: 'x'.repeat(300), name: 'n'.repeat(500) },
    faults: Array(20).fill({ check: 'ok-id', name: 'N', reps: [1, 2, 99999], level: 2, worst: { m: 1, target: 2, unit: 'deg' }, cost: 1 }).concat([{ check: 'Bad ID!' }, 'x'])
  }));
  assert.equal(c.score, 100);
  assert.equal(c.reps.length, 40);
  assert.equal(c.exercise.id.length, 64);
  assert.equal(c.exercise.name.length, 80);
  assert.equal(c.faults.length, 6);
  assert.ok(c.faults.every(f => f.check === 'ok-id' && f.reps.every(n => n <= 40)));
});

test('a clean report passes; faults come back in the app’s order, only the ones it listed', () => {
  const b = cleanBrief(brief());
  const r = validateFormCheck({ ...good, faults: [
    { check: 'tempo-ecc', reps: [2, 99], why: 'Lowering took 0.5 s against 1 s.' },
    { check: 'torso-swing', reps: [3], why: 'Swing.' },
    { check: 'torso-swing', reps: [4], why: 'Again.' }
  ] }, b);
  assert.equal(r.ok, true);
  assert.deepEqual(r.proposal.report.faults.map(f => f.check), ['torso-swing', 'tempo-ecc']);
  assert.deepEqual(r.proposal.report.faults[1].reps, [2]);
  assert.equal(r.proposal.report.load, 'keep');
});

test('a fault the app did not list, a weight, or a missing field sends it back', () => {
  const b = cleanBrief(brief());
  const bad = validateFormCheck({ ...good, faults: [{ check: 'knee-travel', reps: [1], why: 'x' }] }, b);
  assert.equal(bad.ok, false);
  assert.match(bad.errors[0], /knee-travel/);
  const wt = validateFormCheck({ ...good, loadWhy: 'Go down to 12 kg next time.' }, b);
  assert.equal(wt.ok, false);
  assert.match(wt.errors.join(' '), /names a weight/);
  const lb = validateFormCheck({ ...good, summary: 'Try 25 lbs.' }, b);
  assert.equal(lb.ok, false);
  assert.equal(validateFormCheck({ coach_contract: 1 }, b).ok, false);
  assert.equal(validateFormCheck({ ...good, nochange: true }, b).ok, false);
  assert.equal(validateFormCheck({ ...good, changes: [{ type: 'weight' }] }, b).ok, false);
  assert.equal(validateFormCheck({ ...good, load: 'double' }, b).ok, false);
  assert.equal(validateFormCheck({ ...good, drill: '' }, b).ok, false);
  assert.equal(validateFormCheck(good, null).ok, false);
});

test('fatigue and trend sentences are dropped when the app measured none', () => {
  const b = cleanBrief(brief({ fatigue: null, trend: null }));
  const r = validateFormCheck(good, b);
  assert.equal(r.ok, true);
  assert.equal(r.proposal.report.fatigue, null);
  assert.equal(r.proposal.report.trend, null);
});

test('the load call is lowered to what the numbers support, and its reason with it', () => {
  const clean = cleanBrief(brief({ score: 91, faults: [], fatigue: { first: 90, last: 90, delta: 0, reps: 4 } }));
  assert.equal(allowedLoad(clean, 'add'), 'add');
  assert.equal(validateFormCheck({ ...good, faults: [], load: 'add' }, clean).proposal.report.load, 'add');
  // not clean enough, a failed check, form that fell apart, no reps left, a safety fail
  assert.equal(allowedLoad(cleanBrief(brief({ score: 79, faults: [] })), 'add'), 'keep');
  assert.equal(allowedLoad(cleanBrief(brief({ score: 91 })), 'add'), 'keep');
  assert.equal(allowedLoad(cleanBrief(brief({ score: 91, faults: [], fatigue: { first: 95, last: 80, delta: -15, reps: 6 } })), 'add'), 'keep');
  assert.equal(allowedLoad(cleanBrief(brief({ score: 91, faults: [], set: { unit: 'kg', rir: 0 } })), 'add'), 'keep');
  assert.equal(allowedLoad(cleanBrief(brief({ score: 91, faults: [{ check: 'back-round', name: 'x', reps: [1], level: 2, worst: {}, cost: 5, safety: true }] })), 'add'), 'keep');
  assert.equal(allowedLoad(cleanBrief(brief({ score: 91, faults: [], fatigue: null, set: { unit: 'kg' } })), 'add'), 'add');   // effort not logged
  // drop only for a poor set or a safety fail
  assert.equal(allowedLoad(cleanBrief(brief({ score: 50 })), 'drop'), 'drop');
  assert.equal(allowedLoad(cleanBrief(brief({ score: 85, faults: [{ check: 'back-round', name: 'x', reps: [1], level: 2, worst: {}, cost: 5, safety: true }] })), 'drop'), 'drop');
  assert.equal(allowedLoad(cleanBrief(brief({ score: 72 })), 'drop'), 'keep');
  const r = validateFormCheck({ ...good, load: 'add', loadWhy: 'Feels strong.' }, cleanBrief(brief()));
  assert.equal(r.proposal.report.load, 'keep');
  assert.equal(r.proposal.report.clamped, true);
  assert.equal(r.proposal.report.loadWhy, null);
});

test('through the pipeline: the prompt, the schema and one repair round', async () => {
  const calls = [];
  const answers = [{ ...good, faults: [{ check: 'made-up', reps: [1], why: 'x' }] }, good];
  const adapter = { spawns: false, async invoke(req) { calls.push(req); return { code: 0, text: JSON.stringify(answers.shift()) }; } };
  const payload = payloadLib.build(S, { handle: 'h'.repeat(16), kind: 'formcheck', formcheck: brief() });
  const r = await runPipeline({ adapter, cfg: {}, kind: 'formcheck', payload });
  assert.equal(r.ok, true);
  assert.equal(r.result.report.load, 'keep');
  assert.match(calls[0].system, /# Task: write the report on one form check/);
  assert.match(calls[0].system, /progression rules alone set the weight/);
  assert.equal(calls[0].schema, SCHEMAS.formcheck);
  assert.match(calls[1].prompt, /REPAIR REQUEST/);
  assert.match(calls[1].prompt, /made-up/);
});

test('the schema survives the strict copy used by schema-enforcing providers', () => {
  const strict = strictSchema(SCHEMAS.formcheck);
  assert.equal(strict.properties.faults.items.additionalProperties, false);
  assert.deepEqual(SCHEMAS.formcheck.properties.load.enum, ['keep', 'add', 'drop']);
});

test('with the switch off the job has nothing to read and says so instead of calling a provider', async () => {
  const off = { ...S, coach: { ...S.coach, share: { formchecks: false } } };
  const p = payloadLib.build(off, { handle: 'h'.repeat(16), kind: 'formcheck', formcheck: brief() });
  assert.equal(p.formcheck, null);
  assert.equal(validateFormCheck(good, p.formcheck).ok, false);
});
