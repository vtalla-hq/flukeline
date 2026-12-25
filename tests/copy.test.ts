import { describe, expect, test } from 'vitest'
import { ACCURACY } from '../src/data/accuracy'
import data from '../src/data/calibration.json'
import { WORLDS } from '../src/engine/simulate'

const cells = data.cells as any[], all = (q: object) => cells.filter(c => Object.entries(q).every(([k, v]) => c[k] === v))
const rate = (c: any) => c.said.real / c.runs

describe('numbers quoted on the page match the simulations', () => {
  test('every kind of market is covered', () => expect(new Set(all({ kind: 'daily', edge: 0, years: 5, tried: 200 }).map(x => x.world)).size).toBe(Object.keys(WORLDS).length))
  test('best of 200', () => {
    const c = all({ kind: 'daily', edge: 0, years: 5, tried: 200 })
    expect(c.reduce((a, x) => a + x.runs, 0)).toBe(ACCURACY.bestOfRuns)
    expect(c.reduce((a, x) => a + x.said.real, 0)).toBe(ACCURACY.oursFooled)
    // The page says every one of them came from the same market.
    expect(c.filter(x => x.world !== 'regime').reduce((a, x) => a + x.said.real, 0)).toBe(0)
    // Quoted as the lowest of them all, so the claim holds in every market.
    expect(Math.min(...c.map(x => x.plain / x.runs))).toBeCloseTo(ACCURACY.plainFooled, 2)
  })
  test('real edges caught', () => {
    expect(rate(all({ kind: 'daily', world: 'rough', edge: 2, years: 5, tried: 1 })[0])).toBeCloseTo(ACCURACY.caughtStrong, 1)
    expect(Math.round(rate(all({ kind: 'daily', world: 'rough', edge: 2, years: 5, tried: 1 })[0]) * 100)).toBe(ACCURACY.caughtStrong * 100)
    expect(Math.round(rate(all({ kind: 'daily', world: 'rough', edge: 1, years: 5, tried: 1 })[0]) * 100)).toBe(ACCURACY.caughtModest * 100)
  })
})
