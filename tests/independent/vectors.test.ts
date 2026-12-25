import { expect, test } from 'vitest'
import { chanceOfLuck, zNeeded } from '../../src/engine/luck'
import { logUpper, logUpperT, zFromT } from '../../src/engine/math'
import { rng } from '../../src/engine/random'
import { blockLength, pbo, spa } from '../../src/engine/selection'
import { evidence, expectedMax, longRun, moments, triesFor } from '../../src/engine/stats'
import v from './vectors.json'

/** Relative error, or absolute error when the answer is below 1. */
const near = (got: number, want: number, tol: number, what: unknown) => expect(Math.abs(got - want) / Math.max(1, Math.abs(want)), `${JSON.stringify(what)}: got ${got}, want ${want}`).toBeLessThan(tol)

test.each(Object.entries(v.series))('average, errors and block length: %s', (name, s) => {
  const m = moments(s.x), e = evidence(s.x), l = longRun(s.x, m.mean)
  for (const k of ['mean', 'sd', 'skew', 'kurt'] as const) near(m[k], s[k], 1e-10, [name, k])
  expect(l.df).toBe(s.df)
  expect(l.variance / s.lrv).toBeCloseTo(1, 9)
  near(e.zPlain, s.zPlain, 1e-8, name); near(e.zLinked, s.zLinked, 1e-8, name); near(e.z, s.z, 1e-8, name)
  near(blockLength(s.x), s.block, 1e-8, name)
})
test('normal tail', () => { for (const c of v.normalTail) expect(Math.abs(logUpper(c.z) - c.logUpper), `z ${c.z}`).toBeLessThan(1e-10 * Math.max(1, Math.abs(c.logUpper))) })
test("Student's t tail", () => { for (const c of v.tTail) { near(logUpperT(c.t, c.df), c.logUpper, 1e-8, c); near(zFromT(c.t, c.df), c.z, 1e-8, c) } })
test('expected best of n', () => { for (const c of v.expectedMax) { near(expectedMax(c.n), c.approx, 1e-8, c); expect(Math.abs(expectedMax(c.n) - c.exact)).toBeLessThan(0.05) } })
test('chance of luck, with and without held-out data', () => { for (const c of v.chance) near(chanceOfLuck({ z: c.z, years: c.years }, c.n, c.prior, c.scale, c.held ? { z: c.held[0]!, years: c.held[1]! } : undefined), c.chance, 1e-6, c) })
test('z needed for 10%', () => { for (const c of v.zNeeded) near(zNeeded(c.years, c.n, c.prior, c.scale, 0.1), c.z, 1e-5, c) })
test('probability of backtest overfitting, by brute force', () => {
  for (const c of v.pbo) {
    const r = pbo(c.columns, c.blocks)
    expect(r.splits).toBe(c.splits); expect(r.pbo).toBeCloseTo(c.pbo, 12)
    expect(r.logits.reduce((a, b) => a + b, 0) / r.splits).toBeCloseTo(c.meanLogit, 9)
  }
})
test('SPA p-values within simulation error', () => {
  const c = v.spa, r = spa(c.columns, rng(5), 20000)
  near(r.block, c.block, 1e-8, 'block')
  for (const k of ['lower', 'p', 'upper'] as const) expect(Math.abs(r[k] - c[k]), k).toBeLessThan(5 * Math.sqrt(2 * c[k] * (1 - c[k]) / 20000))
  expect(Math.abs(r.separate / triesFor(c.meanMax) - 1)).toBeLessThan(0.08)
})
