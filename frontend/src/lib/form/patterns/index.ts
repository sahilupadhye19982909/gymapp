// The checks of every movement pattern, as data (docs/FORM_CHECK.md, section 4). Nothing here
// decides anything: engine.ts reads `signal`, `agg`, the thresholds and the weight.
//
// Words: `name`, `cue` and the camera `hint` are English keys translated where they are shown
// (t(check.cue)). The local `t` below returns its argument and exists so that
// scripts/check-source-strings.mjs finds every one of them.
//
// Thresholds are first guesses from coaching rules of thumb, kept in one place, in the unit the
// check says. Tune them against recorded sets (fixtures/). Weights add up to 80 per pattern; the
// other 20 are the universal checks (universal.ts).
import type { Check, Pattern, PatternId, ViewId } from '../types.ts'

const t = <S extends string>(s: S): S => s

type C = Omit<Check, 'unit'> & { unit?: Check['unit'] }
const ck = (c: C): Check => ({ unit: 'deg', ...c })

const SIDE_HINT = t('Put the phone at your side, about two metres away, at hip height. Get your whole body in the frame.')
const FRONT_HINT = t('Put the phone in front of you, about two metres away, at hip height. Get your whole body in the frame.')

const base = (id: PatternId, p: Omit<Pattern, 'id' | 'checks'> & { checks: C[] }): Pattern =>
  ({ id, ...p, checks: p.checks.map(ck) })

const squat = base('squat', {
  name: t('Squat'), mainSignal: 'kneeAngle', workIs: 'min', firstPhase: 'ecc', unit: 'deg',
  tempo: { ecc: [1, 4], con: [0.5, 2.5] }, minTravel: 35,
  view: { best: 'side', ok: ['45'], hint: SIDE_HINT },
  checks: [
    { id: 'depth', name: t('Depth'), signal: 'hipBelowKnee', agg: 'max', op: '>=', warn: -3, fail: -10, weight: 25, unit: 'cm', cm: true, cue: t('Sit lower: get your hips down to your knees.') },
    { id: 'knee-travel', name: t('Knees over toes'), signal: 'kneeOverToe', agg: 'max', op: '<=', warn: 8, fail: 15, weight: 10, unit: 'cm', cm: true, cue: t('Sit back into the squat so your knees stay closer to your toes.') },
    { id: 'torso', name: t('Torso angle'), signal: 'torsoLean', agg: 'max', op: '<=', warn: 55, fail: 70, weight: 20, cue: t('Keep your chest up. Do not fold forward.') },
    { id: 'heel-lift', name: t('Heels down'), signal: 'heelRise', agg: 'max', op: '<=', warn: 1.5, fail: 3, weight: 15, unit: 'cm', cm: true, cue: t('Keep your whole foot on the floor.') },
    { id: 'lockout', name: t('Stand tall'), signal: 'kneeAngle', agg: 'last', op: '>=', warn: 165, fail: 155, weight: 10, cue: t('Stand all the way up at the top of each rep.') }
  ]
})

const hinge = base('hinge', {
  name: t('Hinge'), mainSignal: 'hipAngle', workIs: 'min', firstPhase: 'ecc', unit: 'deg',
  tempo: { ecc: [1, 4], con: [0.6, 3] }, minTravel: 30,
  view: { best: 'side', ok: ['45'], hint: SIDE_HINT },
  checks: [
    { id: 'back-round', name: t('Back stays flat'), signal: 'torsoLenPct', agg: 'range', op: '<=', warn: 6, fail: 12, weight: 20, unit: '%', cue: t('Keep your back flat. Brace and hinge from the hips.') },
    { id: 'bar-path', name: t('Bar close to your legs'), signal: 'handOverFoot', agg: 'absmax', op: '<=', warn: 8, fail: 14, weight: 20, unit: 'cm', cm: true, cue: t('Keep the bar over the middle of your foot, close to your legs.') },
    { id: 'hips-shoulders', name: t('Hips and shoulders rise together'), signal: 'hipShoulderRise', agg: 'absmax', op: '<=', warn: 0.4, fail: 0.8, weight: 20, unit: 'x', cm: true, cue: t('Raise your hips and chest together. Do not shoot your hips up first.') },
    { id: 'lockout', name: t('Lockout'), signal: 'hipAngle', agg: 'last', op: '>=', warn: 168, fail: 158, weight: 20, cue: t('Finish tall: squeeze your glutes and stand all the way up.') }
  ]
})

