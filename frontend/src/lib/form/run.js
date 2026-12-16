// One form check, from a video to a result. The tracker is passed in (lib/pose/client.ts in the
// app, a stub in tests) so this stays testable without a browser, and so the worker and its
// WebAssembly are only loaded when someone actually films a set.
import { analyse } from './engine.ts'

/** The clip the analysis reads, from what the tracker returned. */
export const toClip = a => ({
  width: a.width, height: a.height, model: a.model,
  frames: a.frames.map(f => ({ t: f.t, found: f.found, lm: f.lm, ...(f.wl ? { wl: f.wl } : {}) }))
})

/**
 * @param {{ video: HTMLVideoElement, preset: 'best'|'faster', pattern: string, heightCm: number|null,
 *           base: string, onProgress?: Function, signal?: AbortSignal, analyseVideo: Function, now?: number,
 *           limits?: object }} o   `limits`: the person's tune for the pattern (limits.ts limitsOf)
 * @returns the engine's result plus `analysis` (the frames, for the replay) and the timings.
 */
export async function runFormCheck(o) {
  const a = await o.analyseVideo(o.video, { preset: o.preset, base: o.base, onProgress: o.onProgress, signal: o.signal })
  const result = analyse({ clip: toClip(a), pattern: o.pattern, heightCm: o.heightCm, at: o.now ?? Date.now(), limits: o.limits })
  return { result, analysis: a, timing: { loadMs: a.loadMs, wallMs: a.wallMs, fps: a.wallMs > 0 ? a.frames.length / (a.wallMs / 1000) : 0 } }
}

/** A video element for `file`, ready to be read frame by frame. Resolves with { video, url }; the
 *  caller revokes the url. Rejects with 'unreadable' when the browser cannot decode it. */
export function loadVideo(file, doc = document, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const video = doc.createElement('video')
    video.muted = true
    video.playsInline = true
    video.preload = 'auto'
    const fail = () => { URL.revokeObjectURL(url); reject(new Error('unreadable')) }
    const timer = setTimeout(fail, timeoutMs)
    video.onloadedmetadata = () => {
      clearTimeout(timer)
      if (!(video.duration > 0) || !video.videoWidth) fail()
      else resolve({ video, url })
    }
    video.onerror = () => { clearTimeout(timer); fail() }
    video.src = url
  })
}
