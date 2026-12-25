import { expect, test } from 'vitest'
import { rng } from '../src/engine/random'
import { noise, WORLDS, type World } from '../src/engine/simulate'
import { autocorrelation, moments } from '../src/engine/stats'

test.each(Object.keys(WORLDS) as World[])('%s noise has no edge and spread 1', world => {
  const x = noise(world, 400_000, rng(3)), m = moments(x)
  expect(Math.abs(m.mean)).toBeLessThan(0.01)
  expect(Math.abs(m.sd - 1)).toBeLessThan(world === 'rough' ? 0.25 : 0.04)
  if (world === 'fat') expect(m.kurt).toBeGreaterThan(5)
  if (world === 'crash') expect(m.skew).toBeLessThan(-1)
  if (world === 'linked') expect(autocorrelation(x, 1)).toBeCloseTo(0.2, 1)
  if (world === 'cluster') expect(autocorrelation(x.map(v => v * v), 1)).toBeGreaterThan(0.1)
})
