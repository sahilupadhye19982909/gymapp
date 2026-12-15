// Turning a rep's series into one number, and the number into pass, warn or fail.
import type { Check, Level } from './types.ts'

/** Pass, warn or fail for a measured value against a check's thresholds. */
export function levelOf(c: Pick<Check, 'op' | 'warn' | 'fail'>, v: number): Level {
  if (c.op === '<=') return v <= c.warn ? 0 : v <= c.fail ? 1 : 2
  return v >= c.warn ? 0 : v >= c.fail ? 1 : 2
}
export const PENALTY: Record<Level, number> = { 0: 0, 1: 0.5, 2: 1 }

/** The value of a check over frames i0..i1 of a series, or null when nothing was measured. */
export function aggregate(a: number[], i0: number, i1: number, agg: Check['agg'], iMid?: number): number | null {
  if (agg === 'work') { const x = a[iMid ?? Math.round((i0 + i1) / 2)] as number; return Number.isNaN(x) ? null : x }
  const v: number[] = []
  for (let i = i0; i <= i1; i++) { const x = a[i] as number; if (!Number.isNaN(x)) v.push(x) }
  if (!v.length) return null
  switch (agg) {
    case 'min': return Math.min(...v)
    case 'max': return Math.max(...v)
    case 'range': return Math.max(...v) - Math.min(...v)
    case 'mean': return v.reduce((s, x) => s + x, 0) / v.length
    case 'first': return v[0] as number
    case 'last': return v[v.length - 1] as number
    case 'absmax': return Math.max(...v.map(Math.abs))
  }
}

