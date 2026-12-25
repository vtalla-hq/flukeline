import { quantile } from './math'
import { rng } from './random'
import type { Sample } from './prepare'
import { blockLength, resample } from './selection'
import { autocorrelation, evidence, moments, type Moments } from './stats'

export type Status = 'good' | 'careful' | 'bad' | 'info'

export interface Concentration {
  what: 'trades' | 'days' | 'periods'
  /** Best results it takes to add up to the whole profit. */
  toErase: number; usualToErase: number; count: number
  /** Share of the total profit from the best few. */
  top: number; topShare: number; status: Status
}
/** Does the profit hang on a few results? Compared with an ordinary bell curve of the same average and spread. */
export function concentration(s: Sample): Concentration {
  // Days out of the market say nothing about how the profit is spread.
  const items = (s.trades ?? s.values).filter(x => x !== 0).sort((a, b) => b - a), n = items.length, total = items.reduce((a, b) => a + b, 0)
  const im = moments(items)
  const eraser = (v: (i: number) => number, sum: number) => { let k = 0; while (k < n && sum > 0) sum -= v(k++); return k }
  const toErase = eraser(i => items[i]!, total)
  const usualToErase = eraser(i => im.mean + im.sd * quantile(1 - (i + 0.5) / n), im.mean * n)
  const top = Math.min(n, Math.max(3, Math.round(n * 0.01)))
  const topShare = total > 0 ? items.slice(0, top).reduce((a, b) => a + b, 0) / total : NaN
  const status: Status = total <= 0 || usualToErase < 10 ? 'info' : toErase <= Math.max(2, usualToErase * 0.35) ? 'bad' : toErase <= Math.max(5, usualToErase * 0.6) ? 'careful' : 'good'
  return { what: s.trades ? 'trades' : s.every === 'day' ? 'days' : 'periods', toErase, usualToErase, count: n, top, topShare, status }
}

export interface Part { total: number; mean: number; sharpe: number; z: number; from: number | null; to: number | null }
export interface Halves { first: Part; second: Part; gap: number; status: Status }
const part = (s: Sample, from: number, to: number): Part => {
  const v = s.values.slice(from, to), m = moments(v)
  return { total: m.mean * m.n, mean: m.mean, sharpe: m.sharpe * Math.sqrt(s.values.length / s.years), z: evidence(v, m).z, from: s.times?.[from] ?? null, to: s.times?.[to - 1] ?? null }
}
export function halves(s: Sample): Halves {
  const mid = s.values.length >> 1, first = part(s, 0, mid), second = part(s, mid, s.values.length)
  const a = moments(s.values.slice(0, mid)), b = moments(s.values.slice(mid))
  const gap = (a.mean - b.mean) / Math.sqrt(a.sd ** 2 / a.n + b.sd ** 2 / b.n) || 0
  const status: Status = second.mean <= 0 && first.mean > 0 && gap > 1.5 ? 'bad' : second.mean <= 0 || first.mean <= 0 || Math.abs(gap) > 2 ? 'careful' : 'good'
  return { first, second, gap, status }
}

export function byYear(s: Sample): { year: number; total: number; count: number }[] {
  if (!s.times) return []
  const out = new Map<number, { year: number; total: number; count: number }>()
  s.times.forEach((t, i) => {
    const year = new Date(t).getUTCFullYear(), e = out.get(year) ?? { year, total: 0, count: 0 }
    e.total += s.values[i]!; e.count++; out.set(year, e)
  })
  return [...out.values()]
}

/** 90% range for the yearly Sharpe from the stationary bootstrap. */
export function sharpeRange(s: Sample, draws = s.values.length > 20_000 ? 200 : 1000): [number, number] {
  const v = s.values, n = v.length, block = Math.max(blockLength(v), blockLength(v.map(x => x * x))), idx = new Int32Array(n), r = rng(20261), out: number[] = []
  for (let d = 0; d < draws; d++) {
    resample(idx, block, r)
    let a = 0, q = 0
    for (let i = 0; i < n; i++) { const x = v[idx[i]!]!; a += x; q += x * x }
    const sd = Math.sqrt(Math.max(0, q / n - (a / n) ** 2))
    out.push(sd > 0 ? a / n / sd * Math.sqrt(n / s.years) : 0)
  }
  out.sort((a, b) => a - b)
  return [out[Math.floor(draws * 0.05)]!, out[Math.floor(draws * 0.95)]!]
}

