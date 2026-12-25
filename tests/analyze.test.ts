import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { analyze, CURVE_AT, rejudge, rule, SETTINGS, type Settings } from '../src/engine/analyze'
import { DEFAULTS } from '../src/engine/luck'
import { rng } from '../src/engine/random'
import { track } from '../src/engine/simulate'
import { headline, nextSteps, reasons, summary } from '../src/app/words'
import { parseFile } from '../src/import'
import type { Parsed } from '../src/import/types'

const DAY = 86_400_000, start = Date.UTC(2019, 0, 1)
const series = (v: ArrayLike<number>, dated = true): Parsed => ({ source: 'test', label: 'Test', kind: 'returns', trades: [], points: Array.from(v, (x, i) => ({ t: dated ? start + Math.floor(i * 7 / 5) * DAY : null, v: x })), variants: null, startingBalance: null, currency: null, notes: [], table: null, mapping: null })
const trades = (pnl: number[], step = 1): Parsed => ({ ...series([]), kind: 'trades', currency: 'USD', trades: pnl.map((x, i) => ({ entry: start + i * step * DAY, exit: start + i * step * DAY + 3_600_000, pnl: x, ret: null, fees: null, notional: null, side: 'long', symbol: null })) })
const run = (p: Parsed, s: Partial<Settings> = {}) => analyze(p, { ...SETTINGS, costsIncluded: 'yes', ...s })
const example = (f: string) => parseFile(readFileSync(`public/examples/${f}`), f)
const small = (v: Float64Array) => v.map(x => x * 0.01)

describe('verdicts', () => {
  test('the examples say what their labels promise', () => {
    expect(run(example('best-of-200.csv'), { tried: 200 }).verdict).toBe('luck')
    const real = run(example('steady-edge.csv'), { tried: 5 }); expect(real.verdict).toBe('real'); expect(real.suspicious).toBe(false)
    expect(run(example('34-trades-tradingview.csv')).verdict).toBe('thin')
    const cheat = run(example('knows-the-future.csv'), { tried: 3 }); expect(cheat.verdict).toBe('real'); expect(cheat.suspicious).toBe(true)
    const many = run(example('24-versions.csv'), { tried: 24 }); expect(many.verdict).toBe('luck'); expect(many.variants?.pbo).not.toBeNull()
  })
  test('trying more versions never improves the verdict', () => {
    const rank = { real: 0, maybe: 1, thin: 2, luck: 3 }
    for (const years of [0.5, 2, 3, 5, 12]) for (let z = 0.1; z < 7; z += 0.3) {
      let last = -1, chance = 0
      for (const n of CURVE_AT) { const r = rule({ z, years }, undefined, 500, true, n, DEFAULTS); expect(rank[r.verdict]).toBeGreaterThanOrEqual(last); expect(r.chance).toBeGreaterThanOrEqual(chance - 1e-9); last = rank[r.verdict]; chance = r.chance }
    }
  })
  test('a losing record is never called real', () => { const a = run(series(small(track('calm', 1200, -2, rng(2))))); expect(a.why).toBe('no-profit'); expect(headline(a)).toBe('No profit to explain') })
  test('the quick re-run for sliders agrees with the full one', () => {
    for (const s of [{ tried: 40 }, { tried: 300, similar: true }, { prior: 0.5, tried: 3 }, { edgeScale: 0.5 }]) {
      const p = series(small(track('fat', 1500, 1.6, rng(9)))), base = run(p, { held: 0.2 }), settings = { ...SETTINGS, costsIncluded: 'yes' as const, held: 0.2, ...s }, quick = rejudge(base, settings), full = analyze(p, settings)
      expect(quick.verdict).toBe(full.verdict); expect(quick.chance).toBeCloseTo(full.chance, 9); expect(quick.luckLine).toBeCloseTo(full.luckLine, 9); expect(quick.bar).toBeCloseTo(full.bar, 9)
    }
  })
  test('the flip point is in versions tried, not separate tries', () => {
    const a = run(series(small(track('calm', 1500, 2.2, rng(4)))), { similar: true, tried: 10 })
    const at = (tried: number) => rejudge(a, { ...a.settings, tried }).verdict
    expect(a.triesToFail).toBeGreaterThan(1); expect(at(a.triesToFail)).toBe('real'); expect(at(Math.ceil(a.triesToFail * 1.02) + 1)).not.toBe('real')
  })
  test('costs, a hurdle and held-out losses all hurt', () => {
    const p = series(small(track('calm', 1500, 2, rng(4)))), base = run(p)
    expect(run(p, { costPerYear: 0.1 }).chance).toBeGreaterThan(base.chance); expect(run(p, { hurdle: 0.1 }).chance).toBeGreaterThan(base.chance)
    expect(run(p, { costPerYear: base.costs.toLose! * 0.97 }).verdict).toBe('real'); expect(run(p, { costPerYear: base.costs.toLose! * 1.03 }).verdict).not.toBe('real')
    const bad = small(track('calm', 1500, 2, rng(4))).map((x, i) => (i >= 1200 ? -Math.abs(x) * 0.2 : x)); expect(run(series(bad), { held: 0.2 }).chance).toBeGreaterThan(run(series(bad.slice(0, 1200))).chance)
  })
})

