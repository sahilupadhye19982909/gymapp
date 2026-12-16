// How fast this device runs the pose tracker, kept on the device (never synced: a phone and a
// laptop on the same profile are not the same speed), and what that means for the model to use.
//
// Every run reports the median time the model took per frame; it is folded into a running
// average per model. "Auto" then picks the full model where it keeps up and the lite one where it
// does not, for a recorded clip (where speed only costs waiting) and for the live coach (where a
// slow model means missed frames). Whether the GPU worked is remembered too, so a device where
// the GPU delegate failed once goes straight to the CPU next time.
import type { PoseModel, PosePresetId } from './assets.ts'

export const SPEED_KEY = 'og_pose_speed'

export interface ModelSpeed { ms: number; runs: number }
export interface DeviceSpeed {
  full?: ModelSpeed
  lite?: ModelSpeed
  /** true: the GPU delegate worked here; false: it failed and the CPU is used; absent: not tried. */
  gpu?: boolean
}

/** A full-model frame slower than this makes a recorded clip take too long: Auto picks lite. */
export const CLIP_FULL_MAX_MS = 110
/** The live coach wants about 12 frames a second or more: the model has this long per frame. */
export const LIVE_FULL_MAX_MS = 55
/** Below this the lite model is too slow even for live: the coach still runs, at a lower rate. */
export const LIVE_MIN_FPS = 6

type Store = Pick<Storage, 'getItem' | 'setItem'>
const store = (): Store | null => { try { return globalThis.localStorage ?? null } catch { return null } }

const okSpeed = (v: unknown): v is ModelSpeed => !!v && typeof v === 'object' &&
  Number.isFinite((v as ModelSpeed).ms) && (v as ModelSpeed).ms > 0 && Number.isFinite((v as ModelSpeed).runs) && (v as ModelSpeed).runs >= 1

export function readSpeed(s: Store | null = store()): DeviceSpeed {
  try {
    const raw = JSON.parse(s?.getItem(SPEED_KEY) || 'null')
    if (!raw || typeof raw !== 'object') return {}
    const out: DeviceSpeed = {}
    if (okSpeed(raw.full)) out.full = { ms: raw.full.ms, runs: raw.full.runs }
    if (okSpeed(raw.lite)) out.lite = { ms: raw.lite.ms, runs: raw.lite.runs }
    if (typeof raw.gpu === 'boolean') out.gpu = raw.gpu
    return out
  } catch { return {} }
}

const write = (v: DeviceSpeed, s: Store | null) => { try { s?.setItem(SPEED_KEY, JSON.stringify(v)) } catch { /* private mode: nothing kept */ } }

/** Folds one run's median ms per frame into the model's average (recent runs weigh more). */
export function noteSpeed(model: PoseModel, msPerFrame: number, s: Store | null = store()): DeviceSpeed {
  const cur = readSpeed(s)
  if (!(Number.isFinite(msPerFrame) && msPerFrame > 0)) return cur
  const was = cur[model]
  const runs = Math.min(10, (was?.runs ?? 0) + 1)
  const k = was ? 0.4 : 1
  cur[model] = { ms: Math.round(((was ? was.ms * (1 - k) : 0) + msPerFrame * k) * 10) / 10, runs }
  write(cur, s)
  return cur
}

/** Remembers whether the GPU delegate started. */
export function noteGpu(ok: boolean, s: Store | null = store()): DeviceSpeed {
  const cur = readSpeed(s)
  cur.gpu = ok
  write(cur, s)
  return cur
}

/** Whether to try the GPU: yes unless it failed here before. */
export const tryGpu = (speed: DeviceSpeed) => speed.gpu !== false

/** The preset Auto stands for on a recorded clip: Best until the device proves too slow. */
export function autoClipPreset(speed: DeviceSpeed): PosePresetId {
  return speed.full && speed.full.ms > CLIP_FULL_MAX_MS ? 'faster' : 'best'
}

/** The model for the live coach: full where it keeps up, lite otherwise; unknown starts on lite
 *  (the safe guess for a phone), and a first run measures it. */
export function liveModel(speed: DeviceSpeed): PoseModel {
  if (speed.full) return speed.full.ms <= LIVE_FULL_MAX_MS ? 'full' : 'lite'
  if (speed.lite && speed.lite.ms <= LIVE_FULL_MAX_MS / 2.2) return 'full'
  return 'lite'
}

/** The median of a run's per-frame times, ignoring the first few (the model warms up). */
export function runSpeed(ms: number[], warmup = 3): number | null {
  const a = ms.slice(Math.min(warmup, Math.max(0, ms.length - 3))).filter(x => Number.isFinite(x) && x > 0).sort((p, q) => p - q)
  if (!a.length) return null
  const m = a.length >> 1
  return a.length % 2 ? a[m] as number : ((a[m - 1] as number) + (a[m] as number)) / 2
}
