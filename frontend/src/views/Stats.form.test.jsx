// @vitest-environment happy-dom
// Stats' Form part (README, Form check: Using the results): there with the Form check module on and
// a check saved on a logged set, with the score per exercise, the most common faults and fatigue
// across sets; gone with the module off or nothing checked yet.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Stats from './Stats.jsx'

const mocks = vi.hoisted(() => ({ S: null }))
vi.mock('../store/useStore.js', () => ({ useStore: selector => selector({ S: mocks.S }) }))
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({
  bwSheet: () => {}, goalSheet: () => {}, calendarSheet: () => {}, workoutDetailSheet: () => {}, exerciseHistorySheet: () => {},
  WorkoutRow: () => null, bwDeltaColor: () => 'inherit', weighInsSheet: () => {},
}))
vi.mock('../components/LineChart.jsx', () => ({ default: ({ points, ariaLabel }) => <div data-chart={ariaLabel}>{points.map(p => p.y).join(',')}</div> }))
vi.mock('../components/Heatmap.jsx', () => ({ default: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null, BodyMapLegend: () => null }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const day = n => { const t = Date.now() - n * 86400000; return { t, d: new Date(t).toISOString().slice(0, 10) } }
const fc = (score, at, levels = {}) => ({
  v: 1, at, pattern: 'arm', model: 'full', view: 'side', viewOk: true, calib: 'height', fps: 30, score, universal: {},
  reps: [0, 1].map(() => ({ score, t: [0, 1, 2], phases: { ecc: 1, hold: 0, con: 1, rest: 0 }, m: Object.fromEntries(Object.keys(levels).map(k => [k, 5])), r: { ...levels } }))
})
// Dumbbell curl (catalogue 0294): sets with the given form check scores (null: not filmed).
const workout = (n, scores, levels) => { const { t, d } = day(n); return { id: 'w' + n, d, start: t, end: t + 3600000, name: 'Arms',
  entries: [{ id: '0294', target: { id: '0294', sets: scores.length, reps: 10 }, sets: scores.map((s, i) => ({ w: 12, r: 10, done: true, ...(s == null ? {} : { fc: fc(s, t + i * 60000, levels) }) })) }] } }

let root, host
afterEach(() => { act(() => root.unmount()); host.remove(); window.history.replaceState(null, '', '#/') })
function mount(modules, workouts) {
  mocks.S = { body: 'male', effort: 'none', unit: 'kg', targetW: null, bodyweight: [], routines: [], exWeights: {}, workouts, modules }
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Stats />))
}
const parts = () => [...host.querySelectorAll('.stats-index .seg button')].map(b => b.textContent)
const checked = () => [workout(9, [70, 60], { 'torso-swing': 2 }), workout(4, [80, null, 74], { 'torso-swing': 1, 'elbow-pinned': 0 }), workout(1, [88])]

describe('Stats: the Form part', () => {
  it('is not there with the module off (its default), even with checks saved', () => {
    mount(undefined, checked())
    expect(parts()).not.toContain('Form')
    expect(host.querySelector('#stats-form')).toBeFalsy()
  })

  it('is not there with the module on but nothing checked yet', () => {
    mount({ formcheck: true }, [workout(2, [null, null])])
    expect(parts()).not.toContain('Form')
    expect(host.querySelector('[data-form-stats]')).toBeFalsy()
  })

  it('shows the score over time, the most common faults and fatigue across sets', () => {
    mount({ formcheck: true }, checked())
    expect(parts().at(-1)).toBe('Form')
    const card = host.querySelector('#stats-form [data-form-stats]')
    expect(card).toBeTruthy()
    expect(card.querySelector('[data-chart]').textContent).toBe('70,60,80,74,88')
    const sum = card.querySelector('[data-form-summary]').textContent
    expect(sum).toContain('Last 88')
    expect(sum).toContain('Best 88')
    // 88 against the mean of 70, 60, 80 and 74 (71)
    expect(sum).toContain('+17 against your earlier checks')
    const swing = card.querySelector('[data-fault="arm:torso-swing"]')
    expect(swing.textContent).toContain('No swinging')
    expect(swing.textContent).toContain('4 of 4')
    expect(card.querySelector('[data-fault="arm:elbow-pinned"]')).toBeFalsy()
    expect(card.textContent).toContain('Work on this first: Stand still.')
    // Two workouts with two filmed sets: 70 → 60 and 80 → 74.
    expect([...card.querySelectorAll('[data-fatigue-set]')].map(r => r.querySelector('.sbar-v').textContent)).toEqual(['75', '67'])
    expect(card.querySelector('[data-fatigue-note]').textContent).toMatch(/slips by 8 points.*From 2 workouts\./)
  })

  it('says how to get a fatigue reading when no workout has two filmed sets of an exercise', () => {
    mount({ formcheck: true }, [workout(3, [90], {}), workout(1, [null, 85], {})])
    const card = host.querySelector('[data-form-stats]')
    expect(card.querySelector('[data-fatigue-set]')).toBeFalsy()
    expect(card.textContent).toContain('Film two or more sets of an exercise in one workout')
    expect(card.textContent).toContain('No faults in these checks.')
  })
})
