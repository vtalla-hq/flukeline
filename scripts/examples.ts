/** Writes the made-up example files in public/examples. Run with `npx vite-node scripts/examples.ts`. */
import { mkdirSync, writeFileSync } from 'node:fs'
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
