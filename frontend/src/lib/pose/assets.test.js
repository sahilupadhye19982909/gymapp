import { describe, it, expect } from 'vitest'
import { PRESETS, frameTimes, analysisSize, modelUrl, wasmUrl, MAX_CLIP_SEC, MAX_EDGE_PX } from './assets.ts'
import { BONES } from './skeleton.ts'

describe('presets', () => {
  it('Best is the full model, Faster the lite one on a coarser grid', () => {
    expect(PRESETS.best.model).toBe('full')
    expect(PRESETS.faster.model).toBe('lite')
    expect(PRESETS.faster.maxFps).toBeLessThan(PRESETS.best.maxFps)
  })
})

describe('asset urls', () => {
  it('stay under the folder given, never an absolute host', () => {
    expect(modelUrl('/pose/', 'lite')).toBe('/pose/pose_landmarker_lite.task')
    expect(modelUrl('./pose/', 'full')).toBe('./pose/pose_landmarker_full.task')
    expect(wasmUrl('/pose/')).toBe('/pose/wasm')
  })
})

describe('frameTimes', () => {
  it('lays an even grid from zero', () => {
    expect(frameTimes(1, 4)).toEqual([0, 0.25, 0.5, 0.75])
  })
  it('stops short of the end, where seeking shows nothing', () => {
    const t = frameTimes(2, 15)
    expect(t[t.length - 1]).toBeLessThan(2)
    expect(t.length).toBe(30)
  })
  it('caps a long clip', () => {
    const t = frameTimes(600, 10)
    expect(t[t.length - 1]).toBeLessThan(MAX_CLIP_SEC)
    expect(t.length).toBe(MAX_CLIP_SEC * 10)
  })
  it('gives nothing for a bad duration or rate', () => {
    expect(frameTimes(0, 30)).toEqual([])
    expect(frameTimes(NaN, 30)).toEqual([])
    expect(frameTimes(5, 0)).toEqual([])
    expect(frameTimes(Infinity, 30)).toEqual([])
  })
})

describe('analysisSize', () => {
  it('scales the long edge down and keeps the ratio', () => {
    expect(analysisSize(1920, 1080)).toEqual({ w: MAX_EDGE_PX, h: 360 })
    expect(analysisSize(1080, 1920)).toEqual({ w: 360, h: MAX_EDGE_PX })
  })
  it('never enlarges', () => {
    expect(analysisSize(320, 240)).toEqual({ w: 320, h: 240 })
  })
  it('is empty for nonsense', () => {
    expect(analysisSize(0, 100)).toEqual({ w: 0, h: 0 })
  })
})

describe('skeleton', () => {
  it('only joins landmarks that exist', () => {
    for (const [a, b] of BONES) { expect(a).toBeLessThan(33); expect(b).toBeLessThan(33); expect(a).not.toBe(b) }
  })
})
