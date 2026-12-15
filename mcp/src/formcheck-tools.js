/* Form checks, read only (docs/FORM_CHECK.md): list_form_checks, get_form_check and
 * compare_form_checks. They read the numbers kept with a logged set (`set.fc`: scores, measured
 * values, tempo and, when asked for, the Coach's report). There is no video and no body tracking
 * in the profile to read, so none can reach an assistant. The same helpers the app reads them
 * with (frontend/src/lib/form) say what is wrong and how it changed, so the answer here is the
 * one on screen. */
import { z } from 'zod'
import { getState } from './state.js'
import { isoDate, withCustomsIndexed } from './tools.js'
import { t } from './i18n.js'
import { exOr } from '../../frontend/src/lib/exercises.ts'
import { normaliseRecord } from '../../frontend/src/lib/form/record.ts'
import { localReport } from '../../frontend/src/lib/form/local-report.ts'
import { trendOf, checkLevel } from '../../frontend/src/lib/form/trend.ts'
import { patternOf } from '../../frontend/src/lib/form/patterns/index.ts'

const r1 = v => Math.round(v * 10) / 10
const id = (w, entry, set) => `${w.id}:${entry}:${set}`
const customOf = (exId, S) => (S.customEx || []).find(ex => ex.id === exId)
const nameOf = (exId, S) => (customOf(exId, S) || exOr(exId)).n || exId

/** Every form check of the profile, newest first: { cid, w, entry, set, row, exId, fc }. */
export function allChecks(S) {
  const out = []
  for (const w of S.workouts || []) {
    if (!w || !w.id || !w.d) continue
    ;(w.entries || []).forEach((e, entry) => (e?.sets || []).forEach((row, set) => {
      const fc = row && typeof row === 'object' ? normaliseRecord(row.fc) : null
      if (fc) out.push({ cid: id(w, entry, set), w, entry, set, row, exId: e.id, fc })
    }))
  }
  return out.sort((a, b) => b.w.d.localeCompare(a.w.d) || (b.w.start || 0) - (a.w.start || 0) || b.entry - a.entry || b.set - a.set)
}

const topFault = fc => localReport(fc).faults[0] || null
const liftOf = (row, S) => ({ weight: Number(row.w) || 0, reps: Number(row.r) || 0, unit: S.unit === 'lb' ? 'lb' : 'kg', ...(row.rir != null ? { rir: row.rir } : {}), ...(row.rpe != null ? { rpe: row.rpe } : {}) })

function summary(c, S) {
  const f = topFault(c.fc)
  return {
    check_id: c.cid, workout_id: c.w.id, date: c.w.d, exercise_id: c.exId, exercise: nameOf(c.exId, S),
    set_number: c.set + 1, ...liftOf(c.row, S),
    pattern: patternOf(c.fc.pattern).name, score: c.fc.score, rep_scores: c.fc.reps.map(r => r.score),
    ...(f ? { top_fault: { check: f.id, name: f.name, level: f.level === 2 ? 'fail' : 'warn', reps: f.reps } } : {}),
    view: c.fc.view, view_ok: c.fc.viewOk, has_coach_report: !!c.fc.report
  }
}

const find = (S, cid) => allChecks(S).find(c => c.cid === cid)
const missing = cid => { const e = new Error(t('no_form_check', { id: cid })); e.code = 'ENOENT'; return e }

export const listFormChecks = {
  name: 'list_form_checks',
  description: t('tool_list_form_checks'),
  schema: {
    exercise_id: z.string().min(1).optional().describe(t('arg_form_exercise')),
    from: isoDate().optional().describe(t('arg_from_workouts')),
    to: isoDate().optional().describe(t('arg_to')),
    limit: z.number().int().min(1).max(100).optional().describe(t('arg_form_limit'))
  },
  handler: ({ exercise_id, from, to, limit }) => {
    const S = getState()
    if (!S) return { error: t('no_state'), unit: 'kg' }
    const lim = Math.min(Math.max(limit || 20, 1), 100)
    const all = allChecks(S).filter(c => (!exercise_id || c.exId === exercise_id) && (!from || c.w.d >= from) && (!to || c.w.d <= to))
    return withCustomsIndexed(S, () => ({
      total_count: all.length, returned_count: Math.min(all.length, lim), truncated: all.length > lim,
      form_checks: all.slice(0, lim).map(c => summary(c, S))
    }))
  }
}