const hpull = base('hpull', {
  name: t('Row'), mainSignal: 'elbowAngle', workIs: 'min', firstPhase: 'con', unit: 'deg',
  tempo: { ecc: [1.2, 4], con: [0.5, 2] }, minTravel: 35,
  view: { best: 'side', ok: ['45'], hint: SIDE_HINT },
  checks: [
    { id: 'torso-still', name: t('Torso stays still'), signal: 'torsoLean', agg: 'range', op: '<=', warn: 10, fail: 20, weight: 25, cue: t('Keep your torso still. Pull with your back, not your body swing.') },
    { id: 'hips-still', name: t('Hips stay still'), signal: 'hipX', agg: 'range', op: '<=', warn: 5, fail: 10, weight: 15, unit: 'cm', cm: true, cue: t('Keep your hips still and your feet planted.') },
    { id: 'hand-to-hip', name: t('Hand reaches your hip'), signal: 'handBelowHip', agg: 'work', op: '<=', warn: 12, fail: 22, weight: 20, unit: 'cm', cm: true, cue: t('Pull towards your hip, not up to your chest.') },
    { id: 'squeeze', name: t('Squeeze at the top'), signal: 'elbowAngle', agg: 'min', op: '<=', warn: 80, fail: 100, weight: 20, cue: t('Pull your elbow all the way back and squeeze.') }
  ]
})

const vpull = base('vpull', {
  name: t('Pull-up or pulldown'), mainSignal: 'elbowAngle', workIs: 'min', firstPhase: 'con', unit: 'deg',
  tempo: { ecc: [1.5, 4], con: [0.7, 2.5] }, minTravel: 50,
  view: { best: 'side', ok: ['45'], hint: SIDE_HINT },
  checks: [
    { id: 'hang', name: t('Full hang'), signal: 'elbowAngle', agg: 'first', op: '>=', warn: 165, fail: 150, weight: 20, cue: t('Lower all the way down until your arms are straight.') },
    { id: 'chin-over', name: t('Chin over the bar'), signal: 'noseAboveHand', agg: 'max', op: '>=', warn: 3, fail: -3, weight: 25, unit: 'cm', cm: true, cue: t('Pull until your chin is over the bar.') },
    { id: 'swing', name: t('No swinging'), signal: 'hipX', agg: 'range', op: '<=', warn: 15, fail: 30, weight: 20, unit: 'cm', cm: true, cue: t('Stay in line. Do not swing or kick to get up.') },
    { id: 'shoulders-down', name: t('Shoulders down'), signal: 'earToShoulder', agg: 'first', op: '>=', warn: 7, fail: 4, weight: 15, unit: 'cm', cm: true, cue: t('Start each rep by pulling your shoulders down, away from your ears.') }
  ]
})

const hpush = base('hpush', {
  name: t('Bench or push press'), mainSignal: 'elbowAngle', workIs: 'min', firstPhase: 'ecc', unit: 'deg',
  tempo: { ecc: [1.2, 4], con: [0.5, 2.5] }, minTravel: 40,
  view: { best: 'side', ok: ['45'], hint: SIDE_HINT },
  checks: [
    { id: 'rom', name: t('Range at the bottom'), signal: 'elbowAngle', agg: 'min', op: '<=', warn: 90, fail: 110, weight: 30, cue: t('Lower the weight further, until your elbows are at least at a right angle.') },
    { id: 'bar-path', name: t('Bar over your shoulders'), signal: 'handOverShoulder', agg: 'absmax', op: '<=', warn: 8, fail: 15, weight: 25, unit: 'cm', cm: true, cue: t('Keep the bar moving in a line over your shoulders.') },
    { id: 'lockout', name: t('Lockout'), signal: 'elbowAngle', agg: 'last', op: '>=', warn: 165, fail: 150, weight: 25, cue: t('Press all the way up until your arms are straight.') }
  ]
})

