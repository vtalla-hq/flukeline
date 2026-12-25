import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { analyze, CURVE_AT, rejudge, rule, SETTINGS, type Settings } from '../src/engine/analyze'
import { DEFAULTS } from '../src/engine/luck'
import { rng } from '../src/engine/random'
import { track } from '../src/engine/simulate'
import { headline, nextSteps, reasons, summary } from '../src/app/words'
import { parseFile, parseText } from '../src/import'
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

describe('found in review', () => {
  const day = (i: number) => new Date(start + i * DAY).toISOString().slice(0, 10)
  const csv = (head: string, rows: (string | number)[][]) => parseFile(new TextEncoder().encode([head, ...rows.map(r => r.join(','))].join('\n')), 'x.csv')
  const curve = (x: ArrayLike<number>, from = 1000) => { let v = from; return Array.from(x, r => (v *= 1 + r)) }
  const wave = small(track('calm', 600, 1.5, rng(11)))

  test('an equity row with a bad date does not hide the crash into it', () => {
    const x = small(track('calm', 1500, 2, rng(3))); x[700] = -0.8
    const c = curve(x), p = csv('date,equity', c.map((v, i) => [i === 700 ? '' : day(i), v.toFixed(6)])), a = run(p)
    expect(a.sample.values.reduce((s, r) => s * (1 + r), 1)).toBeCloseTo(c[1499]! / c[0]!, 4); expect(a.verdict).not.toBe('real')
  })
  test('the same for several versions', () => {
    const x = small(track('calm', 400, 2, rng(3))); x[200] = -0.8; const a = curve(x), b = curve(small(track('calm', 400, 0, rng(4))))
    const p = csv('date,a equity,b equity', a.map((v, i) => [i === 200 ? '' : day(i), v.toFixed(6), b[i]!.toFixed(6)]))
    expect(p.variants!.columns[0]!.reduce((s, r) => s * (1 + r), 1)).toBeCloseTo(a[399]! / a[0]!, 4)
  })
  test('a version that never trades is never picked', () => {
    const lose = (k: number) => small(track('calm', 400, -2, rng(k))), times = Array.from({ length: 400 }, (_, i) => start + i * DAY)
    const a = run({ ...series([]), variants: { names: ['a', 'flat', 'b'], times, columns: [Array.from(lose(1)), Array(400).fill(0), Array.from(lose(2))] } }, { tried: 3 })
    expect(a.variants!.names[a.variants!.best]).not.toBe('flat'); expect(a.why).toBe('no-profit')
  })
  test('uploaded versions can still pass as a first try', () => {
    const times = Array.from({ length: 1260 }, (_, i) => start + Math.floor(i * 7 / 5) * DAY), columns = Array.from({ length: 24 }, (_, k) => Array.from(small(track('calm', 1260, k ? 0 : 1.9, rng(k + 40)))))
    const a = run({ ...series([]), variants: { names: columns.map((_, i) => `v${i}`), times, columns } }, { tried: 24 })
    expect(a.curve[0]!.chance).toBeCloseTo(run(series(columns[a.variants!.best]!)).chance, 6)
  })
  test('the luck line does not depend on how good the result is', () => { const l = [1, 3, 8].map(e => run(series(small(track('calm', 756, e, rng(5)))), { tried: 200 }).luckLine); expect(Math.max(...l) - Math.min(...l)).toBeLessThan(0.02) })
  test('the Sharpe it asks for is the one that flips the verdict', () => {
    const x = small(track('fat', 1260, 6, rng(8))), a = run(series(x)), m = x.reduce((s, v) => s + v, 0) / x.length
    const at = (sharpe: number) => run(series(x.map(v => v - m + m * sharpe / a.sharpe))).verdict
    expect(at(a.bar * 1.01)).toBe('real'); expect(at(a.bar * 0.99)).not.toBe('real')
  })
  test('extra cost never helps, even on smooth records with big wins', () => {
    const x = Array.from({ length: 60 }, (_, i) => 0.01 * (1 + 0.25 * Math.sin(2.4 * i)) * (i === 5 ? 3 : i === 20 ? 1.8 : 1)), p = { ...series(x), points: x.map((v, i) => ({ t: Date.UTC(2015, i, 28), v })) }
    let last = 0; for (let c = 0; c < 0.13; c += 0.01) { const now = run(p, { costPerYear: c }).chance; expect(now).toBeGreaterThanOrEqual(last - 1e-9); last = now }
  })
  test('beating holding means growing faster than holding', () => {
    const p = series(wave), a = run(p), grew = wave.reduce((s, r) => s * (1 + r), 1) ** (1 / a.sample.years) - 1, mean = (h: number) => run(p, { hurdle: h }).moments.mean
    expect(mean(grew * 0.97)).toBeGreaterThan(0); expect(mean(grew * 1.03)).toBeLessThan(0)
  })
  test('"would have been enough" is never longer than the record', () => { for (let k = 0; k < 12; k++) { const a = run(series(small(track('calm', 1260, 2, rng(k))))); if (a.verdict === 'real') expect(a.yearsNeeded).toBeLessThanOrEqual(a.sample.years) } })

  const strat = Array.from(small(track('calm', 300, -1, rng(6)))), market = Array.from(small(track('calm', 300, 2, rng(7)))), close = curve(market, 100)
  test('a price or market column is never judged as the strategy', () => {
    const f = (v: number) => v.toFixed(6), first = (p: Parsed) => { expect(p.variants).toBeNull(); expect(p.kind).toBe('returns'); expect(p.points[9]!.v).toBeCloseTo(strat[9]!, 5) }
    first(csv('Date,Close,signal,strategy_returns', strat.map((v, i) => [day(i), f(close[i]!), i % 2, f(v)])))
    first(csv('date,strategy_returns,market_returns', strat.map((v, i) => [day(i), f(v), f(market[i]!)])))
    first(csv('date,returns,strategy', strat.map((v, i) => [day(i), f(market[i]!), f(v)])))
    expect(csv('date,strategy,buy_and_hold', curve(strat).map((v, i) => [day(i), f(v), f(close[i]!)])).variants).toBeNull()
  })
  test('a running total return becomes an account curve', () => {
    const c = curve(wave, 1)
    for (const [head, k] of [['cumulative_return', 1], ['Cumulative Return', 1], ['cum_return %', 100]] as const) { const p = csv(`date,${head}`, c.map((v, i) => [day(i), ((v - 1) * k).toFixed(6)])); expect(p.kind).toBe('equity'); expect(p.points[599]!.v / p.points[0]!.v).toBeCloseTo(c[599]! / c[0]!, 3) }
  })
  test('an account that goes negative is not read as trades', () => { const p = csv('date,equity', Array.from({ length: 300 }, (_, i) => [day(i), 5000 - i * 20 + 0.5])); expect(p.kind).toBe('equity'); expect(() => run(p)).toThrow(/negative/) })
  test('copied rows count once and mixed % signs are read one by one', () => {
    const p = csv('date,return', strat.flatMap((v, i) => (i % 5 ? [[day(i), v.toFixed(6)]] : [[day(i), v.toFixed(6)], [day(i), v.toFixed(6)]]))); expect(p.points).toHaveLength(300); expect(p.notes.join()).toMatch(/60 rows are exact copies/)
    const q = csv('date,return', strat.map((v, i) => [day(i), i % 2 ? `${(v * 100).toFixed(4)}%` : v.toFixed(6)])); for (const i of [8, 9]) expect(q.points[i]!.v).toBeCloseTo(strat[i]!, 5)
  })
  test('dated lines can be pasted', () => { const p = parseText('2024-01-02 0.4%\n2024-01-03 -1.1%\n2024-01-04 0.9%'); expect(p.points.map(x => x.v)).toEqual([0.004, -0.011, 0.009].map(v => expect.closeTo(v, 9))); expect(p.points[0]!.t).toBe(Date.UTC(2024, 0, 2)); expect(() => parseText('0.5R\n-1R\n2R')).toThrow(/what you pasted/) })
  test('kept-back data is described by what it did', () => {
    const s = { settings: SETTINGS, guessedTries: false, peeked: false }, say = (tail: number[]) => reasons(run(series([...wave, ...tail]), { held: tail.length / (600 + tail.length) }), s).join(' ')
    expect(say(Array(150).fill(0))).toMatch(/Nothing happened/); expect(say(Array.from({ length: 150 }, (_, i) => (i % 2 ? 0.01 : -0.012)))).toMatch(/lost money on the data/)
  })
  test('a growth factor or a one-word cumret is an account curve', () => {
    const c = curve(wave, 1); for (const [h, k] of [['cumulative_return', 0], ['cum_returns', 0], ['cumret', 1]] as const) { const p = csv(`date,${h}`, c.map((v, i) => [day(i), (v - k).toFixed(6)])); expect(p.kind).toBe('equity'); expect(p.points[599]!.v / p.points[0]!.v).toBeCloseTo(c[599]! / c[0]!, 3) }
  })
  test('"total" can mean the total for one day', () => {
    expect(csv('date,total_return', strat.map((v, i) => [day(i), v.toFixed(6)])).kind).toBe('returns'); expect(csv('date,total pnl', strat.map((v, i) => [day(i), (v * 1e4).toFixed(2)])).kind).toBe('trades')
  })
  test('one named strategy among many market columns is the one judged', () => {
    const p = csv('date,log_ret,simple_ret,weight_ret,strategy', strat.map((v, i) => [day(i), ...[1, 1.01, 0.5].map(k => (market[i]! * k).toFixed(6)), v.toFixed(6)])); expect(p.variants).toBeNull(); expect(p.points[9]!.v).toBeCloseTo(strat[9]!, 5)
    expect(csv('date,strategy_a,strategy_b,strategy_c', strat.map((v, i) => [day(i), v, market[i]!, v / 2])).variants?.names).toHaveLength(3); expect(csv('date,ret,max_drawdown', strat.map((v, i) => [day(i), v, -Math.abs(v)])).variants).toBeNull()
  })
  test('changing one setting does not add columns', () => { const text = new TextEncoder().encode(['date,v1,v2,v3,close', ...strat.map((v, i) => [day(i), v, market[i]!, v / 2, close[i]!].join(','))].join('\n')), p = parseFile(text, 'x.csv'); expect(p.variants?.names).toHaveLength(3); expect(parseFile(text, 'x.csv', p.mapping!).variants?.names).toHaveLength(3) })
  test('dated pastes with decimal commas', () => { const p = parseText('01.01.2020 2,54%\n15.01.2020 -1,10%\n16.01.2020 0,30%'); expect(p.points[0]!.v).toBeCloseTo(0.0254, 9); expect(p.points[0]!.t).toBe(Date.UTC(2020, 0, 1)) })
  test('a bar no Sharpe can reach is said in words', () => { const a = run(example('34-trades-tradingview.csv')), s = { settings: SETTINGS, guessedTries: false, peeked: false }; expect(a.bar === Infinity || a.bar < 30).toBe(true); expect(reasons(a, s).join()).not.toMatch(/∞|Infinity|512/) })
  test('the picture agrees with the rule, and "long enough" is at least 30 results', () => {
    for (let k = 0; k < 60; k++) { const n = [24, 60, 120, 700][k % 4]!, a = run(series(small(track('crash', n, (k % 5), rng(k + 90)))), { tried: 1 + k % 12 }); if (a.why === 'below-line') expect(a.sharpe).toBeLessThan(a.luckLine); expect(a.yearsNeeded * n / a.sample.years).toBeGreaterThanOrEqual(29.99) }
  })
})