function detail(c, S, earlier) {
  const rep = localReport(c.fc)
  const p = patternOf(c.fc.pattern)
  const trend = trendOf(c.fc, earlier.map(x => x.fc))
  return {
    ...summary(c, S),
    calibration: c.fc.calib, model: c.fc.model, model_fps: c.fc.fps,
    faults: rep.faults.map(f => ({ check: f.id, name: f.name, level: f.level === 2 ? 'fail' : 'warn', reps: f.reps, worst: f.worst, points_lost: f.cost, cue: f.cue })),
    fatigue: rep.fatigue,
    tempo: { target_seconds: p.tempo, reps: rep.tempo.reps.map(x => ({ rep: x.rep, lowering: r1(x.ecc), hold: r1(x.hold), lifting: r1(x.con) })) },
    set_checks: Object.fromEntries(Object.entries(c.fc.universal).map(([k, v]) => [k, { value: r1(v.v), level: ['pass', 'warn', 'fail'][v.r] }])),
    reps: c.fc.reps.map((r, i) => ({ rep: i + 1, score: r.score, checks: Object.fromEntries(Object.entries(r.r).map(([k, l]) => [k, { value: r.m[k] != null ? r1(r.m[k]) : null, level: ['pass', 'warn', 'fail'][l] }])) })),
    trend: trend ? { earlier_checks: trend.n, score_vs_average: trend.scoreDelta, score_vs_last: trend.lastDelta, direction: trend.direction, changed: trend.checks.filter(x => x.change !== 'same') } : null,
    ...(c.fc.report ? { coach_report: c.fc.report } : {})
  }
}

export const getFormCheck = {
  name: 'get_form_check',
  description: t('tool_get_form_check'),
  schema: { check_id: z.string().min(3).describe(t('arg_check_id')) },
  handler: ({ check_id }) => {
    const S = getState()
    if (!S) return { error: t('no_state'), unit: 'kg' }
    const c = find(S, check_id)
    if (!c) throw missing(check_id)
    return withCustomsIndexed(S, () => detail(c, S, allChecks(S).filter(x => x.exId === c.exId && x.fc.at < c.fc.at && x.fc.pattern === c.fc.pattern).reverse()))
  }
}

export const compareFormChecks = {
  name: 'compare_form_checks',
  description: t('tool_compare_form_checks'),
  schema: {
    exercise_id: z.string().min(1).optional().describe(t('arg_form_exercise_compare')),
    a: z.string().min(3).optional().describe(t('arg_compare_a')),
    b: z.string().min(3).optional().describe(t('arg_compare_b'))
  },
  handler: ({ exercise_id, a, b }) => {
    const S = getState()
    if (!S) return { error: t('no_state'), unit: 'kg' }
    let was, now
    if (a || b) {
      if (!a || !b) { const e = new Error(t('compare_need_both')); e.code = 'EINVAL'; throw e }
      was = find(S, a); now = find(S, b)
      if (!was) throw missing(a)
      if (!now) throw missing(b)
    } else {
      if (!exercise_id) { const e = new Error(t('compare_need_exercise')); e.code = 'EINVAL'; throw e }
      const list = allChecks(S).filter(c => c.exId === exercise_id)
      if (list.length < 2) { const e = new Error(t('compare_need_two', { id: exercise_id, count: list.length })); e.code = 'ENOENT'; throw e }
      now = list[0]; was = list[1]
    }
    if (was.fc.at > now.fc.at) [was, now] = [now, was]
    if (was.fc.pattern !== now.fc.pattern) { const e = new Error(t('compare_other_pattern')); e.code = 'EINVAL'; throw e }
    const ids = [...new Set([...was.fc.reps, ...now.fc.reps].flatMap(r => Object.keys(r.r)))]
    const checks = ids.map(k => {
      const x = checkLevel(was.fc, k), y = checkLevel(now.fc, k)
      return x == null || y == null ? null : { check: k, was: r1(x), now: r1(y), change: y < x - 0.2 ? 'better' : y > x + 0.2 ? 'worse' : 'same' }
    }).filter(Boolean)
    const fa = localReport(was.fc).fatigue, fb = localReport(now.fc).fatigue
    return withCustomsIndexed(S, () => ({
      exercise_id: now.exId, exercise: nameOf(now.exId, S),
      earlier: summary(was, S), later: summary(now, S),
      score_change: now.fc.score - was.fc.score,
      days_apart: Math.round((Date.parse(now.w.d) - Date.parse(was.w.d)) / 86400000),
      checks_note: t('compare_levels_note'),
      checks,
      fatigue: { earlier: fa, later: fb },
      tempo_average_seconds: {
        earlier: avgTempo(was.fc), later: avgTempo(now.fc)
      }
    }))
  }
}

const avgTempo = fc => {
  const n = fc.reps.length
  const m = k => r1(fc.reps.reduce((s, r) => s + r.phases[k], 0) / n)
  return { lowering: m('ecc'), hold: m('hold'), lifting: m('con') }
}

export const FORMCHECK_TOOLS = [listFormChecks, getFormCheck, compareFormChecks]
