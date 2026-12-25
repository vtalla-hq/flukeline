/** Writes the made-up example files in public/examples. Run with `npm run samples`. */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseFile } from '../src/import'
import { normals, rng } from '../src/engine/random'
import { noise, track } from '../src/engine/simulate'
import { moments } from '../src/engine/stats'

mkdirSync('public/examples', { recursive: true })
const DAY = 86_400_000
function weekdays(from: string, n: number): string[] {
  const out: string[] = []
  for (let t = Date.parse(from + 'T00:00:00Z'); out.length < n; t += DAY) { const d = new Date(t).getUTCDay(); if (d && d < 6) out.push(new Date(t).toISOString().slice(0, 10)) }
  return out
}
const csv = (name: string, head: string, rows: string[]) => writeFileSync(`public/examples/${name}`, [head, ...rows].join('\n') + '\n')

{ // The best of 200 strategies with no edge.
  const r = rng(11), n = 1008, all = Array.from({ length: 200 }, () => track('rough', n, 0, r)), best = all.reduce((a, b) => (moments(b).sharpe > moments(a).sharpe ? b : a)), d = weekdays('2022-01-03', n)
  csv('best-of-200.csv', 'date,return', d.map((x, i) => `${x},${(best[i]! * 0.008).toFixed(6)}`))
}
{ // A strategy with a real edge: a true yearly Sharpe of 2 over eight years.
  const n = 2016, x = track('rough', n, 2, rng(5)), d = weekdays('2018-01-01', n)
  let v = 25_000
  csv('steady-edge.csv', 'date,equity', d.map((t, i) => { v *= 1 + x[i]! * 0.007; return `${t},${v.toFixed(2)}` }))
}
{ // 34 trades in the shape of a TradingView list of trades.
  const r = rng(21), z = normals(r), d = weekdays('2025-02-03', 220), rows: string[] = []
  let cum = 0, price = 100
  for (let i = 0; i < 34; i++) {
    const a = i * 6 + Math.floor(r() * 2), b = a + 1 + Math.floor(r() * 3), move = r() < 0.62 ? Math.abs(z()) * 0.018 : -Math.abs(z()) * 0.017, qty = Math.floor(10_000 / price), out = price * (1 + move)
    const pnl = (Number(out.toFixed(2)) - Number(price.toFixed(2))) * qty; cum += pnl
    const tail = `${qty},${pnl.toFixed(2)},${(pnl / (price * qty) * 100).toFixed(2)},${cum.toFixed(2)},${(cum / 100).toFixed(2)}`
    rows.push(`${i + 1},Entry long,${d[a]} 09:30,Long,${price.toFixed(2)},${tail}`, `${i + 1},Exit long,${d[b]} 15:45,Close,${out.toFixed(2)},${tail}`)
    price = out * (1 + z() * 0.01)
  }
  csv('34-trades-tradingview.csv', 'Trade #,Type,Date/Time,Signal,Price USD,Position size (qty),Net P&L USD,Net P&L %,Cumulative P&L USD,Cumulative P&L %', rows)
}
{ // Look-ahead: it trades each day partly knowing how the day ends.
  const r = rng(8), z = normals(r), n = 756, day = noise('rough', n, r, z), d = weekdays('2023-01-02', n)
  csv('knows-the-future.csv', 'date,return', d.map((t, i) => { const peek = day[i]! + 1.1 * z(); return `${t},${(Math.sign(peek) * day[i]! * 0.01).toFixed(6)}` }))
}
{ // 24 settings of one idea with no edge.
  const r = rng(33), n = 1008, shared = noise('rough', n, r), d = weekdays('2022-01-03', n)
  const cols = Array.from({ length: 24 }, () => { const own = noise('fat', n, r); return own.map((x, i) => (Math.sqrt(0.5) * x + Math.sqrt(0.5) * shared[i]!) * 0.008) })
  const names = cols.map((_, i) => `fast ${5 + (i % 6) * 5} slow ${50 + Math.floor(i / 6) * 50}`)
  csv('24-versions.csv', `date,${names.join(',')}`, d.map((t, i) => `${t},${cols.map(c => c[i]!.toFixed(6)).join(',')}`))
}
/** Trades in the shape of a plain journal: entry, exit and profit in dollars. */
function journal(name: string, from: string, days: number, count: number, pnl: (i: number, when: number) => number) {
  const d = weekdays(from, days), rows: string[] = []
  for (let i = 0; i < count; i++) { const a = Math.floor(i * (days - 1) / count); rows.push(`${d[a]} 10:00,${d[a]} 15:30,${pnl(i, a / days).toFixed(2)}`) }
  csv(name, 'Entry time,Exit time,Profit', rows)
}
{ // Buys dips. A modest true edge, found after a few tries: the kind of case nobody can settle.
  const x = noise('fat', 420, rng(64)); journal('dip-buyer.csv', '2021-01-04', 1040, 420, i => x[i]! * 180 + 15)
}
{ // Takes small profits quickly and lets losers run. The average is truly zero before any luck.
  const r = rng(8), z = normals(r); journal('grid-scalper.csv', '2023-01-02', 520, 600, () => (r() < 0.975 ? 42 + z() * 14 : -1400 - Math.abs(z()) * 298))
}
{ // Noise, plus five huge days that make all of the money.
  const n = 1095, r = rng(29), x = noise('rough', n, r), d = weekdays('2021-01-04', n), big = [212, 405, 406, 611, 874]
  csv('crypto-momentum.csv', 'date,return', d.map((t, i) => `${t},${(x[i]! * 0.016 - 0.0004 + (big.includes(i) ? 0.19 : 0)).toFixed(6)}`))
}
{ // Many small trades with a real pattern that is smaller than the cost of trading it.
  const x = noise('fat', 1500, rng(41)); journal('opening-breakout.csv', '2020-01-06', 1500, 1500, i => x[i]! * 38 + 4.2)
}
{ // A real edge that stops halfway.
  const n = 1512, x = noise('fat', n, rng(2)), d = weekdays('2019-01-07', n)
  let v = 50_000
  csv('stopped-working.csv', 'date,equity', d.map((t, i) => { v *= 1 + (x[i]! + (i < n / 2 ? 0.17 : -0.03)) * 0.008; return `${t},${v.toFixed(2)}` }))
}
{ // A true yearly Sharpe of 1.8, with the last quarter kept back.
  const n = 1512, x = track('fat', n, 1.8, rng(75)), d = weekdays('2019-06-03', n)
  csv('kept-a-year-back.csv', 'date,return', d.map((t, i) => `${t},${(x[i]! * 0.006).toFixed(6)}`))
}
{ // Loses a little on average.
  const x = noise('fat', 260, rng(88)); journal('news-fader.csv', '2023-06-05', 520, 260, i => x[i]! * 150 - 14)
}

{ // Small line previews for the front page, drawn from the files themselves.
  const out: Record<string, number[]> = {}
  for (const f of readdirSync('public/examples')) {
    const p = parseFile(readFileSync(`public/examples/${f}`), f), v: number[] = [0]
    if (p.kind === 'trades') for (const t of p.trades) v.push(v.at(-1)! + t.pnl!)
    else if (p.kind === 'equity') { v.length = 0; for (const x of p.points) v.push(x.v) }
    // Several versions: show the one that did best, as the verdict does.
    else { const cols = p.variants?.columns ?? [p.points.map(x => x.v)], best = cols.reduce((a, b) => (moments(b).sharpe > moments(a).sharpe ? b : a)); for (const x of best) v.push((1 + v.at(-1)!) * (1 + x) - 1) }
    const lo = Math.min(...v), hi = Math.max(...v); out[f] = Array.from({ length: 60 }, (_, i) => Math.round((v[Math.round(i / 59 * (v.length - 1))]! - lo) / (hi - lo) * 100))
  }
  writeFileSync('src/data/previews.json', JSON.stringify(out) + '\n')
}
