import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join, dirname } from 'node:path'
import { patternFor, hasPatternChecks } from './exercise-pattern.ts'

const dir = join(dirname(fileURLToPath(import.meta.url)), '../../../../catalogue/exercises')
const rows = new Map(readdirSync(dir).filter(f => f.endsWith('.json')).map(f => { const d = JSON.parse(readFileSync(join(dir, f), 'utf8')); return [d.id, d] }))
// A variant only points at its base exercise, whose name and fields it shares.
const resolve = d => (d.name ? d : rows.get(d.variantOf) || d)
const ex = [...rows.values()].map(resolve).filter(d => d.name)
const of = name => patternFor({ name })

describe('exercise to pattern', () => {
  const cases = {
    squat: ['barbell full squat', 'goblet squat', 'leg press', 'sled hack squat', 'dumbbell sumo squat'],
    hinge: ['barbell deadlift', 'barbell romanian deadlift', 'barbell good morning', 'barbell hip thrust', 'glute bridge', 'smith rack pull'],
    lunge: ['dumbbell lunge', 'bulgarian split squat', 'dumbbell step-up', 'kettlebell pistol squat'],
    vpull: ['pull-up', 'assisted chin-up', 'cable lat pulldown', 'lever front pulldown'],
    hpull: ['barbell bent over row', 'seated cable row', 'dumbbell one arm row', 'inverted row'],
    vpush: ['barbell seated overhead press', 'dumbbell shoulder press', 'barbell military press', 'push press'],
    hpush: ['barbell bench press', 'dumbbell incline bench press', 'chest dip', 'lever seated chest press'],
    'hpush.pushup': ['push-up', 'incline push-up', 'diamond push up'],
    arm: ['barbell curl', 'dumbbell hammer curl', 'cable preacher curl', 'ez barbell curl'],
    'arm.ext': ['cable triceps pushdown', 'dumbbell triceps extension', 'barbell skull crusher', 'dumbbell kickback'],
    'arm.raise': ['dumbbell lateral raise', 'cable front raise'],
    generic: ['barbell upright row', 'cable straight arm pulldown', 'barbell wrist curl', 'lying leg curl', 'hamstring stretch', 'jump squat', 'seated isometric hold pull up', 'treadmill run', 'farmer walk', 'plank', 'russian twist', 'cable face pull', 'cable rear delt row']
  }
  for (const [pattern, names] of Object.entries(cases)) {
    it(`${pattern}: ${names.join(', ')}`, () => {
      for (const n of names) expect(of(n).pattern, n).toBe(pattern)
    })
  }
  it('uses the override table before the rules', () => {
    expect(patternFor({ id: '0549', name: 'kettlebell swing' }).pattern).toBe('generic')
    expect(patternFor({ id: '0549', name: 'kettlebell swing' }).by).toBe('none')
  })
  it('never maps a stretching, yoga or cardio exercise, whatever its name says', () => {
    expect(patternFor({ name: 'squat hold', category: 'yoga' }).pattern).toBe('generic')
    expect(patternFor({ name: 'barbell curl', category: 'stretching' }).pattern).toBe('generic')
  })
  it('flags guided movements (machines, cables, bands) as such', () => {
    expect(patternFor({ name: 'lever seated chest press' }).guided).toBe(true)
    expect(patternFor({ name: 'barbell bench press', equipment: 'barbell' }).guided).toBe(false)
    expect(patternFor({ name: 'goblet squat', equipment: 'band' }).guided).toBe(true)
  })
  it('handles nothing and nonsense', () => {
    expect(patternFor(null).pattern).toBe('generic')
    expect(patternFor({}).pattern).toBe('generic')
    expect(patternFor({ name: '   ' }).pattern).toBe('generic')
    expect(hasPatternChecks({ name: 'barbell curl' })).toBe(true)
  })
})

describe('the whole catalogue', () => {
  const by = {}
  for (const e of ex) { const p = patternFor(e).pattern; by[p] = (by[p] || 0) + 1 }
  it('has resolved every variant to a name', () => expect(ex.length).toBe(rows.size))
  it('maps a third or more of the exercises to a pattern, and every pattern gets some', () => {
    const mapped = ex.length - (by.generic || 0)
    expect(mapped / ex.length).toBeGreaterThan(0.33)
    for (const p of ['squat', 'hinge', 'lunge', 'vpull', 'hpull', 'vpush', 'hpush', 'hpush.pushup', 'arm', 'arm.ext', 'arm.raise']) expect(by[p], p).toBeGreaterThan(20)
  })
  it('keeps the counts near what was reviewed (a rule change that moves them needs a look)', () => {
    // Counts read off catalogue 1.4.7 (6,554 exercises) after reading samples of every bucket.
    // Wide margins: new exercises are welcome, a rule change that moves a bucket a lot needs a look.
    const near = (p, n) => expect(Math.abs((by[p] || 0) - n) / n, `${p}: ${by[p]}`).toBeLessThan(0.2)
    near('squat', 300); near('hinge', 330); near('lunge', 260); near('vpull', 157); near('hpull', 300)
    near('vpush', 115); near('hpush', 240); near('hpush.pushup', 137); near('arm', 330); near('arm.ext', 170); near('arm.raise', 113)
  })
})
