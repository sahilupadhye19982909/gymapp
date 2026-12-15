import { describe, it, expect, vi } from 'vitest'
import { runFormCheck, toClip } from './run.js'
import { synthClip, ph } from './test-synth.js'

const clip = synthClip({ sec: 12.5, frame: t => ({ knee: 178, lean: 2, arm: 3, elbow: 172 - 130 * ph(t, 3) }) })
const tracker = vi.fn(async (_video, o) => {
  o.onProgress?.(1, 2)
  return { preset: o.preset, model: 'full', width: clip.width, height: clip.height, durationSec: 12.5, frames: clip.frames.map(f => ({ ...f, lm: Float32Array.from(f.lm), ms: 5 })), loadMs: 300, wallMs: 2000 }
})

describe('runFormCheck', () => {
  it('hands the tracker the video and the settings, and scores what comes back', async () => {
    const progress = vi.fn()
    const r = await runFormCheck({ video: {}, preset: 'faster', pattern: 'arm', heightCm: 175, base: './pose/', onProgress: progress, analyseVideo: tracker, now: 99 })
    expect(tracker).toHaveBeenCalledWith({}, expect.objectContaining({ preset: 'faster', base: './pose/' }))
    expect(progress).toHaveBeenCalledWith(1, 2)
    expect(r.result.ok).toBe(true)
    expect(r.result.record.at).toBe(99)
    expect(r.result.record.reps.length).toBe(4)
    expect(r.timing.fps).toBeGreaterThan(100)
    expect(r.analysis.frames.length).toBe(clip.frames.length)
  })
  it('passes a failure of the tracker on', async () => {
    await expect(runFormCheck({ video: {}, preset: 'best', pattern: 'arm', heightCm: null, base: '', analyseVideo: async () => { throw new Error('boom') } })).rejects.toThrow('boom')
  })
  it('builds a clip from typed arrays without copying them out of shape', () => {
    const c = toClip({ width: 10, height: 20, model: 'lite', frames: [{ t: 0, found: true, lm: new Float32Array(132), ms: 1 }] })
    expect(c).toMatchObject({ width: 10, height: 20, model: 'lite' })
    expect(c.frames[0].lm).toHaveLength(132)
    expect(c.frames[0].ms).toBeUndefined()
  })
})
