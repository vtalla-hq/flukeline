import { describe, expect, test } from 'vitest'
import examples from '../research/worked-examples.json'
import { chanceOfLuck, zNeeded } from '../src/engine/luck'
import { quantile, upper, zFromLogUpper, zFromT } from '../src/engine/math'
import { dsr, expectedMax, minTrackRecord, psr } from '../src/engine/stats'

type Out = { printed: number; recomputed: number; tolerance: number }
type Example = { id: string; function: string; status: string; inputs: Record<string, any>; outputs?: Record<string, Out>; table?: any }
const all = (fn: string) => (examples.examples as unknown as Example[]).filter(e => e.function === fn && e.status === 'match')
const near = (got: number, o: Out | undefined) => { expect(o).toBeDefined(); expect(Math.abs(got - o!.printed)).toBeLessThanOrEqual(o!.tolerance) }

describe('against numbers printed in the papers', () => {
  test('probabilistic Sharpe ratio', () => {
    let checked = 0
    for (const e of all('psr')) { const i = e.inputs; if (typeof i.sr !== 'number' || !e.outputs?.psr) continue; near(psr({ n: i.n, sharpe: i.sr, skew: i.g3, kurt: i.g4 }, i.sr_star), e.outputs.psr); checked++ }
    expect(checked).toBeGreaterThanOrEqual(3)
  })
  test('minimum track record length', () => {
    let checked = 0
    for (const e of all('min_trl')) {
      const i = e.inputs
      if (e.outputs?.n_obs && typeof i.sr === 'number') { near(minTrackRecord({ sharpe: i.sr, skew: i.g3, kurt: i.g4 }, i.sr_star, i.conf), e.outputs.n_obs); checked++ }
    }
    expect(checked).toBeGreaterThanOrEqual(1)
  })
  test('deflated Sharpe ratio, main example and variations', () => {
    for (const e of all('dsr')) {
      const i = e.inputs, got = dsr({ n: i.T, sharpe: i.sr_annual / Math.sqrt(i.periods_per_year), skew: i.g3, kurt: i.g4 }, i.N, i.var_sr_annual / i.periods_per_year)
      near(got, e.outputs!.dsr)
      if (e.outputs!.sr0_daily) near(Math.sqrt(i.var_sr_annual / i.periods_per_year) * expectedMax(i.N), e.outputs!.sr0_daily)
    }
    expect(all('dsr').length).toBe(3)
  })
  test('expected best of N', () => { for (const e of all('expected_max_sr')) if (e.inputs.var_sr === 1 && e.outputs?.expected_max) near(expectedMax(e.inputs.N), e.outputs.expected_max) })
})

describe('verdict model against the separate Python version', () => {
  const own = examples.own_reference_values_not_from_papers as any
  test('where the chance of luck crosses 10%', () => { for (const c of own.crossing_10pct) expect(zNeeded(c.years, c.N, c.pi, c.s, 0.1)).toBeCloseTo(c.z, 3) })
  test('chance of luck', () => { for (const c of own.posterior) expect(chanceOfLuck({ z: c.z, years: c.years }, c.N, c.pi, c.s)).toBeCloseTo(c.p_no_edge, 4) })
  test('held-out data is pooled', () => {
    const at = (z: number) => chanceOfLuck({ z: 3, years: 5 }, 100, 0.1, 1, { z, years: 2 })
    ;[[-1, 0.996], [0, 0.988], [1, 0.957], [2, 0.825]].forEach(([z, p]) => expect(at(z!)).toBeCloseTo(p!, 2))
  })
})

describe('distributions', () => {
  test('normal tails', () => {
    // NIST and R reference values.
    expect(quantile(0.975)).toBeCloseTo(1.959963984540054, 9)
    expect(quantile(0.001)).toBeCloseTo(-3.090232306167813, 9)
    expect(upper(6) / 9.865876450376981e-10).toBeCloseTo(1, 8)
    expect(upper(2.9999999) / upper(3.0000001)).toBeCloseTo(1, 5)
    expect(zFromLogUpper(Math.log(upper(8)))).toBeCloseTo(8, 8)
  })
  test("Student's t", () => {
    expect(upper(zFromT(2.228138852, 10))).toBeCloseTo(0.025, 7)
    expect(upper(zFromT(4.143700494, 10))).toBeCloseTo(0.001, 7)
    expect(zFromT(-2.228138852, 10)).toBeCloseTo(-1.959964, 5)
    expect(zFromT(0.0001, 5)).toBeCloseTo(0.0000949, 5)
    expect(zFromT(5, 100000)).toBeCloseTo(5, 2)
  })
})
