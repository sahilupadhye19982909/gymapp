// @vitest-environment happy-dom
// Story mode at the end of a workout (components/StoryFinish.jsx) and the record burst in the
// middle of one (components/story-burst.ts). What the numbers mean is lib/story/finish.test.js's.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { addDays } from '../lib/story/facts.ts'
import { todayISO } from '../lib/format.ts'
import StoryFinish from './StoryFinish.jsx'
import { storyBurst, BURST_MS } from './story-burst.ts'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const today = todayISO()
const sets = (w, n) => Array.from({ length: n }, () => ({ w, r: 5, done: true }))
const squat = [{ id: 'my-squat', n: 'Box squat', custom: true }]
const session = (id, d, w, n) => ({ id, d, start: Date.parse(d + 'T10:00:00'), entries: [{ id: 'my-squat', sets: sets(w, n) }] })
const render = (S, w) => act(() => root.render(<StoryFinish S={{ unit: 'kg', customEx: squat, ...S }} w={w} />))

describe('the story scene at the end of a workout', () => {
  it('stamps the XP earned, the level and the chapter', () => {
    const w = session('a', today, 100, 3)
    render({ workouts: [w] }, w)
    const panel = host.querySelector('[data-story-finish]')
    expect(panel.dataset.rank).toBe('E')
    expect(host.querySelector('.story-fin-xp').textContent).toMatch(/^\+\d+ XP$/)
    expect(host.textContent).toContain('Chapter 1: The Dojo Gate')
    expect(host.textContent).toContain('Level 1')
    expect(host.querySelector('[role=progressbar]')).not.toBe(null)
  })

  it('names the boss fight the workout won', () => {
    const old = [0, 1, 2].map(i => session('o' + i, addDays(today, -60 - 7 * i), 100, 3))
    const w = session('b', today, 110, 3)
    render({ workouts: [...old, w] }, w)
    expect(host.textContent).toContain('Boss defeated: The shadow of your Box squat')
  })

  it('lets the sensei speak when nothing big happened', () => {
    // A second light session the same day: no record, no level, today's quest already done.
    const a = session('c1', today, 60, 12), w = session('c2', today, 20, 1)
    render({ workouts: [a, w] }, w)
    expect(host.querySelector('.story-fin-lines li.quiet')).not.toBe(null)
  })
})

describe('the record burst', () => {
  it('shows the word over the screen and goes by itself, one at a time', () => {
    vi.useFakeTimers()
    try {
      storyBurst('Record!')
      storyBurst('Record!')
      const all = document.querySelectorAll('.story-burst')
      expect(all.length).toBe(1)
      expect(all[0].getAttribute('role')).toBe('status')
      expect(all[0].textContent).toBe('Record!')
      vi.advanceTimersByTime(BURST_MS + 1)
      expect(document.querySelector('.story-burst')).toBe(null)
    } finally { vi.useRealTimers() }
  })
})