const pushup: Pattern = {
  ...hpush, id: 'hpush.pushup', name: t('Push-up'),
  checks: [
    ...hpush.checks.filter(c => c.id !== 'bar-path'),
    ck({ id: 'body-line', name: t('Straight body line'), signal: 'bodyLine', agg: 'min', op: '>=', warn: 165, fail: 150, weight: 25, cue: t('Keep your body in one straight line: no sagging hips, no piking.') })
  ]
}

const vpush = base('vpush', {
  name: t('Overhead press'), mainSignal: 'elbowAngle', workIs: 'max', firstPhase: 'con', unit: 'deg',
  tempo: { ecc: [1, 4], con: [0.5, 2.5] }, minTravel: 40,
  view: { best: 'side', ok: ['45'], hint: SIDE_HINT },
  checks: [
    { id: 'lockout', name: t('Lockout'), signal: 'elbowAngle', agg: 'max', op: '>=', warn: 165, fail: 150, weight: 25, cue: t('Press all the way up until your arms are straight.') },
    { id: 'rom-bottom', name: t('Range at the bottom'), signal: 'elbowAngle', agg: 'min', op: '<=', warn: 100, fail: 120, weight: 15, cue: t('Lower the weight to your shoulders before each press.') },
    { id: 'bar-path', name: t('Bar over your mid-foot'), signal: 'handOverFoot', agg: 'absmax', op: '<=', warn: 8, fail: 15, weight: 15, unit: 'cm', cm: true, cue: t('Press in a straight line, finishing over the middle of your foot.') },
    { id: 'back-arch', name: t('No leaning back'), signal: 'leanBack', agg: 'max', op: '<=', warn: 10, fail: 20, weight: 25, cue: t('Squeeze your glutes and ribs down. Do not lean back to press.') }
  ]
})

const armChecks = (top: C, bottom: C): C[] => [
  { id: 'elbow-pinned', name: t('Elbow stays put'), signal: 'elbowFwd', agg: 'range', op: '<=', warn: 5, fail: 10, weight: 25, unit: 'cm', cm: true, cue: t('Keep your elbow pinned at your side.') },
  { id: 'torso-swing', name: t('No swinging'), signal: 'torsoLean', agg: 'range', op: '<=', warn: 8, fail: 15, weight: 25, cue: t('Stand still. Do not swing your body to move the weight.') },
  top, bottom
]
const arm = base('arm', {
  name: t('Curl'), mainSignal: 'elbowAngle', workIs: 'min', firstPhase: 'con', unit: 'deg',
  tempo: { ecc: [1, 4], con: [0.4, 2.5] }, minTravel: 40,
  view: { best: 'side', ok: ['45'], hint: SIDE_HINT },
  checks: armChecks(
    { id: 'rom-top', name: t('Full squeeze at the top'), signal: 'elbowAngle', agg: 'min', op: '<=', warn: 60, fail: 80, weight: 15, cue: t('Curl all the way up and squeeze.') },
    { id: 'rom-bottom', name: t('Full stretch at the bottom'), signal: 'elbowAngle', agg: 'max', op: '>=', warn: 150, fail: 135, weight: 15, cue: t('Lower all the way down until your arm is straight.') }
  )
})
const armExt: Pattern = {
  ...arm, id: 'arm.ext', name: t('Extension'), workIs: 'max', firstPhase: 'con',
  checks: armChecks(
    { id: 'rom-top', name: t('Full lockout'), signal: 'elbowAngle', agg: 'max', op: '>=', warn: 160, fail: 145, weight: 15, cue: t('Straighten your arm all the way.') },
    { id: 'rom-bottom', name: t('Full stretch at the bottom'), signal: 'elbowAngle', agg: 'min', op: '<=', warn: 80, fail: 100, weight: 15, cue: t('Lower until your elbow is well bent, for a full stretch.') }
  ).map(ck)
}
const armRaise: Pattern = {
  ...arm, id: 'arm.raise', name: t('Raise'), mainSignal: 'shoulderAngle', workIs: 'max', firstPhase: 'con', minTravel: 30,
  checks: [
    ck({ id: 'height', name: t('Raise to shoulder height'), signal: 'shoulderAngle', agg: 'max', op: '>=', warn: 80, fail: 65, weight: 30, cue: t('Raise your arm until it is level with your shoulder.') }),
    ck({ id: 'torso-swing', name: t('No swinging'), signal: 'torsoLean', agg: 'range', op: '<=', warn: 8, fail: 15, weight: 30, cue: t('Stand still. Do not swing your body to lift the weight.') }),
    ck({ id: 'elbow-bend', name: t('Arm stays long'), signal: 'elbowAngle', agg: 'min', op: '>=', warn: 130, fail: 105, weight: 20, cue: t('Keep a soft, steady bend in your elbow. Do not bend it more as you lift.') })
  ]
}
armRaise.checks = armRaise.checks.map(ck)

