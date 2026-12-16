// The page's side of the pose worker: a small promise API, and `analyseVideo`, which walks a
// video on a fixed time grid (lib/pose/assets.ts frameTimes), grabs each frame and gets its
// landmarks. Seeking frame by frame is slower than playing the clip but gives every sample the
// same spacing and works the same for a local file in a browser tab and in the app WebViews.
import { PRESETS, frameTimes, analysisSize, type PosePresetId, type PoseModel } from './assets.ts'
import { readSpeed, noteGpu, noteSpeed, tryGpu, runSpeed } from './device-speed.ts'
import { signatureOf, StillGate, isBlank, type Signature } from './frame-signature.ts'

export interface PoseFrame {
  /** Seconds into the clip. */
  t: number
  /** False when no person was found; the arrays are zeros then. */
  found: boolean
  /** 33 × (x, y, z, visibility): x and y are 0 to 1 across the frame. */
  lm: Float32Array
  /** 33 × (x, y, z) in metres, centred on the hips. */
  wl: Float32Array
  /** Time the model took for this frame, ms. */
  ms: number
}

export interface PoseClient {
  detect(bitmap: ImageBitmap, tSec: number): Promise<Omit<PoseFrame, 't'>>
  close(): Promise<void>
  /** What the model runs on: the GPU, or the CPU (also after the GPU failed to start). */
  delegate: 'GPU' | 'CPU'
  model: PoseModel
}

/** Starts a tracker. `base` is where the pose assets are served from ('./pose/'). The GPU is tried
 *  unless it failed on this device before (device-speed.ts); the outcome is remembered. */
export function createPoseClient(opts: { base: string; model: PoseModel; gpu?: boolean }): Promise<PoseClient> {
  const wantGpu = opts.gpu ?? tryGpu(readSpeed())
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  let next = 1
  const waiting = new Map<number, { ok: (v: Omit<PoseFrame, 't'>) => void; no: (e: Error) => void }>()
  let onReady: { ok: (delegate: 'GPU' | 'CPU') => void; no: (e: Error) => void } | null = null
  let onClosed: (() => void) | null = null
  let dead: Error | null = null

  const fail = (e: Error) => {
    dead = e
    onReady?.no(e)
    for (const w of waiting.values()) w.no(e)
    waiting.clear()
  }
  worker.onerror = e => fail(new Error(e.message || 'the pose worker crashed'))
  worker.onmessage = e => {
    const m = e.data
    if (m.type === 'ready') {
      if (wantGpu) noteGpu(m.delegate === 'GPU')
      onReady?.ok(m.delegate === 'GPU' ? 'GPU' : 'CPU')
    }
    else if (m.type === 'closed') onClosed?.()
    else if (m.type === 'result') {
      waiting.get(m.id)?.ok({ found: m.found, lm: m.lm, wl: m.wl, ms: m.ms })
      waiting.delete(m.id)
    } else if (m.type === 'error') {
      const err = new Error(m.message)
      if (m.id != null) { waiting.get(m.id)?.no(err); waiting.delete(m.id) } else fail(err)
    }
  }

  return new Promise((resolve, reject) => {
    onReady = {
      ok: delegate => resolve({
        delegate, model: opts.model,
        detect(bitmap, tSec) {
          if (dead) { bitmap.close(); return Promise.reject(dead) }
          const id = next++
          return new Promise((ok, no) => {
            waiting.set(id, { ok, no })
            // The tracker wants a strictly rising time in ms; the grid is already that.
            worker.postMessage({ type: 'frame', id, tMs: Math.round(tSec * 1000), bitmap }, [bitmap])
          })
        },
        close() {
          return new Promise<void>(done => {
            onClosed = () => { worker.terminate(); done() }
            worker.postMessage({ type: 'close' })
            setTimeout(() => { worker.terminate(); done() }, 1500)
          })
        }
      }),
      no: reject
    }
    // The worker lives under assets/, so it is given the folder as an absolute URL.
    worker.postMessage({ type: 'init', base: new URL(opts.base, document.baseURI).href, model: opts.model, gpu: wantGpu })
  })
}

export interface AnalyseOptions {
  preset: PosePresetId
  base: string
  onProgress?: (done: number, total: number) => void
  signal?: AbortSignal
}
export interface Analysis {
  preset: PosePresetId
  model: PoseModel
  width: number
  height: number
  durationSec: number
  frames: PoseFrame[]
  /** Wall-clock time of the whole run, ms (model start-up excluded). */
  wallMs: number
  loadMs: number
  /** What the model ran on, and how many still frames reused the landmarks before them. */
  delegate: 'GPU' | 'CPU'
  skipped: number
}

const seek = (v: HTMLVideoElement, t: number) => new Promise<void>((ok, no) => {
  const done = () => { v.removeEventListener('seeked', done); v.removeEventListener('error', bad); ok() }
  const bad = () => { v.removeEventListener('seeked', done); v.removeEventListener('error', bad); no(new Error('could not read the video')) }
  v.addEventListener('seeked', done)
  v.addEventListener('error', bad)
  v.currentTime = t
})

/** How many of the first frames must look blank before a clip is called undecodable. */
export const BLANK_FRAMES = 6

/** Runs the tracker over `video` (already loaded, metadata known). Throws Error('undecodable')
 *  when the first frames all come out blank (a codec the WebView cannot play, frame-signature.ts). */
export async function analyseVideo(video: HTMLVideoElement, opts: AnalyseOptions): Promise<Analysis> {
  const preset = PRESETS[opts.preset]
  const times = frameTimes(video.duration, preset.maxFps)
  const size = analysisSize(video.videoWidth, video.videoHeight)
  if (!times.length || !size.w) throw new Error('empty video')
  const l0 = performance.now()
  const client = await createPoseClient({ base: opts.base, model: preset.model })
  const loadMs = performance.now() - l0
  const frames: PoseFrame[] = []
  const gate = new StillGate()
  let blank = 0
  const t0 = performance.now()
  try {
    for (let i = 0; i < times.length; i++) {
      if (opts.signal?.aborted) throw new DOMException('cancelled', 'AbortError')
      const t = times[i] as number
      await seek(video, t)
      const bmp = await createImageBitmap(video, { resizeWidth: size.w, resizeHeight: size.h, resizeQuality: 'medium' })
      const sig: Signature | null = signatureOf(bmp)
      if (i < BLANK_FRAMES && isBlank(sig)) {
        blank++
        if (blank >= Math.min(BLANK_FRAMES, times.length)) { bmp.close(); throw new Error('undecodable') }
      }
      const prev = frames[frames.length - 1]
      if (prev && !gate.look(sig, prev.found)) {
        // Almost the same picture as the last one looked at: its landmarks, at this moment.
        bmp.close()
        frames.push({ t, found: prev.found, lm: prev.lm, wl: prev.wl, ms: 0 })
      } else {
        if (!prev) gate.look(sig, false)
        const r = await client.detect(bmp, t)
        frames.push({ t, ...r })
      }
      opts.onProgress?.(i + 1, times.length)
    }
  } finally {
    await client.close()
  }
  const speed = runSpeed(frames.filter(f => f.ms > 0).map(f => f.ms))
  if (speed != null) noteSpeed(preset.model, speed)
  return {
    preset: preset.id, model: preset.model, width: video.videoWidth, height: video.videoHeight,
    durationSec: video.duration, frames, wallMs: performance.now() - t0, loadMs,
    delegate: client.delegate, skipped: gate.skipped
  }
}
