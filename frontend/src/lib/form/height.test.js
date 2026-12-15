import { describe, it, expect } from 'vitest'
import { parseHeight, heightText, heightUnitFor, heightOf } from './height.js'

describe('height', () => {
  it('reads centimetres and inches', () => {
    expect(parseHeight('175')).toBe(175)
    expect(parseHeight('175,5')).toBe(175.5)
    expect(parseHeight('69', 'in')).toBe(175.3)
    expect(parseHeight(' 180 ', 'cm')).toBe(180)
  })
  it('refuses what is not a height', () => {
    for (const v of ['', 'tall', '0', '-5', '30', '999', null, undefined, '5.9']) expect(parseHeight(v), String(v)).toBeNull()
    expect(parseHeight('5.9', 'in')).toBeNull() // feet typed into the inches box
  })
  it('shows it back in the profile unit, and round-trips', () => {
    expect(heightText(175.3, 'in')).toBe('69')
    expect(heightText(175.3)).toBe('175')
    expect(parseHeight(heightText(175.3, 'in'), 'in')).toBe(175.3)
    expect(heightText(null)).toBe('')
    expect(heightUnitFor('lb')).toBe('in')
    expect(heightUnitFor('kg')).toBe('cm')
  })
  it('takes a stored height only when it is believable', () => {
    expect(heightOf({ heightCm: 180 })).toBe(180)
    expect(heightOf({ heightCm: 12 })).toBeNull()
    expect(heightOf({ heightCm: '180' })).toBeNull()
    expect(heightOf(null)).toBeNull()
  })
})