describe('getting the data ready', () => {
  test('trades closed on one day count once', () => { const p = trades(Array.from({ length: 300 }, (_, i) => (i % 3 ? 10 : -12)), 0.1), a = run(p); expect(a.sample.values.length).toBeLessThan(35); expect(a.sample.trades).toHaveLength(300) })
  test('several equity curves work', () => {
    const rows = Array.from({ length: 400 }, (_, i) => i), cols = [1, 2, 3].map(k => { let v = 1000; const x = small(track('calm', 400, k, rng(k))); return rows.map(i => (v *= 1 + x[i]!)) })
    const text = ['date,a equity,b equity,c equity', ...rows.map(i => [new Date(start + i * DAY).toISOString().slice(0, 10), ...cols.map(c => c[i]!.toFixed(4))].join(','))].join('\n')
    const p = parseFile(new TextEncoder().encode(text), 'x.csv'); expect(p.variants?.columns).toHaveLength(3); expect(run(p, { tried: 3 }).variants?.names).toHaveLength(3)
  })
  test('one bad date or missing profit loses one row, not the file', () => {
    const p = trades(Array.from({ length: 200 }, (_, i) => (i % 2 ? 11 : -9))); p.trades[7]!.exit = null; p.trades[9]!.pnl = null
    const a = run(p); expect(a.sample.dated).toBe(true); expect(a.sample.trades).toHaveLength(198); expect(a.sample.notes.join()).toMatch(/Left out 1 trade/)
  })
  test('a constant series gets a clear message', () => { expect(() => run(series(Array(500).fill(0.001)))).toThrow(/same/); expect(() => run(series(Array(500).fill(0)))).toThrow(/same/) })
  test('nothing is ever NaN', () => {
    for (const v of [[0.01, -0.02, 0.03], [0.1, 0.1, 0.1, 0.10001], [...Array(60).fill(0.001), 9], [...Array(99).fill(-0.01), 0.02]]) { const a = run(series(v)); for (const k of ['chance', 'sharpe', 'luckLine', 'bar'] as const) expect(a[k]).not.toBeNaN() }
  })
})

describe('wording', () => {
  const store = (s: Partial<Settings> = {}) => ({ settings: { ...SETTINGS, ...s }, guessedTries: false, peeked: false })
  test('never promises profit and always states the assumption', () => {
    for (const f of ['best-of-200.csv', 'steady-edge.csv', '34-trades-tradingview.csv', 'knows-the-future.csv', '24-versions.csv']) for (const tried of [1, 24, 500]) {
      const a = run(example(f), { tried }), s = store({ tried }), text = [headline(a), summary(a, s), ...reasons(a, s), ...nextSteps(a, s).flatMap(x => [x.title, x.detail])].join(' ')
      expect(text).not.toMatch(/\bproven\b|\bguarantee|will make money|\bbuy\b|\bsell\b|NaN|undefined|Infinity|—/i)
      expect(summary(a, s)).toMatch(/1 in 10 ideas/); expect(summary(a, s)).toMatch(/version/)
    }
  })
})
