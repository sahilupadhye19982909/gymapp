// Story mode with the Coach (the `story` job): what goes out for a chapter (brief.ts), how its scene
// is kept on the chapter (scenes.ts), and the ask-and-wait flow (coach-scene.ts). The server side,
// what the Coach may answer, is api/test/coach-story.test.js.
import { describe, it, expect, vi } from 'vitest'
import { storyBrief, BRIEF_RECORDS } from './brief.ts'
import { putScene, sceneOf, MAX_SCENES } from './scenes.ts'
import { askForScene, collectScene, sceneInFlight, storyAnswer } from './coach-scene.ts'
import { storyOf } from './index.ts'
import { addDays } from './facts.ts'
import { cleanStoryBrief } from '../../../../api/coach/core/story.js'

const TODAY = '2026-12-16'
const sets = (w, n) => Array.from({ length: n }, () => ({ w, r: 5, done: true }))
let seq = 0
const session = (d, entries) => ({ id: 'c' + ++seq, d, start: Date.parse(d + 'T10:00:00'), entries, note: 'my knee hurt' })
const custom = [{ id: 'my-squat', n: 'Box squat', custom: true }]

// Steady training, a record now and then: several chapters.
function profile() {
  const workouts = []
  for (let i = 120; i >= 0; i -= 3) workouts.push(session(addDays(TODAY, -i), [{ id: 'my-squat', sets: sets(100 + (120 - i) / 6, 5) }, { id: 'row', sets: sets(60, 4) }]))
  return { unit: 'kg', customEx: custom, workouts, bodyweight: [{ d: TODAY, w: 80 }], coach: { profile: { limitations: 'knee' } } }
}

describe('the brief for one chapter', () => {
  it('carries the chapter’s facts and plain version, and nothing else about the lifter', () => {
    const S = profile()
    const story = storyOf(S, TODAY)
    const ch = story.chapters[1]
    const { brief, sig } = storyBrief(S, story, ch.n)
    expect(brief.chapter).toMatchObject({ n: ch.n, current: false })
    expect(brief.sessions).toBe(ch.sessions)
    expect(brief.base.title).toContain(`Chapter ${ch.n}`)
    expect(brief.base.lines.length).toBeGreaterThan(1)
    expect(brief.bosses).toEqual([])
    expect(brief.previous.title).toContain(`Chapter ${ch.n - 1}`)
    expect(brief.records.length).toBeLessThanOrEqual(BRIEF_RECORDS)
    for (const r of brief.records) { expect(r.exercise).toBe('Box squat'); expect(r.est * 2 % 1).toBe(0) }
    expect(sig).toMatch(new RegExp(`^${ch.n}:d:`))
    const text = JSON.stringify(brief)
    expect(text).not.toMatch(/knee|my-squat|"80"/)
    // The server keeps what the app sends: a brief survives its cleaner whole.
    const clean = cleanStoryBrief(brief)
    expect(clean.records).toEqual(brief.records)
    expect(clean.base).toEqual(brief.base)
  })

  it('the chapter being written carries today’s boss fights, and its fingerprint moves with a session', () => {
    const S = profile()
    const story = storyOf(S, TODAY)
    const now = story.chapters[story.chapters.length - 1]
    const { brief, sig } = storyBrief(S, story, now.n)
    expect(brief.chapter.current).toBe(true)
    expect(brief.bosses.map(b => b.exercise)).toContain('Box squat')
    const more = { ...S, workouts: [...S.workouts, session(TODAY, [{ id: 'row', sets: sets(60, 2) }])] }
    const after = storyBrief(more, storyOf(more, TODAY), now.n)
    expect(after.sig).not.toBe(sig)
    expect(storyBrief(S, story, 999)).toBe(null)
  })
})

