import { describe, it, expect } from 'vitest'
import { addDays, dayFacts, hash, median, recordDays, SET_CAP } from './facts.ts'
import { dayQuest, questBoard, QUEST_XP, weekQuests } from './quests.ts'
import { XP, STEP, chapterOf, levelFor, levelStart, xpOf, RANKS } from './level.ts'
import { statsOf, STAT_MAX } from './stats.ts'
import { bossHp, bossOf, bossesOf, bossLifts, currentBoss, WINDOW } from './boss.ts'
import { prologueOf, startStory, storySince } from './prologue.ts'
import { storyOf } from './index.ts'

const TODAY = '2026-12-16' // a Wednesday; with the default Monday start its week begins 2026-12-14

const sets = (w, r, n, extra = {}) => Array.from({ length: n }, () => ({ w, r, done: true, ...extra }))
let seq = 0
const session = (d, entries, extra = {}) => ({ id: 'w' + ++seq, d, start: Date.parse(d + 'T10:00:00'), entries, ...extra })
const timed = (d, min, entries) => session(d, entries, { end: Date.parse(d + 'T10:00:00') + min * 60000 })

describe('story facts', () => {
  it('moves days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('hashes the same on every call and median reads the middle', () => {
    expect(hash('d:2026-12-16')).toBe(hash('d:2026-12-16'))
    expect(hash('a')).not.toBe(hash('b'))
    expect(median([5, 1, 3])).toBe(3)
    expect(median([1, 2, 3, 4])).toBe(2.5)
    expect(median([])).toBe(0)
  })

  it('counts work sets and exercises per day, leaving warm-ups and undone sets out', () => {
    const S = { workouts: [
      session('2026-12-01', [
        { id: 'squat', sets: [{ w: 40, r: 5, done: true, phase: 'warmup' }, ...sets(100, 5, 3), { w: 100, r: 5, done: false }] },
        { id: 'bench', sets: [{ w: 40, r: 5, done: true, phase: 'warmup' }] },
      ]),
      session('2026-12-01', [{ id: 'row', sets: sets(60, 8, 2) }]),
    ] }
    const [d] = dayFacts(S)
    expect(d).toMatchObject({ day: '2026-12-01', sessions: 2, sets: 5, exercises: 2, records: 0 })
  })

  it('a record is a session that beats every earlier estimate, and the first session is not one', () => {
    const S = { workouts: [
      session('2026-11-01', [{ id: 'squat', sets: sets(100, 5, 1) }]),
      session('2026-11-08', [{ id: 'squat', sets: sets(95, 5, 1) }]),
      session('2026-11-15', [{ id: 'squat', sets: sets(105, 5, 1) }]),
    ] }
    const rec = recordDays(S)
    expect([...rec.keys()]).toEqual(['2026-11-15'])
    const hit = rec.get('2026-11-15').get('squat')
    expect(hit.est).toBeGreaterThan(hit.prev)
    expect(hit.prev).toBeGreaterThan(0)
    expect(dayFacts(S).map(d => d.records)).toEqual([0, 0, 1])
  })

  it('reads the same story whether the profile is in kg or lb', () => {
    const kg = { unit: 'kg', workouts: [session('2026-11-01', [{ id: 'squat', sets: sets(100, 5, 3) }]), session('2026-11-08', [{ id: 'squat', sets: sets(110, 5, 3) }])] }
    const lb = { unit: 'lb', workouts: [session('2026-11-01', [{ id: 'squat', sets: sets(220, 5, 3) }]), session('2026-11-08', [{ id: 'squat', sets: sets(242.5, 5, 3) }])] }
    expect(xpOf(kg, TODAY)).toEqual(xpOf(lb, TODAY))
    expect(statsOf(kg, TODAY)).toEqual(statsOf(lb, TODAY))
  })
})

