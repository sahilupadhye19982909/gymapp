// Whether this browser or WebView can run the pose tracker. MediaPipe's WebAssembly needs SIMD,
// which iOS Safari only has from 16.4 and some older Android WebViews lack; Form Check hides
// itself there instead of failing after a download.
const SIMD_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])

export interface Support { ok: boolean; why: 'wasm' | 'simd' | 'worker' | 'bitmap' | null }

export function poseSupport(g: Record<string, unknown> = globalThis as unknown as Record<string, unknown>): Support {
  const wa = g.WebAssembly as { validate?: (b: Uint8Array) => boolean } | undefined
  if (!wa || typeof wa.validate !== 'function') return { ok: false, why: 'wasm' }
  let simd = false
  try { simd = wa.validate(SIMD_PROBE) } catch { simd = false }
  if (!simd) return { ok: false, why: 'simd' }
  if (typeof g.Worker !== 'function') return { ok: false, why: 'worker' }
  if (typeof g.createImageBitmap !== 'function') return { ok: false, why: 'bitmap' }
  return { ok: true, why: null }
}
