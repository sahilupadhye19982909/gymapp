// Where the pose model and its WebAssembly files live, and how a run samples a video.
//
// Form Check (docs/FORM_CHECK.md) tracks the body on the device with MediaPipe's PoseLandmarker.
// Everything it needs is served from our own origin (scripts/fetch-pose-assets.mjs puts it in
// public/pose/), never from a CDN, so a self-hosted install works offline and nothing is asked of
// a third party. Pure: no imports, so the worker, the page and the tests can all use it.

export type PoseModel = 'full' | 'lite'
export type PosePresetId = 'best' | 'faster'

export interface PosePreset {
  id: PosePresetId
  model: PoseModel
  /** The most frames per second of video that are analysed. */
  maxFps: number
}

/** "Best" uses the full model on a 30 fps grid, "Faster" the lite model on 15 fps. A browser does
 *  not say a video's frame rate, so "every frame" is a seek grid capped at 30 fps. That is more
 *  than rep and phase detection needs, and it is deterministic where playback is not. */
export const PRESETS: Record<PosePresetId, PosePreset> = {
  best: { id: 'best', model: 'full', maxFps: 30 },
  faster: { id: 'faster', model: 'lite', maxFps: 15 }
}

export const POSE_LANDMARKS = 33
/** Longest clip analysed, in seconds. A set is 20 to 60 seconds; this keeps memory bounded. */
export const MAX_CLIP_SEC = 90
/** Frames are scaled to this many pixels on the long edge before the model sees them. */
export const MAX_EDGE_PX = 640

export const MODEL_FILE: Record<PoseModel, string> = {
  full: 'pose_landmarker_full.task',
  lite: 'pose_landmarker_lite.task'
}

/** `base` is the folder the assets are served from, with a trailing slash ('/pose/'). */
export const modelUrl = (base: string, model: PoseModel): string => base + MODEL_FILE[model]
export const wasmUrl = (base: string): string => base + 'wasm'

/** The moments (seconds) of a clip to analyse: an even grid at `maxFps`, none past `MAX_CLIP_SEC`.
 *  The last moment stays a little inside the clip, because seeking to the very end shows nothing. */
export function frameTimes(durationSec: number, maxFps: number): number[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !(maxFps > 0)) return []
  const len = Math.min(durationSec, MAX_CLIP_SEC)
  const step = 1 / maxFps
  const out: number[] = []
  for (let t = 0; t < len - 1e-6; t += step) out.push(Math.round(t * 1e4) / 1e4)
  return out
}

/** The size a frame is analysed at: the long edge capped at MAX_EDGE_PX, never enlarged. */
export function analysisSize(w: number, h: number): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: 0, h: 0 }
  const k = Math.min(1, MAX_EDGE_PX / Math.max(w, h))
  return { w: Math.round(w * k), h: Math.round(h * k) }
}