describe('scenes kept on the chapter', () => {
  const scene = { title: 'Chapter 2: The Dojo Gate', lines: ['Dawn.', 'The bar bends.'] }
  it('is shown only for the fingerprint it was told from, and keeps the day the story started', () => {
    const s = { story: { since: '2026-11-01' } }
    expect(putScene(s, 2, scene, '2:d:5', 100)).toBe(true)
    expect(s.story.since).toBe('2026-11-01')
    expect(sceneOf(s, 2, '2:d:5')).toMatchObject({ ...scene, sig: '2:d:5', at: 100 })
    expect(sceneOf(s, 2, '2:d:6')).toBe(null)
    expect(sceneOf(s, 2, null).title).toBe(scene.title)
    expect(sceneOf(s, 3, null)).toBe(null)
  })
  it('reads what came back from another device with bounds, and keeps the newest few', () => {
    const s = { story: { scenes: { 1: { title: 'x'.repeat(500), lines: ['a'.repeat(900), 5, '', ...Array(10).fill('b')], sig: 's' }, 2: 'junk', 3: { title: '', lines: ['a'] } } } }
    const one = sceneOf(s, 1, 's')
    expect(one.title.length).toBe(80)
    expect(one.lines.length).toBe(6)
    expect(one.lines[0].length).toBe(400)
    expect(sceneOf(s, 2, null)).toBe(null)
    expect(sceneOf(s, 3, null)).toBe(null)
    expect(putScene(s, 0, scene, 'x')).toBe(false)
    expect(putScene(s, 4, { title: 'T', lines: [] }, 'x')).toBe(false)
    for (let n = 1; n <= MAX_SCENES + 5; n++) putScene(s, n, scene, 'x', n)
    expect(Object.keys(s.story.scenes).length).toBe(MAX_SCENES)
    expect(sceneOf(s, 1, null)).toBe(null)
    expect(sceneOf(s, MAX_SCENES + 5, null)).not.toBe(null)
  })
})

describe('asking the Coach for a chapter', () => {
  const brief = { chapter: { n: 3 } }
  const scene = { title: 'Chapter 3', lines: ['One.', 'Two.'] }
  const noSleep = () => Promise.resolve()

  it('waits for the answer for this chapter, keeps it, and hands the slot back', async () => {
    const replies = [
      { job: { id: 'j1' }, pending: null },
      { job: null, pending: { id: 'other', kind: 'create' } },
      { job: null, pending: { id: 'j1', kind: 'story', ref: { n: 3, sig: 'S' }, scene } },
    ]
    const apply = vi.fn(() => true), resolve = vi.fn(async () => ({}))
    const p = askForScene({ brief, sig: 'S' }, { request: async () => ({ job: { id: 'j1' } }), status: async () => replies.shift(), resolve, apply, sleep: noSleep })
    expect(sceneInFlight(3)).toBe(p)
    expect(await p).toEqual({ ok: true })
    expect(apply).toHaveBeenCalledWith(3, 'S', scene)
    expect(resolve).toHaveBeenCalledWith({ id: 'j1', accepted: ['story'] })
    expect(sceneInFlight(3)).toBe(null)
  })

  it('says why when the job failed, and gives up after the wait', async () => {
    const failed = await askForScene({ brief, sig: 'S' }, {
      request: async () => ({ job: { id: 'j2' } }), status: async () => ({ job: null, pending: null, last: { id: 'j2', outcome: 'failed', errorClass: 'quota' } }),
      resolve: async () => {}, apply: () => true, sleep: noSleep,
    })
    expect(failed).toEqual({ ok: false, errorClass: 'quota', detail: null })
    const slow = await askForScene({ brief, sig: 'S' }, { request: async () => ({}), status: async () => ({ job: { id: 'x' } }), resolve: async () => {}, apply: () => true, sleep: noSleep, maxWait: 0 })
    expect(slow).toEqual({ ok: false, errorClass: 'timeout' })
  })

  it('a scene told for another fingerprint is not taken for this one', () => {
    const p = { id: 'j', kind: 'story', ref: { n: 3, sig: 'old' }, scene }
    expect(storyAnswer(p, 3, 'new')).toBe(null)
    expect(storyAnswer(p, 3, 'old')).toBe(p)
    expect(storyAnswer(p, 4, null)).toBe(null)
    expect(storyAnswer({ ...p, kind: 'formcheck' }, 3, null)).toBe(null)
  })

  it('collects a scene that arrived while nobody waited', async () => {
    const apply = vi.fn(() => true), resolve = vi.fn(async () => ({}))
    expect(await collectScene({ status: async () => ({ pending: { id: 'j9', kind: 'story', ref: { n: 5, sig: 'Z' }, scene } }), resolve, apply })).toBe(5)
    expect(apply).toHaveBeenCalledWith(5, 'Z', scene)
    expect(resolve).toHaveBeenCalledWith({ id: 'j9', accepted: ['story'] })
    expect(await collectScene({ status: async () => ({ pending: { id: 'p', kind: 'review' } }), resolve, apply })).toBe(null)
    expect(await collectScene({ status: async () => { throw new Error('offline') }, resolve, apply })).toBe(null)
  })
})
