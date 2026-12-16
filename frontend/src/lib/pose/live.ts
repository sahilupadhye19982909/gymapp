// Tracking from the live camera (the live coach). The camera plays into a <video>; each new frame
// that arrives while the tracker is free is shrunk, handed to the pose worker, and its landmarks
// come back through `onFrame`. A frame that arrives while the tracker is still busy is dropped, so
// a slow device runs at its own pace instead of falling behind the camera. Nothing is recorded:
// the frame is closed in the worker once it has been read.
import { createPoseClient, type PoseFrame } from './client.ts'
import { analysisSize, type PoseModel } from './assets.ts'
import { noteSpeed, runSpeed } from './device-speed.ts'

export interface LiveTracker {
  stop(): Promise<void>
  delegate: 'GPU' | 'CPU'
  model: PoseModel
  /** Frames tracked per second over the last couple of seconds. */
  fps(): number
}

type VideoWithCallback = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (h: number) => void }

/** Starts tracking `video` (already playing the camera). `onFrame` gets each result; `t` is seconds
 *  since tracking started and always rises. */
export async function startLiveTracking(o: {
  video: HTMLVideoElement
  base: string
  model: PoseModel
  onFrame: (f: PoseFrame) => void
  onError?: (e: Error) => void
}): Promise<LiveTracker> {
  const client = await createPoseClient({ base: o.base, model: o.model })
  const v = o.video as VideoWithCallback
  const t0 = performance.now()
  let lastMs = -1
  let busy = false, stopped = false, handle = 0
  const ms: number[] = []
  const done: number[] = []

  const tick = async () => {
    if (stopped) return
    schedule()
    if (busy || v.readyState < 2 || !v.videoWidth) return
    busy = true
    try {
      const size = analysisSize(v.videoWidth, v.videoHeight)
      const bmp = await createImageBitmap(v, { resizeWidth: size.w, resizeHeight: size.h, resizeQuality: 'low' })
      // The tracker wants a strictly rising time in ms.
      const now = Math.max(lastMs + 1, Math.round(performance.now() - t0))
      lastMs = now
      const r = await client.detect(bmp, now / 1000)
      if (stopped) return
      ms.push(r.ms)
      done.push(performance.now())
      while (done.length && (done[0] as number) < performance.now() - 2000) done.shift()
      o.onFrame({ t: now / 1000, ...r })
    } catch (e) {
      if (!stopped) o.onError?.(e as Error)
    } finally {
      busy = false
    }
  }
  const schedule = () => {
    if (stopped) return
    if (typeof v.requestVideoFrameCallback === 'function') handle = v.requestVideoFrameCallback(() => { void tick() })
    else handle = requestAnimationFrame(() => { void tick() }) as unknown as number
  }
  schedule()

  return {
    delegate: client.delegate,
    model: o.model,
    fps: () => (done.length > 1 ? (done.length - 1) / (((done[done.length - 1] as number) - (done[0] as number)) / 1000 || 1) : 0),
    async stop() {
      if (stopped) return
      stopped = true
      if (typeof v.cancelVideoFrameCallback === 'function') v.cancelVideoFrameCallback(handle)
      else cancelAnimationFrame(handle)
      const s = runSpeed(ms, 5)
      if (s != null) noteSpeed(o.model, s)
      await client.close()
    }
  }
}
