import { describe, it, expect, afterEach } from 'vitest'
import { _setLangState } from '../i18n-core.ts'
import ru from '../../locales/ru.js'
import de from '../../locales/de.js'
import { addDays } from './facts.ts'
import { chaptersOf, highlightOf, levelUps, xpTimeline } from './timeline.ts'
import { levelFor, levelStart, xpOf } from './level.ts'
import { arcCopy, bossText, chapterText, chapterTitle, estText, levelUpText, prologueText, questText, rankLabel } from './copy.ts'
import { RANKS } from './level.ts'

const TODAY = '2026-12-16'
const sets = (w, r, n) => Array.from({ length: n }, () => ({ w, r, done: true }))
let seq = 0
const session = (d, entries) => ({ id: 's' + ++seq, d, start: Date.parse(d + 'T10:00:00'), entries })
const custom = [{ id: 'my-squat', n: 'Box squat', custom: true }]

// Three months of steady training, the squat going up every week.
function steady(weeks = 12) {
  const workouts = []
  for (let wk = 0; wk < weeks; wk++) for (const off of [0, 2, 4]) {
    workouts.push(session(addDays('2026-09-07', wk * 7 + off), [
      { id: 'my-squat', sets: sets(80 + wk * 2.5 + off / 2, 5, 5) },
      { id: 'row', sets: sets(50, 8, 4) },
    ]))
  }
  return { unit: 'kg', customEx: custom, workouts }
}

describe('the XP timeline', () => {
  it('adds up to the same total as xpOf, day by day', () => {
    const S = steady()
    const tl = xpTimeline(S, TODAY)
    expect(tl.length).toBe(36)
    expect(tl[tl.length - 1].total).toBe(xpOf(S, TODAY).total)
    for (let i = 1; i < tl.length; i++) expect(tl[i].total).toBe(tl[i - 1].total + tl[i].xp)
    expect(xpTimeline({}, TODAY)).toEqual([])
  })

  it('stops at today, like xpOf', () => {
    const S = steady()
    const mid = '2026-10-15'
    const tl = xpTimeline(S, mid)
    expect(tl[tl.length - 1].day <= mid).toBe(true)
    expect(tl[tl.length - 1].total).toBe(xpOf(S, mid).total)
  })

  it('reaches each level on the first day the running total passes its start', () => {
    const tl = [{ day: 'a', xp: 100, total: 100 }, { day: 'b', xp: 400, total: 500 }, { day: 'c', xp: 500, total: 1000 }]
    expect(levelUps(tl)).toEqual([{ n: 2, day: 'b' }, { n: 3, day: 'b' }, { n: 4, day: 'c' }])
    expect(levelStart(4)).toBeLessThanOrEqual(1000)
  })
})

describe('chapters', () => {
  it('one per level, the last still being written, and every session in exactly one', () => {
    const S = steady()
    const chs = chaptersOf(S, TODAY)
    expect(chs.length).toBe(levelFor(xpOf(S, TODAY).total).n)
    expect(chs.map(c => c.n)).toEqual(chs.map((_, i) => i + 1))
    expect(chs.filter(c => c.current).map(c => c.n)).toEqual([chs.length])
    expect(chs.reduce((n, c) => n + c.sessions, 0)).toBe(36)
    // In order, without overlap.
    const spans = chs.filter(c => c.from)
    for (let i = 1; i < spans.length; i++) expect(spans[i].from > spans[i - 1].to).toBe(true)
  })

  it('an empty profile is chapter one with nothing in it', () => {
    expect(chaptersOf({}, TODAY)).toEqual([{ n: 1, from: null, to: null, current: true, sessions: 0, sets: 0, records: [] }])
  })

  it('the highlight is the biggest step over the best before it', () => {
    expect(highlightOf([])).toBe(null)
    const a = { exId: 'a', day: '2026-01-01', est: 110, prev: 100 }
    const b = { exId: 'b', day: '2026-01-02', est: 52, prev: 50 }
    expect(highlightOf([b, a])).toBe(a)
  })
})

