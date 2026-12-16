/* Story mode chapters (the `story` job): the payload carries one chapter's facts and nothing else
 * about the lifter, and the answer is a title and a few short paragraphs that may name no weight
 * but the chapter's own estimates (core/story.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { tempData } from './helpers.mjs';

tempData();
const payloadLib = await import('../coach/core/payload.js');
const { runPipeline } = await import('../coach/core/pipeline.js');
const { validateStory } = await import('../coach/core/validate.js');
const { cleanStoryBrief, STORY_MAX } = await import('../coach/core/story.js');
const { SCHEMAS } = await import('../coach/core/schemas.js');
const { strictSchema } = await import('../coach/core/adapters/openai.js');
const { PROMPTS } = await import('../coach/core/prompts.js');

const brief = (over = {}) => ({
  chapter: { n: 7, rank: 'D', inArc: 3, arc: 'Iron Habits', current: false },
  from: '2026-11-02', to: '2026-11-20', sessions: 6, sets: 92, unit: 'kg',
  records: [{ exercise: 'Barbell Full Squat', est: 142.7, prev: 137.5, day: '2026-11-14' }],
  bosses: [],
  base: { title: 'Chapter 7: Iron Habits', lines: ['The sensei finally learns your name.', 'You came back to the dojo 6 times.', 'Your Barbell Full Squat went to 142.5 kg estimated.'] },
  ...over
});
const S = {
  unit: 'kg', lang: 'en',
  routines: [{ id: 'legs', name: 'Legs', ex: [{ id: '0043', sets: 3, reps: 5, weight: 100 }] }],
  workouts: [{ id: 'w1', d: '2026-11-14', name: 'Legs', note: 'knee felt off', entries: [{ id: '0043', sets: [{ w: 120, r: 5, done: true }] }] }],
  bodyweight: [{ d: '2026-11-14', w: 81 }],
  coach: { consent: { agreedAt: 1 }, profile: { goal: 'strength', limitations: 'left knee' }, chat: [{ role: 'user', kind: 'text', text: 'hello' }] }
};
const good = {
  coach_contract: 1,
  title: 'Chapter 7: Iron Habits',
  lines: [
    'Dawn in the dojo. The sensei says your name for the first time, and does not look up from his tea.',
    'Six times you came back. Ninety-two sets, each one a step up the stone stairs.',
    'Then the squat: 142.5 kg estimated, past the 137.5 that stood before. The bar bends. You do not.'
  ]
};

test('the payload is the chapter and nothing else about the lifter', () => {
  const p = payloadLib.build(S, { handle: 'h'.repeat(16), kind: 'story', story: brief() });
  assert.equal(p.task, 'story');
  assert.equal(p.plan, null);
  assert.equal(p.coachProfile, null);
  assert.equal(p.story.chapter.n, 7);
  for (const k of ['library', 'muscles', 'conversation', 'history', 'window', 'bodyweight', 'records', 'measurements', 'health', 'previouslyDeclined', 'gym']) assert.equal(p[k], undefined, k);
  const text = JSON.stringify(p);
  assert.ok(!/knee|81|strength|hello/.test(text));
});

test('cleanStoryBrief bounds what the client sent, and refuses a brief with no chapter', () => {
  assert.equal(cleanStoryBrief(null), null);
  assert.equal(cleanStoryBrief({ chapter: { n: 3, rank: 'Z' }, base: brief().base }), null);
  assert.equal(cleanStoryBrief({ ...brief(), base: { title: 'x', lines: [] } }), null);
  const c = cleanStoryBrief(brief({
    chapter: { n: 5000, rank: 'S', arc: 'a'.repeat(500), current: 'yes' },
    from: 'not a day', sessions: -4, sets: 1.6,
    records: Array(20).fill({ exercise: 'n'.repeat(500), est: 99999, prev: 'x' }).concat(['x', { exercise: 'No estimate' }]),
    bosses: Array(9).fill({ exercise: 'Bench', shadow: 100, best: 101, defeated: 'true' }),
    base: { title: 't'.repeat(300), lines: Array(20).fill('l'.repeat(900)) },
    previous: { title: 'Before', lines: ['Earlier.'] },
    library: [{ id: '0043' }], plan: { routines: [] }
  }));
  assert.equal(c.chapter.n, 999);
  assert.equal(c.chapter.arc.length, STORY_MAX.arc);
  assert.equal(c.chapter.current, false);
  assert.equal(c.from, null);
  assert.equal(c.sessions, 0);
  assert.equal(c.sets, 2);
  assert.equal(c.records.length, STORY_MAX.records);
  assert.ok(c.records.every(r => r.exercise.length === STORY_MAX.name && r.est === 2000 && r.prev === undefined));
  assert.equal(c.bosses.length, STORY_MAX.bosses);
  assert.ok(c.bosses.every(b => b.defeated === false));
  assert.equal(c.base.title.length, STORY_MAX.title);
  assert.equal(c.base.lines.length, STORY_MAX.baseLines);
  assert.equal(c.previous.title, 'Before');
  assert.equal(c.library, undefined);
  assert.equal(c.plan, undefined);
});

test('a scene with the chapter’s own numbers passes, em dashes made plain', () => {
  const b = cleanStoryBrief(brief())
  const r = validateStory({ ...good, lines: [...good.lines.slice(0, 2), 'The squat — 142.7 kg estimated, rounded to 143 kg or 142.5 kg — falls.'] }, b);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.proposal.scene.title, good.title);
  assert.equal(r.proposal.scene.lines.length, 3);
  assert.ok(!r.proposal.scene.lines.join(' ').includes('—'));
  assert.equal(r.proposal.summary, good.title);
});

test('a weight that is not in the chapter, plan changes, or the wrong shape sends it back', () => {
  const b = cleanStoryBrief(brief());
  const wt = validateStory({ ...good, lines: [...good.lines, 'Next time, load 150 kg.'] }, b);
  assert.equal(wt.ok, false);
  assert.match(wt.errors.join(' '), /150 kg/);
  assert.equal(validateStory({ ...good, title: 'Chapter 7: 300 lbs' }, b).ok, false);
  assert.equal(validateStory({ ...good, lines: ['One line only.'] }, b).ok, false);
  assert.equal(validateStory({ ...good, lines: Array(7).fill('Too many.') }, b).ok, false);
  assert.equal(validateStory({ ...good, lines: 'a string' }, b).ok, false);
  assert.equal(validateStory({ ...good, title: '' }, b).ok, false);
  assert.equal(validateStory({ ...good, nochange: true }, b).ok, false);
  assert.equal(validateStory({ ...good, changes: [{ type: 'weight' }] }, b).ok, false);
  assert.equal(validateStory(good, null).ok, false);
  assert.equal(validateStory(null, b).ok, false);
});

test('a boss fight’s numbers may be told too', () => {
  const b = cleanStoryBrief(brief({ chapter: { n: 8, rank: 'D', current: true }, records: [], bosses: [{ exercise: 'Bench Press', shadow: 102.4, best: 104, defeated: true }] }));
  const r = validateStory({ ...good, title: 'Chapter 8', lines: ['Your shadow held 102.4 kg on the bench.', 'You took it to 104 kg. It fades.'] }, b);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
});

test('through the pipeline: the story prompt, its schema and one repair round', async () => {
  const calls = [];
  const answers = [{ ...good, lines: ['Only one.'] }, good];
  const adapter = { spawns: false, async invoke(req) { calls.push(req); return { code: 0, text: JSON.stringify(answers.shift()) }; } };
  const payload = payloadLib.build(S, { handle: 'h'.repeat(16), kind: 'story', story: brief() });
  const r = await runPipeline({ adapter, cfg: {}, kind: 'story', payload });
  assert.equal(r.ok, true);
  assert.deepEqual(r.result.scene.lines, good.lines);
  assert.ok(calls[0].system.includes(PROMPTS.story));
  assert.ok(!calls[0].system.includes(PROMPTS.review));
  assert.match(calls[0].system, /# Task: tell one chapter of the lifter's story/);
  assert.equal(calls[0].schema, SCHEMAS.story);
  assert.match(calls[1].prompt, /REPAIR REQUEST/);
});

test('the schema survives the strict copy used by schema-enforcing providers', () => {
  const strict = strictSchema(SCHEMAS.story);
  assert.deepEqual(strict.required.sort(), ['coach_contract', 'lines', 'title']);
  assert.equal(SCHEMAS.story.properties.lines.maxItems, STORY_MAX.lines);
});
