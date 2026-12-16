// @vitest-environment happy-dom
// Story mode's screen (views/Story.jsx): the character sheet, the quests, the bosses and the story
// so far, read from the log. What the numbers mean is lib/story's tests'; this is the page.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { addDays } from '../lib/story/facts.ts'
import { todayISO } from '../lib/format.ts'
import Story from './Story.jsx'

const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  nav.mockClear()
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const today = todayISO()
const sets = (w, n) => Array.from({ length: n }, () => ({ w, r: 5, done: true }))
const squat = [{ id: 'my-squat', n: 'Box squat', custom: true }]
const mountWith = extra => {
  useStore.setState(s => ({ S: { ...s.S, unit: 'kg', modules: { story: true }, customEx: squat, keyLifts: undefined, story: undefined, ...extra }, user: null }))
  act(() => root.render(<Story />))
}
const text = () => host.textContent

describe('the Story screen', () => {
  it('a new profile: rank E, chapter one, quests to take and no shadow yet', () => {
    mountWith({ workouts: [] })
    expect(host.querySelector('.story-rank').textContent).toBe('E')
    expect(text()).toContain('Level 1')
    expect(text()).toContain('Chapter 1: The Dojo Gate')
    expect(text()).toContain('Start training and the first chapter writes itself.')
    expect(text()).toContain('No shadow to fight yet.')
    expect(host.querySelectorAll('.story-quest')).toHaveLength(3)
    expect(host.querySelector('.story-chs')).toBe(null)
  })

  it('a lifter with history: a boss to fight, earlier chapters and the prologue', () => {
    const workouts = []
    for (let i = 0; i < 30; i++) {
      workouts.push({ id: 'w' + i, d: addDays(today, -3 * (30 - i)), start: 1, entries: [{ id: 'my-squat', sets: sets(i < 20 ? 80 + i : 70, 8) }] })
    }
    mountWith({ workouts, story: { since: addDays(today, -20) } })
    expect(Number(text().match(/Level (\d+)/)[1])).toBeGreaterThan(1)
    // The shadow is the best from before the last four weeks, not beaten since.
    expect(host.querySelector('.story-boss .bt').textContent).toBe('The shadow of your Box squat')
    expect(host.querySelector('.story-boss.won')).toBe(null)
    expect(text()).toMatch(/Beat .* kg estimated to win\./)
    expect(text()).toContain('Earlier chapters')
    expect(text()).toContain('Prologue: Before the Gate')
    expect(text()).toContain('Your signature technique: Box squat.')
    for (const bar of host.querySelectorAll('[role="progressbar"]')) {
      const v = Number(bar.getAttribute('aria-valuenow'))
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(100)
    }
  })

  it('back goes Home', () => {
    mountWith({ workouts: [] })
    act(() => host.querySelector('[data-back]').click())
    expect(nav).toHaveBeenCalledWith('/home')
  })
})
