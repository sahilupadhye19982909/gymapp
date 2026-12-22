import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { EXDB, isDistanceEx } from './exercises.ts'
import { drawingsFor } from '../../../scripts/media/make-pack-manifests.mjs'

// Exercises with "media": false in the catalogue have no licensed picture: no list, pack or
// player may ask for a file that does not exist.
const bare = EXDB.filter(e => !e.img || !e.gif)
const still = id => new URL(`../../../catalogue/media/still/${id}.webp`, import.meta.url)

describe('catalogue exercises without a picture', () => {
  it('are exactly the ones with no file in catalogue/media', () => {
    expect(bare.length).toBeGreaterThan(0)
    expect(EXDB.filter(e => !existsSync(still(e.id))).map(e => e.id).sort()).toEqual(bare.map(e => e.id).sort())
    for (const e of bare) {
      expect(e.img, e.id).toBeUndefined()
      expect(e.gif, e.id).toBeUndefined()
      expect(Number(e.id), e.id).toBeGreaterThan(90000)
    }
  })

  it('are left out of the animation packs', () => {
    for (const figure of ['male', 'female']) {
      const ids = new Set(drawingsFor(EXDB, figure))
      for (const e of bare) expect(ids.has(e.id), e.id).toBe(false)
    }
  })

  it('the strongman sandbag carries log a distance, the bear hug a hold', () => {
    const by = n => EXDB.find(e => e.n === n)
    for (const n of ['carry and load', 'one shoulder carry', 'backward drag']) expect(isDistanceEx(by('strongman sandbag ' + n)), n).toBe(true)
    expect(by('strongman sandbag bear hug hold').hd).toBe(1)
  })
})
