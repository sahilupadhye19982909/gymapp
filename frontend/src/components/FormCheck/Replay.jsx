// The clip with the skeleton drawn over it, kept in memory only while the results are open.
// Picking a rep plays just that rep, looping. The canvas takes the video's own size, so the bones
// line up whatever the screen does with the video.
import { useEffect, useRef } from 'react'
import { BONES } from '../../lib/pose/skeleton.ts'

/** The landmark frame nearest to `time`, by binary search on the (sorted) frame times. */
export function nearestFrame(times, time) {
  let lo = 0, hi = times.length - 1
  if (hi < 0) return -1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (times[mid] < time) lo = mid + 1; else hi = mid
  }
  return lo > 0 && Math.abs(times[lo - 1] - time) <= Math.abs(times[lo] - time) ? lo - 1 : lo
}

export default function Replay({ url, frames, loop, onTime, label }) {
  const vid = useRef(null)
  const cv = useRef(null)
  const times = useRef([])
  times.current = frames.map(f => f.t)

  useEffect(() => {
    const v = vid.current, c = cv.current
    if (!v || !c) return undefined
    let raf = 0
    const draw = () => {
      raf = requestAnimationFrame(draw)
      if (loop && !v.paused && v.currentTime >= loop[1]) v.currentTime = loop[0]
      onTime?.(v.currentTime)
      const w = v.videoWidth, h = v.videoHeight
      if (!w) return
      if (c.width !== w) { c.width = w; c.height = h }
      const g = c.getContext('2d')
      g.clearRect(0, 0, w, h)
      const i = nearestFrame(times.current, v.currentTime)
      const f = frames[i]
      if (!f || !f.found) return
      const P = k => [f.lm[k * 4] * w, f.lm[k * 4 + 1] * h, f.lm[k * 4 + 3]]
      g.lineWidth = Math.max(2, w / 220)
      g.strokeStyle = '#2ee6a6'
      g.lineCap = 'round'
      for (const [a, b] of BONES) {
        const A = P(a), B = P(b)
        if (A[2] < 0.3 || B[2] < 0.3) continue
        g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.stroke()
      }
      g.fillStyle = '#ffb020'
      for (let k = 11; k < 33; k++) { const p = P(k); if (p[2] < 0.3) continue; g.beginPath(); g.arc(p[0], p[1], g.lineWidth * 1.3, 0, 7); g.fill() }
    }
    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [frames, loop, onTime])

  // Jump to the start of the rep that was picked, and play it.
  useEffect(() => {
    const v = vid.current
    if (!v || !loop) return
    v.currentTime = loop[0]
    v.play?.().catch(() => {})
  }, [loop?.[0], loop?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="fc-stage">
    <video ref={vid} src={url} muted playsInline loop={!loop} controls autoPlay aria-label={label} />
    <canvas ref={cv} aria-hidden="true" />
  </div>
}