describe('the words of the story', () => {
  afterEach(() => _setLangState('en', {}, null, null))

  it('every rank has an arc with a title and an opening line', () => {
    const titles = new Set()
    for (const r of RANKS) {
      const a = arcCopy(r.id)
      expect(a.title && a.intro).toBeTruthy()
      expect(a.intro).not.toMatch(/—/)
      titles.add(a.title)
    }
    expect(titles.size).toBe(RANKS.length)
    expect(chapterTitle(1)).toBe('Chapter 1: The Dojo Gate')
    expect(chapterTitle(12)).toBe('Chapter 12: The Shadow Rival')
    expect(rankLabel('S')).toBe('Rank S')
  })

  it('tells a chapter from its facts, and the same way every time', () => {
    const S = steady()
    const chs = chaptersOf(S, TODAY)
    const done = chs.find(c => !c.current && c.records.length)
    const text = chapterText(done, S)
    expect(text).toEqual(chapterText(done, S))
    expect(text.title).toBe(chapterTitle(done.n))
    expect(text.lines.some(l => /^You came back to the dojo \d+ times?\.$/.test(l))).toBe(true)
    expect(text.lines.some(l => l.startsWith('Your Box squat broke through: ') && l.endsWith(' kg estimated.'))).toBe(true)
    expect(text.lines[text.lines.length - 1]).toMatch(/says the sensei/)
    const now = chapterText(chs[chs.length - 1], S)
    expect(now.lines[now.lines.length - 1]).toBe('This chapter is still being written.')
    for (const l of [...text.lines, ...now.lines]) expect(l).not.toMatch(/—|\{\d\}/)
  })

  it('a chapter without records says so, and an arc opens with its own line', () => {
    const ch = { n: 5, from: '2026-01-01', to: '2026-01-09', current: false, sessions: 1, sets: 12, records: [] }
    const text = chapterText(ch, {})
    expect(text.lines[0]).toBe(arcCopy('D').intro)
    expect(text.lines).toContain('You came back to the dojo 1 time.')
    expect(text.lines).toContain('No new records this chapter. The sensei only nodded, and that is rare enough.')
  })

  it('an unknown exercise leaves the record line out rather than show an id', () => {
    const ch = { n: 2, from: '2026-01-01', to: '2026-01-09', current: true, sessions: 2, sets: 12, records: [{ exId: 'gone', day: '2026-01-02', est: 100, prev: 90 }] }
    expect(chapterText(ch, {}).lines.join(' ')).not.toMatch(/gone/)
  })

  it('tells the prologue', () => {
    const p = { first: '2025-03-04', last: '2026-11-30', sessions: 120, sets: 1800, records: 40, weeks: 70, signature: { exId: 'my-squat', sessions: 90 } }
    const text = prologueText(p, { customEx: custom })
    expect(text.title).toBe('Prologue: Before the Gate')
    expect(text.lines).toContain('120 sessions before the story began.')
    expect(text.lines).toContain('Your signature technique: Box squat.')
    expect(text.lines.find(l => l.startsWith('Your first session was on '))).toMatch(/2025/)
  })

  it('a new rank is announced as one, any other level as a chapter', () => {
    expect(levelUpText(5)).toBe('Rank up! You are now rank D.')
    expect(levelUpText(30)).toBe('Rank up! You are now rank S.')
    expect(levelUpText(6)).toBe('Level up! Chapter 6 begins.')
    expect(levelUpText(1)).toBe('Level up! Chapter 1 begins.')
  })

  it('names every kind of quest, with its count', () => {
    const q = (kind, goal, scope = 'day') => questText({ kind, goal, scope })
    expect(q('sets', 14)).toBe('Do 14 work sets today')
    expect(q('sets', 1)).toBe('Do 1 work set today')
    expect(q('exercises', 5)).toBe('Train 5 different exercises today')
    expect(q('minutes', 45)).toBe('Train for 45 minutes today')
    expect(q('record', 1)).toBe('Set a record today')
    expect(q('sessions', 3, 'week')).toBe('Train 3 times this week')
    expect(q('weekSets', 40, 'week')).toBe('Do 40 work sets this week')
    expect(q('record', 1, 'week')).toBe('Set a record this week')
  })

  it('names a boss after the lift, with the number to beat in the profile’s unit', () => {
    const boss = { exId: 'my-squat', shadow: { est: 141.3 }, now: null, pct: 0, defeated: false }
    expect(bossText(boss, { customEx: custom, unit: 'kg' })).toEqual({ title: 'The shadow of your Box squat', goal: `Beat ${estText(141.3, { unit: 'kg' })} estimated to win.` })
    expect(estText(141.3, { unit: 'lb' })).toMatch(/141\.5 lb/)
    expect(bossText({ ...boss, defeated: true }, { customEx: custom }).goal).toBe('Defeated!')
  })

  it('reads from the pack, plural forms included', () => {
    _setLangState('ru', ru, null, null)
    expect(questText({ kind: 'sets', goal: 2, scope: 'day' })).toBe('Сделай сегодня 2 рабочих подхода')
    expect(questText({ kind: 'sets', goal: 5, scope: 'day' })).toBe('Сделай сегодня 5 рабочих подходов')
    expect(questText({ kind: 'sets', goal: 21, scope: 'day' })).toBe('Сделай сегодня 21 рабочий подход')
    _setLangState('de', de, null, null)
    expect(chapterTitle(1)).toBe('Kapitel 1: Das Dojo-Tor')
    expect(levelUpText(5)).toBe('Rangaufstieg! Du bist jetzt Rang D.')
  })
})
