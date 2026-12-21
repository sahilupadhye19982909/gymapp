// One coach per kind of training (core/styles.js, prompts/styles/*.md): the style a person picked
// reaches the payload, the system prompt and the library slice, and a profile without one gets
// the Coach exactly as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { STYLE_IDS, styleOf, stylesOf, STYLE_FOCUS } from '../coach/core/styles.js';
import { STYLE_PROMPTS } from '../coach/core/prompts.js';
import { buildPromptParts, styleBlock } from '../coach/core/prompt.js';
import * as payload from '../coach/core/payload.js';
import { focusOf } from '../coach/core/library.js';

const sampleState = () => ({
  unit: 'kg', lang: 'en',
  routines: [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8 }] }],
  week: { 1: 'r1' }, workouts: [], coach: {}
});
const build = intake => payload.build(sampleState(), { handle: 'h'.repeat(16), kind: 'create', intake });

test('every style has a brief, and every brief is a style', () => {
  const files = readdirSync(new URL('../coach/prompts/styles/', import.meta.url)).filter(f => f.endsWith('.md')).map(f => f.slice(0, -3)).sort();
  assert.deepEqual(files, [...STYLE_IDS].sort());
  assert.deepEqual(Object.keys(STYLE_PROMPTS).sort(), [...STYLE_IDS].sort());
  for (const id of STYLE_IDS) assert.match(STYLE_PROMPTS[id], /^## .+ coach\n/, id);
});

test('a style is one of the list, and the second style never stands alone or repeats the first', () => {
  assert.equal(styleOf('calisthenics'), 'calisthenics');
  assert.equal(styleOf('crossfit'), null);
  assert.equal(styleOf({ x: 1 }), null);
  assert.deepEqual(stylesOf({ style: 'strength', style2: 'cardio' }), { style: 'strength', style2: 'cardio' });
  assert.deepEqual(stylesOf({ style: 'strength', style2: 'strength' }), { style: 'strength', style2: null });
  assert.deepEqual(stylesOf({ style2: 'cardio' }), { style: null, style2: null });
  assert.deepEqual(stylesOf(null), { style: null, style2: null });
});

test('the payload carries the styles only when there are some', () => {
  assert.equal(build({ goal: 'muscle', style: 'bodybuilding', style2: 'cardio' }).coachProfile.style, 'bodybuilding');
  assert.equal(build({ goal: 'muscle', style: 'bodybuilding', style2: 'cardio' }).coachProfile.style2, 'cardio');
  assert.ok(!('style' in build({ goal: 'muscle' }).coachProfile));
  assert.ok(!('style' in build({ goal: 'muscle', style: 'zumba' }).coachProfile));
  assert.ok(!('style2' in build({ goal: 'muscle', style: 'hiit' }).coachProfile));
});

test('the coach joins the system prompt between the common rules and the task, for every task', () => {
  const p = build({ goal: 'strength', style: 'calisthenics', style2: 'mobility' });
  for (const kind of ['create', 'review', 'debrief', 'ask', 'adapt', 'formcheck']) {
    const { system } = buildPromptParts(kind, p);
    const at = system.indexOf('### Main style: Calisthenics coach');
    assert.ok(at > 0, kind);
    assert.ok(system.indexOf('## Hard rules') < at, kind);
    assert.ok(system.indexOf('### Second style: Mobility and flexibility coach') > at, kind);
  }
  // The style is in `system`, never in `user`: the payload stays the only per-job part.
  assert.ok(!buildPromptParts('create', p).user.includes('Calisthenics coach'));
});

test('a profile without a style gets the Coach exactly as before', () => {
  const p = build({ goal: 'muscle' });
  assert.equal(styleBlock(p), '');
  assert.ok(!buildPromptParts('review', p).system.includes('Training style'));
  assert.equal(styleBlock(null), '');
});

test('the style steers the library slice toward its own kind of exercise', () => {
  assert.ok(focusOf(STYLE_FOCUS.calisthenics).kinds.has('calisthenics'));
  assert.ok(focusOf(STYLE_FOCUS.mobility).kinds.has('stretching'));
  assert.ok(focusOf(STYLE_FOCUS.weightlifting).kinds.has('olympic'));
  assert.ok(focusOf(STYLE_FOCUS.cardio).parts.has('cardio'));
  const stretches = p => p.library.filter(e => e.c === 'stretching' || e.c === 'mobility' || e.c === 'yoga').length;
  assert.ok(stretches(build({ goal: 'general', style: 'mobility' })) > stretches(build({ goal: 'general' })));
});
