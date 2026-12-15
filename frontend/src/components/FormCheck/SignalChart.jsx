// The main signal of the set (an elbow or knee angle over time) with each rep shaded and a
// playhead. Drawn from the full series while the clip is in memory, or from the 48 points kept
// with the record afterwards (one rep).
export default function SignalChart({ times, values, reps, active, head, label }) {
  const W = 300, H = 84, pad = 4
  const ok = values.filter(v => Number.isFinite(v))
  if (ok.length < 2) return null
  const lo = Math.min(...ok), hi = Math.max(...ok), t0 = times[0], span = Math.max(1e-6, times[times.length - 1] - t0)
  const x = t => pad + ((t - t0) / span) * (W - 2 * pad)
  const y = v => H - pad - ((v - lo) / Math.max(1e-6, hi - lo)) * (H - 2 * pad)
  let d = '', pen = false
  values.forEach((v, i) => {
    if (!Number.isFinite(v)) { pen = false; return }
    d += (pen ? 'L' : 'M') + x(times[i]).toFixed(1) + ' ' + y(v).toFixed(1)
    pen = true
  })
  return <svg className="fc-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label}>
    {reps.map((r, i) => <rect key={i} className={'rep' + (active === i ? ' on' : '')} x={x(r.t0)} y={0} width={Math.max(1, x(r.t1) - x(r.t0))} height={H} />)}
    <path className="line" d={d} />
    {head != null && head >= t0 && <line className="head" x1={x(head)} x2={x(head)} y1={0} y2={H} />}
  </svg>
}