describe('story quests', () => {
  it('a daily quest is the same on every read, and sized from the days before it', () => {
    const prior = [10, 12, 14].map((n, i) => ({ day: addDays('2026-12-01', i), sessions: 1, sets: n, exercises: 4, records: 0, minutes: 0, timed: 0 }))
    const a = dayQuest('2026-12-10', prior, null)
    expect(dayQuest('2026-12-10', prior, null)).toEqual(a)
    expect(a.id).toBe('d:2026-12-10')
    expect(a.done).toBe(false)
    expect(a.xp).toBe(QUEST_XP.day)
    if (a.kind === 'sets') expect(a.goal).toBe(14)
    if (a.kind === 'exercises') expect(a.goal).toBe(5)
    if (a.kind === 'record') expect(a.goal).toBe(1)
    // Without a clock on most recent days, minutes are never asked for.
    for (let i = 0; i < 60; i++) expect(dayQuest(addDays('2026-01-01', i), prior, null).kind).not.toBe('minutes')
  })

  it('offers minutes only when most recent days have a clock, and every kind turns up over time', () => {
    const prior = [40, 50, 60].map((m, i) => ({ day: addDays('2026-12-01', i), sessions: 1, sets: 12, exercises: 4, records: 0, minutes: m, timed: 1 }))
    const kinds = new Set()
    for (let i = 0; i < 120; i++) {
      const q = dayQuest(addDays('2026-01-01', i), prior, null)
      kinds.add(q.kind)
      if (q.kind === 'minutes') expect(q.goal).toBe(50)
    }
    expect([...kinds].sort()).toEqual(['exercises', 'minutes', 'record', 'sets'])
  })

  it('a new lifter gets gentle defaults', () => {
    for (let i = 0; i < 30; i++) {
      const q = dayQuest(addDays('2026-01-01', i), [], null)
      expect({ sets: 10, exercises: 4, record: 1 }[q.kind]).toBe(q.goal)
    }
    const [sessions, second] = weekQuests('2026-12-14', new Map(), null)
    expect(sessions).toMatchObject({ kind: 'sessions', goal: 3, progress: 0, done: false })
    expect(second.goal).toBe(second.kind === 'weekSets' ? 30 : 1)
  })

  it('weekly goals come from the weeks before, and only from weeks since the first workout', () => {
    const t = new Map([
      ['2026-11-16', { sessions: 2, sets: 30, records: 0 }],
      ['2026-11-23', { sessions: 4, sets: 50, records: 1 }],
      ['2026-12-07', { sessions: 3, sets: 40, records: 0 }],
      ['2026-12-14', { sessions: 1, sets: 12, records: 0 }],
    ])
    // Four weeks back: 3 + 0 + 4 + 2 sessions, 40 + 0 + 50 + 30 sets.
    const [sessions, second] = weekQuests('2026-12-14', t, '2026-11-16')
    expect(sessions).toMatchObject({ id: 'w1:2026-12-14', goal: 2, progress: 1, done: false })
    if (second.kind === 'weekSets') expect(second.goal).toBe(35)
    // Starting later, the empty week before the first workout does not drag the average down.
    expect(weekQuests('2026-11-30', t, '2026-11-16')[0].goal).toBe(3)
  })

  it('counts quests finished in old weeks and days, and today’s once', () => {
    const workouts = []
    for (let i = 0; i < 8; i++) workouts.push(session(addDays('2026-10-05', i * 7), [{ id: 'squat', sets: sets(100 + i, 5, 4) }]))
    workouts.push(session(TODAY, [{ id: 'squat', sets: sets(120, 5, 20) }, { id: 'bench', sets: sets(60, 5, 20) }, ...['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'].map(id => ({ id, sets: sets(20, 10, 1) }))]))
    const S = { workouts }
    const board = questBoard(S, TODAY)
    // Today: 50 sets, 12 exercises and a record, so whatever today asks it is done.
    expect(board.today).toMatchObject({ key: TODAY, done: true })
    expect(board.done.filter(q => q.id === board.today.id)).toHaveLength(1)
    expect(new Set(board.done.map(q => q.id)).size).toBe(board.done.length)
    // A workout dated after today counts for nothing yet.
    const later = { workouts: [...workouts, session('2026-12-20', [{ id: 'squat', sets: sets(200, 5, 40) }])] }
    expect(questBoard(later, TODAY).done.length).toBe(board.done.length)
  })
})

