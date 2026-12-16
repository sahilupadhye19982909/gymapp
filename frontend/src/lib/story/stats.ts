// Story mode: the character sheet. Three stats from 1 to 99, each read from one honest thing in the
// log, with a square root so the first months move it quickly and the later ones still count:
//   strength    records set (lib/story/facts.ts): 100 records is about 60, 250 about 95
//   endurance   work sets done: 5,000 is about 67, 10,000 about 95
//   discipline  weeks with training, the last twelve counting double: a steady year is about 75
// Nothing about body weight or the size of the numbers lifted, so the sheet compares you with
// yourself only.
import { addDays, clamp, dayFacts } from './facts.ts'
import { weekKey, weekStartOf } from '../format.ts'
import type { ISODate, State } from '../../types/model.ts'

export interface CharacterStats {
  strength: number
  endurance: number
  discipline: number
}

export const STAT_MAX = 99
/** Recent weeks, that count twice towards discipline. */
export const RECENT_WEEKS = 12

const scale = (raw: number, k: number): number => clamp(1 + Math.floor(Math.sqrt(Math.max(0, raw)) * k), 1, STAT_MAX)

export function statsOf(S: State | null | undefined, today: ISODate): CharacterStats {
  const days = dayFacts(S).filter(d => d.day <= today)
  const records = days.reduce((n, d) => n + d.records, 0)
  const sets = days.reduce((n, d) => n + d.sets, 0)
  const ws = weekStartOf(S)
  const weeks = new Set(days.map(d => weekKey(d.day, ws)))
  const since = weekKey(addDays(today, -7 * (RECENT_WEEKS - 1)), ws)
  let recent = 0
  for (const k of weeks) if (k >= since) recent++
  return {
    strength: scale(records, 6),
    endurance: scale(sets / 10, 3),
    discipline: scale(weeks.size + recent, 9.3),
  }
}
