// A test page for the pose tracker (docs/FORM_CHECK.md phase 2): pick a video, get landmarks,
// replay with the skeleton over it, see the frames per second, and save the landmarks as a JSON
// fixture. Reachable only on the dev server (/pose-spike.html); the production build has one
// page, index.html.
import { analyseVideo, type Analysis } from './lib/pose/client.ts'
import { BONES } from './lib/pose/skeleton.ts'
import type { PosePresetId } from './lib/pose/assets.ts'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const file = $<HTMLInputElement>('file'), preset = $<HTMLSelectElement>('preset')
const run = $<HTMLButtonElement>('run'), cancel = $<HTMLButtonElement>('cancel'), save = $<HTMLButtonElement>('save')
const bar = $<HTMLProgressElement>('bar'), vid = $<HTMLVideoElement>('vid'), cv = $<HTMLCanvasElement>('cv'), out = $<HTMLPreElement>('out')

let url = '', name = '', result: Analysis | null = null, abort: AbortController | null = null

file.onchange = () => {
  const f = file.files?.[0]
  if (!f) return
  if (url) URL.revokeObjectURL(url)
  name = f.name
  url = URL.createObjectURL(f)
  vid.src = url
  result = null
  save.disabled = true
  vid.onloadedmetadata = () => { run.disabled = false; out.textContent = `${name}: ${vid.videoWidth}x${vid.videoHeight}, ${vid.duration.toFixed(1)} s` }
}

function draw() {
  const ctx = cv.getContext('2d')
  if (!ctx) return
  cv.width = vid.videoWidth; cv.height = vid.videoHeight
  ctx.clearRect(0, 0, cv.width, cv.height)
  if (!result) return
  // The frame whose time is nearest to the playhead.
  const step = result.frames.length > 1 ? (result.frames[1]!.t - result.frames[0]!.t) : 0.05
  const i = Math.min(result.frames.length - 1, Math.max(0, Math.round(vid.currentTime / step)))
  const f = result.frames[i]
  if (!f?.found) return
  const P = (k: number) => [f.lm[k * 4]! * cv.width, f.lm[k * 4 + 1]! * cv.height, f.lm[k * 4 + 3]!] as const
  ctx.lineWidth = Math.max(2, cv.width / 240)
  ctx.strokeStyle = '#2ee6a6'
  for (const [a, b] of BONES) {
    const A = P(a), B = P(b)
    if (A[2] < 0.3 || B[2] < 0.3) continue
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); ctx.stroke()
  }
  ctx.fillStyle = '#ffb020'
  for (let k = 0; k < 33; k++) { const p = P(k); if (p[2] < 0.3) continue; ctx.beginPath(); ctx.arc(p[0], p[1], ctx.lineWidth * 1.4, 0, 7); ctx.fill() }
}
const loop = () => { draw(); vid.requestVideoFrameCallback?.(loop) }
vid.requestVideoFrameCallback?.(loop)
vid.addEventListener('seeked', draw); vid.addEventListener('timeupdate', draw)

run.onclick = async () => {
  abort = new AbortController()
  run.disabled = true; cancel.disabled = false; save.disabled = true
  const before = performance.getEntriesByType('resource').length
  try {
    out.textContent = 'Loading the model...'
    const r = await analyseVideo(vid, {
      preset: preset.value as PosePresetId, base: './pose/', signal: abort.signal,
      onProgress: (d, n) => { bar.max = n; bar.value = d; out.textContent = `Frame ${d}/${n}` }
    })
    result = r
    const found = r.frames.filter(f => f.found).length
    const ms = r.frames.map(f => f.ms).sort((a, b) => a - b)
    const hosts = [...new Set(performance.getEntriesByType('resource').slice(before).map(e => new URL(e.name).origin))]
    out.textContent = [
      `${name}: ${r.width}x${r.height}, ${r.durationSec.toFixed(1)} s, model ${r.model}`,
      `frames analysed: ${r.frames.length} (person found in ${found})`,
      `model load: ${r.loadMs.toFixed(0)} ms`,
      `run: ${r.wallMs.toFixed(0)} ms  ->  ${(r.frames.length / (r.wallMs / 1000)).toFixed(1)} frames/s end to end`,
      `model only: median ${ms[Math.floor(ms.length / 2)]!.toFixed(1)} ms, p95 ${ms[Math.floor(ms.length * 0.95)]!.toFixed(1)} ms per frame`,
      `network origins used during the run: ${hosts.join(', ') || '(none new)'}`
    ].join('\n')
    save.disabled = false
    ;(window as unknown as { __spike: unknown }).__spike = { frames: r.frames.length, found, wallMs: r.wallMs, fps: r.frames.length / (r.wallMs / 1000), hosts, model: r.model }
    vid.currentTime = 0
  } catch (e) {
    out.textContent = (e as Error).name === 'AbortError' ? 'Cancelled.' : 'Failed: ' + ((e as Error).message || e)
    ;(window as unknown as { __spikeError: string }).__spikeError = String((e as Error).message || e)
  } finally { run.disabled = false; cancel.disabled = true }
}
cancel.onclick = () => abort?.abort()

// The fixture format (lib/form/fixtures, phase 3): rounded so a clip stays a few hundred KB.
save.onclick = () => {
  if (!result) return
  const r4 = (x: number) => Math.round(x * 1e4) / 1e4
  const doc = {
    v: 1, source: name, model: result.model, preset: result.preset, width: result.width, height: result.height,
    durationSec: r4(result.durationSec),
    frames: result.frames.map(f => ({
      t: f.t, found: f.found,
      lm: f.found ? Array.from(f.lm, r4) : [], wl: f.found ? Array.from(f.wl, r4) : []
    }))
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(doc)], { type: 'application/json' }))
  a.download = name.replace(/\.[^.]+$/, '') + '.landmarks.json'
  a.click()
}