const lunge = base('lunge', {
  name: t('Lunge'), mainSignal: 'kneeAngle', workIs: 'min', firstPhase: 'ecc', unit: 'deg',
  tempo: { ecc: [1, 4], con: [0.6, 2.5] }, minTravel: 35,
  view: { best: 'side', ok: ['45'], hint: SIDE_HINT },
  checks: [
    { id: 'depth', name: t('Depth'), signal: 'kneeAngle', agg: 'min', op: '<=', warn: 100, fail: 120, weight: 25, cue: t('Lower further, until your front thigh is close to parallel.') },
    { id: 'knee-travel', name: t('Front knee'), signal: 'kneeOverToe', agg: 'max', op: '<=', warn: 8, fail: 15, weight: 15, unit: 'cm', cm: true, cue: t('Keep your front knee from drifting far past your toes.') },
    { id: 'torso', name: t('Torso upright'), signal: 'torsoLean', agg: 'max', op: '<=', warn: 25, fail: 40, weight: 20, cue: t('Stay tall. Do not fold forward.') },
    { id: 'balance', name: t('Steady hips'), signal: 'hipX', agg: 'range', op: '<=', warn: 8, fail: 15, weight: 20, unit: 'cm', cm: true, cue: t('Keep your hips steady: do not sway side to side or front to back.') }
  ]
})

/** Reps are found and timed, but no pattern checks apply (machines, carries, anything unmapped). */
const generic = base('generic', {
  name: t('Other exercise'), mainSignal: 'elbowAngle', workIs: 'min', firstPhase: 'con', unit: 'deg',
  tempo: { ecc: [1, 4], con: [0.5, 3] }, minTravel: 35,
  view: { best: 'side', ok: ['45', 'front'], hint: SIDE_HINT },
  checks: []
})

export const PATTERNS: Record<PatternId, Pattern> = {
  squat, hinge, hpull, vpull, hpush, 'hpush.pushup': pushup, vpush, arm, 'arm.ext': armExt, 'arm.raise': armRaise, lunge, generic
}

export const FRONT_VIEW_HINT = FRONT_HINT
export const patternOf = (id: string | null | undefined): Pattern => PATTERNS[(id as PatternId)] ?? generic
export const isPatternId = (id: unknown): id is PatternId => typeof id === 'string' && id in PATTERNS
export const VIEWS: ViewId[] = ['side', 'front', '45']
