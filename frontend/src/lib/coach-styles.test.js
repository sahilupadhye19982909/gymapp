// The coach a person picks (lib/coach-styles.js over api/coach/core/styles.js): every style the
// server knows has a name and an icon in the app, and the labels the chat shows read right.
import { describe, expect, it } from 'vitest'
import { STYLES, STYLE_IDS, coachName, coachIcon, coachLabel } from './coach-styles.js'
import { profileLines } from './coach.js'

describe('the coaches', () => {
  it('names every style the server knows, in the same order, and nothing else', () => {
    expect(STYLES.map(s => s[0])).toEqual([...STYLE_IDS])
    for (const [id, text, icon] of STYLES) {
      const [title, sub] = text()
      expect(title, id).toMatch(/coach$/)
      expect(sub.length, id).toBeGreaterThan(10)
      expect(icon, id).toBeTruthy()
    }
  })

  it('reads a coach and a second style as one label', () => {
    expect(coachLabel({ style: 'strength' })).toBe('Strength coach')
    expect(coachLabel({ style: 'strength', style2: 'cardio' })).toBe('Strength coach, plus Cardio coach')
    expect(coachLabel({ style: 'strength', style2: 'strength' })).toBe('Strength coach')
    expect(coachLabel({ style2: 'cardio' })).toBe(null)
    expect(coachLabel(null)).toBe(null)
    expect(coachName('nope')).toBe(null)
    expect(coachIcon(undefined)).toBe('sparkles')
  })

  it('opens the answers the chat shows back with the coach', () => {
    expect(profileLines({ style: 'calisthenics', goal: 'strength' }).slice(0, 2)).toEqual(['Calisthenics coach', 'Get stronger'])
    expect(profileLines({ goal: 'strength' })[0]).toBe('Get stronger')
  })
})
