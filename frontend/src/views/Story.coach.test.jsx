// @vitest-environment happy-dom
// Story mode with the Coach set up (views/Story.jsx ChapterBody): each chapter offers to be told by
// the Coach, saying what is sent; the scene that comes back is shown on its chapter, with a way
// back to the plain version; and none of it shows without a Coach.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import { addDays } from '../lib/story/facts.ts'
import { todayISO } from '../lib/format.ts'

const nav = vi.fn()
vi.mock('react-router-dom', () => ({ useNavigate: () => nav }))
const gate = { ok: true, known: true }
vi.mock('../lib/use-coach-gate.js', () => ({ useCoachGate: () => gate }))
const api = vi.hoisted(() => ({ requestStory: vi.fn(), coachStatus: vi.fn(), resolvePending: vi.fn() }))
vi.mock('../lib/coach-api.js', () => ({
  ...api, jobErrorText: c => 'error ' + c, isDeclined: e => e?.code === 'declined',
}))
const Story = (await import('./Story.jsx')).default

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  gate.ok = true
  api.requestStory.mockReset(); api.coachStatus.mockReset(); api.resolvePending.mockReset()
  api.coachStatus.mockResolvedValue({ job: null, pending: null })
  api.resolvePending.mockResolvedValue({ ok: true })
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const today = todayISO()
const sets = (w, n) => Array.from({ length: n }, () => ({ w, r: 5, done: true }))
const workouts = Array.from({ length: 12 }, (_, i) => ({ id: 'w' + i, d: addDays(today, -3 * (12 - i)), start: 1, entries: [{ id: 'my-squat', sets: sets(80 + i, 6) }] }))
const mount = async extra => {
  useStore.setState(s => ({ S: { ...s.S, unit: 'kg', modules: { story: true }, customEx: [{ id: 'my-squat', n: 'Box squat', custom: true }], keyLifts: undefined, workouts, story: { since: addDays(today, -5) }, ...extra }, user: null }))
  await act(async () => root.render(<Story />))
}
const current = () => host.querySelector('.story-panel:has(.story-ch-t)') || [...host.querySelectorAll('.story-panel')].find(p => p.querySelector('.story-ch-t'))
const button = (el, label) => [...el.querySelectorAll('button')].find(b => b.textContent.includes(label))

describe('a chapter told by the Coach', () => {
  it('offers to tell the chapter, saying what goes out, and shows the scene that comes back', async () => {
    let asked = null
    api.requestStory.mockImplementation(async (brief, sig) => { asked = { brief, sig }; return { job: { id: 'j1' } } })
    await mount()
    const panel = current()
    expect(panel.textContent).toContain('Sends this chapter’s numbers and exercise names to your Coach’s AI provider. Nothing else.')
    api.coachStatus.mockImplementation(async () => ({ job: null, pending: { id: 'j1', kind: 'story', ref: { n: asked.brief.chapter.n, sig: asked.sig }, scene: { title: 'The rookie climbs', lines: ['Dawn in the dojo.', 'You came back again.'] } } }))
    vi.useFakeTimers()
    try {
      await act(async () => { button(panel, 'Have the Coach tell this chapter').click() })
      expect(button(current(), 'Asking the Coach…').disabled).toBe(true)
      await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    } finally { vi.useRealTimers() }
    expect(asked.brief.base.lines.length).toBeGreaterThan(0)
    expect(JSON.stringify(asked.brief)).toContain('Box squat')
    expect(api.resolvePending).toHaveBeenCalledWith({ id: 'j1', accepted: ['story'] })
    const scenes = useStore.getState().S.story.scenes
    expect(scenes[String(asked.brief.chapter.n)].sig).toBe(asked.sig)
    expect(useStore.getState().S.story.since).toBe(addDays(today, -5))
    const p = current()
    expect(p.textContent).toContain('Told by your Coach')
    expect(p.textContent).toContain('The rookie climbs')
    expect(p.textContent).toContain('Dawn in the dojo.')
    await act(async () => { button(p, 'Show the plain version').click() })
    expect(current().textContent).not.toContain('Dawn in the dojo.')
    expect(current().textContent).toContain('This chapter is still being written.')
    await act(async () => { button(current(), 'Show the Coach’s version').click() })
    expect(current().textContent).toContain('Dawn in the dojo.')
  })

  it('a scene told before the chapter changed is not shown as if it were current', async () => {
    await mount({ story: { since: addDays(today, -5), scenes: { 1: { title: 'Old', lines: ['Stale scene.', 'Gone.'], sig: '1:c:1:6:0::0', at: 1 } } } })
    expect(host.textContent).not.toContain('Stale scene.')
  })

  it('says why when the Coach could not tell it', async () => {
    api.requestStory.mockRejectedValue(Object.assign(new Error('x'), { data: { code: 'cap' } }))
    await mount()
    await act(async () => { button(current(), 'Have the Coach tell this chapter').click() })
    expect(current().querySelector('[role=alert]').textContent).toBe('error cap')
  })

  it('without a Coach there is nothing to ask', async () => {
    gate.ok = false
    await mount()
    expect(host.textContent).not.toContain('Have the Coach tell this chapter')
    expect(api.coachStatus).not.toHaveBeenCalled()
  })
})