export interface Warning { id: string; serious: boolean; title: string; detail: string }
const pct = (x: number) => `${Math.round(x * 100)}%`
export const TOO_GOOD = 3

/** Things that make a backtest untrustworthy however good the maths looks. None of these proves a bug. */
export function warnings(s: Sample, m: Moments, sharpeLow: number): Warning[] {
  const out: Warning[] = [], v = s.values, n = v.length
  const warn = (id: string, serious: boolean, title: string, detail: string) => out.push({ id, serious, title, detail })
  const yearly = m.sharpe * Math.sqrt(n / s.years)
  if (yearly > TOO_GOOD && sharpeLow > 2 && n >= 30) warn('too-good', true, `A yearly Sharpe of ${yearly.toFixed(1)} is rare`, 'Results this smooth usually come from a mistake: using a price before it was known, filling at prices nobody could get, or leaving out costs.')
  const items = s.trades ?? v, active = items.filter(x => x !== 0), wins = active.filter(x => x > 0).length / (active.length || 1), im = s.trades ? moments(items) : m
  if (active.length >= 20 && wins === 1) warn('no-losses', true, 'It never loses', 'Check that losing trades are closed and included. Open losers often go missing from exports.')
  else if (active.length >= 20 && (s.trades ? wins > 0.85 : wins > 0.75) && im.skew < -1) warn('small-wins', true, 'Many small wins, a few big losses', `It wins ${pct(wins)} of the time, but the losses are far bigger. Records like this look safe until the rare bad one shows up, and yours may not have shown up yet.`)
  const ac = autocorrelation(v, 1, m)
  if (n >= 50 && ac > Math.max(0.2, 2.6 / Math.sqrt(n))) warn('smooth', ac > 0.4, 'Each result leans on the one before', 'That often means stale prices, overlapping trades or a smoothed equity curve. The verdict already allows for it, but check where it comes from.')
  const live = moments(v.filter(x => x !== 0))
  let big = 0; for (let i = 1; i < n; i++) if (Math.abs(v[i]!) > Math.abs(v[big]!)) big = i
  const size = Math.abs(v[big]! - live.mean) / live.sd
  if (live.n >= 50 && size > 15) warn('jump', size > 25, `One result is ${Math.round(size)} times the usual size`, `${s.times ? `Look at ${new Date(s.times[big]!).toISOString().slice(0, 10)}. ` : `Look at row ${big + 1}. `}It could be a bad price, a stock split, or a deposit counted as profit.`)
  if (s.trades ? s.tradeUnit === 'fraction' && s.trades.some(x => x < -1.001) : v.some(x => x <= -1)) warn('wiped', true, 'It loses more than everything in one go', `A loss of ${s.trades ? 'more than 100% on one trade' : '100% or more in one period'} means the units are off, or the account would be gone.`)
  if (s.unit === 'fraction' && s.every === 'day' && !s.trades && m.sd > 0.12) warn('units', true, `A normal day here moves ${pct(m.sd)}`, 'Check whether the file is in percent rather than fractions.')
  const seen = new Map<number, number>(); let same = 0
  for (const x of items) if (x !== 0) { const c = (seen.get(x) ?? 0) + 1; seen.set(x, c); same = Math.max(same, c) }
  if (active.length >= 50 && same / active.length > 0.25 && !s.trades) warn('repeats', true, `The same number shows up ${pct(same / active.length)} of the time`, 'Real returns rarely repeat exactly. This can be filled-in or placeholder data.')
  if (s.times && n > 20) {
    const g = s.times.slice(1).map((t, i) => t - s.times![i]!), sorted = [...g].sort((a, b) => a - b), mid = sorted[g.length >> 1]!, at = g.indexOf(sorted[g.length - 1]!)
    if (!s.trades && g[at]! > Math.max(mid * 12, 12 * 86_400_000)) warn('gap', false, `There's a hole of ${Math.round(g[at]! / 86_400_000)} days`, `Nothing between ${new Date(s.times[at]!).toISOString().slice(0, 10)} and ${new Date(s.times[at + 1]!).toISOString().slice(0, 10)}. Check that no data is missing.`)
  }
  return out
}
