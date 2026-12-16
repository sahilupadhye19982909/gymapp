// The clip with the skeleton drawn over it, kept in memory only while the results are open.
// Picking a rep plays just that rep, looping. The canvas takes the video's own size, so the bones
// line up whatever the screen does with the video.
import { useEffect, useRef } from 'react'
import { drawSkeleton } from '../../lib/pose/draw.ts'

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
      drawSkeleton(g, f.lm, w, h)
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