describe('story level, rank and chapter', () => {
  it('levels start at STEP · n(n−1)/2', () => {
    expect([1, 2, 3, 4].map(levelStart)).toEqual([0, STEP, 3 * STEP, 6 * STEP])
    expect(levelFor(0)).toMatchObject({ n: 1, into: 0, need: STEP, pct: 0 })
    expect(levelFor(STEP - 1).n).toBe(1)
    expect(levelFor(STEP)).toMatchObject({ n: 2, into: 0 })
    expect(levelFor(-5).n).toBe(1)
    expect(levelFor('junk').n).toBe(1)
  })

  it('every rank is an arc and every level a chapter of it', () => {
    expect(chapterOf(1)).toEqual({ rank: 'E', arc: 0, n: 1, inArc: 1, arcLength: 4 })
    expect(chapterOf(4)).toMatchObject({ rank: 'E', inArc: 4 })
    expect(chapterOf(5)).toMatchObject({ rank: 'D', arc: 1, inArc: 1, arcLength: 5 })
    expect(chapterOf(29)).toMatchObject({ rank: 'A', inArc: 10, arcLength: 10 })
    expect(chapterOf(30)).toMatchObject({ rank: 'S', inArc: 1, arcLength: null })
    expect(chapterOf(75)).toMatchObject({ rank: 'S', inArc: 46 })
    expect(chapterOf(0).n).toBe(1)
    expect(RANKS.map(r => r.id).join('')).toBe('EDCBAS')
  })

  it('XP adds sessions, capped sets, records, weeks and quests', () => {
    const S = { workouts: [
      session('2026-11-02', [{ id: 'squat', sets: sets(100, 5, 3) }]),
      session('2026-11-04', [{ id: 'squat', sets: sets(105, 5, SET_CAP + 10) }]),
    ] }
    const xp = xpOf(S, TODAY)
    expect(xp.sessions).toBe(2 * XP.session)
    expect(xp.sets).toBe(XP.set * (3 + SET_CAP))
    expect(xp.records).toBe(XP.record)
    expect(xp.weeks).toBe(XP.week)
    expect(xp.quests % QUEST_XP.day).toBe(0)
    expect(xp.total).toBe(xp.sessions + xp.sets + xp.records + xp.weeks + xp.quests)
    expect(xpOf({}, TODAY).total).toBe(0)
    expect(xpOf(null, TODAY).total).toBe(0)
  })

  it('a year of steady training lands in rank C or B', () => {
    const workouts = []
    for (let wk = 0; wk < 52; wk++) for (const off of [0, 2, 4]) {
      const d = addDays('2025-12-15', wk * 7 + off)
      workouts.push(timed(d, 60, [{ id: 'squat', sets: sets(100 + wk, 5, 5) }, { id: 'bench', sets: sets(60 + wk / 2, 5, 5) }, { id: 'row', sets: sets(50, 8, 5) }]))
    }
    const st = storyOf({ workouts }, TODAY)
    expect(st.level.n).toBeGreaterThanOrEqual(10)
    expect(st.level.n).toBeLessThan(20)
    expect(['C', 'B']).toContain(st.chapter.rank)
    expect(st.stats.discipline).toBeGreaterThan(60)
  })
})

describe('story stats', () => {
  it('stay between 1 and 99', () => {
    expect(statsOf({}, TODAY)).toEqual({ strength: 1, endurance: 1, discipline: 1 })
    const workouts = []
    for (let i = 0; i < 400; i++) workouts.push(session(addDays('2020-01-01', i * 7), [{ id: 'squat', sets: sets(100 + i, 5, 40) }]))
    const s = statsOf({ workouts }, TODAY)
    for (const v of Object.values(s)) { expect(v).toBeGreaterThanOrEqual(1); expect(v).toBeLessThanOrEqual(STAT_MAX) }
    expect(s.endurance).toBe(STAT_MAX)
  })
})

