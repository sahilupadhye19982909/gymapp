/// <reference lib="webworker" />
// The pose tracker, off the main thread. It owns one PoseLandmarker and answers one frame at a
// time: the page sends an ImageBitmap and the moment it was taken, the worker sends back the 33
// landmarks (image space) and 33 world landmarks (metres, hip-centred) as flat Float32Arrays.
// The bitmap is closed here. Nothing leaves the device: the model and WebAssembly come from our
// own origin (lib/pose/assets.ts) and no frame is kept after it is answered.
import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision'
import { installOfflineGuard } from './offline-guard.ts'
import { modelUrl, wasmUrl, POSE_LANDMARKS, type PoseModel } from './assets.ts'

type In =
  | { type: 'init'; base: string; model: PoseModel }
  | { type: 'frame'; id: number; tMs: number; bitmap: ImageBitmap }
  | { type: 'close' }

let landmarker: PoseLandmarker | null = null
const ctx = self as unknown as DedicatedWorkerGlobalScope

// First, before the library can ask for anything: it carries a usage logger that would phone
// Google (see offline-guard.ts). Refused requests are counted and reported with each result.
const blockedCount = installOfflineGuard(ctx as unknown as Parameters<typeof installOfflineGuard>[0])

const post = (m: unknown, transfer: Transferable[] = []) => ctx.postMessage(m, transfer)

ctx.onmessage = async (e: MessageEvent<In>) => {
  const m = e.data
  try {
    if (m.type === 'init') {
      // A module worker has no importScripts, so the loader is the ES module variant.
      const fileset = await FilesetResolver.forVisionTasks(wasmUrl(m.base), true)
      landmarker = await PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: modelUrl(m.base, m.model), delegate: 'CPU' },
        runningMode: 'VIDEO',
        numPoses: 1
      })
      post({ type: 'ready' })
    } else if (m.type === 'frame') {
      if (!landmarker) throw new Error('not initialised')
      const t0 = performance.now()
      const r = landmarker.detectForVideo(m.bitmap, m.tMs)
      m.bitmap.close()
      const lm = new Float32Array(POSE_LANDMARKS * 4)
      const wl = new Float32Array(POSE_LANDMARKS * 3)
      const p = r.landmarks[0], w = r.worldLandmarks[0]
      if (p && w) {
        for (let i = 0; i < POSE_LANDMARKS; i++) {
          const a = p[i], b = w[i]
          if (!a || !b) continue
          lm.set([a.x, a.y, a.z, a.visibility ?? 0], i * 4)
          wl.set([b.x, b.y, b.z], i * 3)
        }
      }
      post({ type: 'result', id: m.id, found: !!p, lm, wl, ms: performance.now() - t0, blocked: blockedCount() }, [lm.buffer, wl.buffer])
    } else if (m.type === 'close') {
      landmarker?.close()
      landmarker = null
      post({ type: 'closed' })
    }
  } catch (err) {
    post({ type: 'error', id: m.type === 'frame' ? m.id : undefined, message: String((err as Error)?.message || err) })
  }
}
