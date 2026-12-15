import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'

const dir = dirname(fileURLToPath(import.meta.url))
const files = readdirSync(dir).filter(f => f.endsWith('.landmarks.json'))
const load = f => JSON.parse(readFileSync(join(dir, f), 'utf8'))

describe('landmark fixtures', () => {
  it('has at least one', () => expect(files.length).toBeGreaterThan(0))
  for (const f of files) {
    it(`${f} has the documented shape`, () => {
      const d = load(f)
      expect(d.v).toBe(1)
      expect(['full', 'lite']).toContain(d.model)
      expect(d.frames.length).toBeGreaterThan(10)
      let prev = -1
      for (const fr of d.frames) {
        expect(fr.t).toBeGreaterThan(prev); prev = fr.t
        if (fr.found) { expect(fr.lm).toHaveLength(33 * 4); expect(fr.wl).toHaveLength(33 * 3) }
        else expect(fr.lm).toHaveLength(0)
      }
    })
  }
  it('the curl clip is one rep: the right elbow goes from straight to bent and back', () => {
    const d = load('dumbbell-curl-side.landmarks.json')
    const ang = lm => {
      const P = k => [lm[k * 4], lm[k * 4 + 1]]
      const [s, e, w] = [P(12), P(14), P(16)]
      const a = [s[0] - e[0], s[1] - e[1]], b = [w[0] - e[0], w[1] - e[1]]
      return Math.acos((a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b))) * 180 / Math.PI
    }
    const a = d.frames.filter(f => f.found).map(f => ang(f.lm))
    expect(Math.max(...a)).toBeGreaterThan(160)
    expect(Math.min(...a)).toBeLessThan(40)
    expect(a[0]).toBeGreaterThan(150)
    expect(a[a.length - 1]).toBeGreaterThan(150)
  })
})