describe('story bosses', () => {
  const S = { workouts: [
    session('2026-10-01', [{ id: 'squat', sets: sets(100, 5, 1) }, { id: 'bench', sets: sets(80, 5, 1) }]),
    session('2026-10-20', [{ id: 'squat', sets: sets(110, 5, 1) }]),
    session('2026-12-01', [{ id: 'squat', sets: sets(105, 5, 1) }, { id: 'bench', sets: sets(85, 5, 1) }]),
    session('2026-12-10', [{ id: 'plank', sets: [{ sec: 60, done: true }] }]),
  ] }

  it('the shadow is your best from before the window, and beating it inside the window wins', () => {
    const squat = bossOf(S, 'squat', TODAY)
    expect(squat.shadow.d).toBe('2026-10-20')
    expect(squat.now.d).toBe('2026-12-01')
    expect(squat.defeated).toBe(false)
    expect(squat.pct).toBeCloseTo(squat.now.est / squat.shadow.est, 9)
    expect(squat.pct).toBeCloseTo(105 / 110, 2)
    expect(bossOf(S, 'bench', TODAY).defeated).toBe(true)
  })

  it('a boss’s health runs out over the last tenth below its shadow', () => {
    const b = (pct, now = true) => ({ pct, now: now ? {} : null, defeated: pct > 1 })
    expect(bossHp(b(0, false))).toBe(1)
    expect(bossHp(b(0.8))).toBe(1)
    expect(bossHp(b(0.95))).toBeCloseTo(0.5, 9)
    expect(bossHp(b(1))).toBe(0)
    expect(bossHp(b(1.02))).toBe(0)
  })

  it('no shadow, no boss; and nothing in the window is not a win', () => {
    expect(bossOf(S, 'squat', '2026-10-25')).toBe(null)
    const b = bossOf(S, 'squat', addDays('2026-12-01', WINDOW))
    expect(b).toMatchObject({ now: null, pct: 0, defeated: false })
  })

  it('fights the most trained lifts with an estimate, or the key lifts when picked', () => {
    expect(bossLifts(S, TODAY).sort()).toEqual(['bench', 'squat'])
    expect(bossLifts({ ...S, keyLifts: ['bench'] }, TODAY)).toEqual(['bench'])
    expect(bossesOf(S, TODAY).map(b => b.exId)).toEqual(['squat', 'bench'])
    expect(currentBoss(S, TODAY).exId).toBe('squat')
    expect(currentBoss({ ...S, keyLifts: ['bench'] }, TODAY)).toBe(null)
    expect(bossesOf(null, TODAY)).toEqual([])
  })
})

describe('story prologue', () => {
  it('marks the first day once, and keeps it through off and on again', () => {
    const s = {}
    expect(storySince(s)).toBe(null)
    startStory(s, '2026-12-01')
    startStory(s, '2026-12-16')
    expect(s.story).toEqual({ since: '2026-12-01' })
    expect(storySince({ story: { since: 'junk' } })).toBe(null)
    startStory(s, 'junk')
    expect(storySince(s)).toBe('2026-12-01')
  })

  it('tells the training from before the story, with the lift trained most', () => {
    const S = { story: { since: '2026-12-01' }, workouts: [
      session('2026-11-02', [{ id: 'squat', sets: sets(100, 5, 3) }, { id: 'bench', sets: sets(60, 5, 3) }]),
      session('2026-11-09', [{ id: 'squat', sets: sets(105, 5, 3) }]),
      session('2026-12-02', [{ id: 'bench', sets: sets(70, 5, 3) }]),
    ] }
    expect(prologueOf(S)).toEqual({
      first: '2026-11-02', last: '2026-11-09', sessions: 2, sets: 9, records: 1, weeks: 2,
      signature: { exId: 'squat', sessions: 2 },
    })
    expect(prologueOf({ ...S, story: { since: '2026-11-01' } })).toBe(null)
    expect(prologueOf({ workouts: S.workouts })).toBe(null)
    // The prologue is a recap, not a reset: its XP counts in full.
    expect(storyOf(S, TODAY).xp.sessions).toBe(3 * XP.session)
  })
})

describe('storyOf', () => {
  it('reads an empty profile as chapter one with nothing to fight', () => {
    const st = storyOf({}, TODAY)
    expect(st.level.n).toBe(1)
    expect(st.chapter).toMatchObject({ rank: 'E', n: 1 })
    expect(st.boss).toBe(null)
    expect(st.prologue).toBe(null)
    expect(st.quests.week).toHaveLength(2)
    expect(st.quests.today.key).toBe(TODAY)
  })
})
