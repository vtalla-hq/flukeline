import type { Parsed, Trade } from '../import/types'

const DAY = 86_400_000, YEAR = 365.25 * DAY
export type Every = 'day' | 'week' | 'month' | 'trade'
export const PER_YEAR: Record<Every, number> = { day: 252, week: 52, month: 12, trade: 100 }

export interface Options {
  /** What one row is, when the file has no dates. */
  every: Every
  /** Trades a year, when trades have no dates. */
  tradesPerYear: number
  /** Extra cost for each trade, in the trade's own unit (money, or a fraction of the position). */
  costPerTrade: number
  /** Extra yearly cost as a fraction, for daily returns and equity curves. */
  costPerYear: number
  /** Yearly return you could have had by just holding, as a fraction. */
  hurdle: number
}
export const NO_EXTRAS: Options = { every: 'day', tradesPerYear: 100, costPerTrade: 0, costPerYear: 0, hurdle: 0 }

/** Evenly judged observations: one per period, or one per day with trades. */
export interface Sample {
  values: number[]
  times: number[] | null
  /** Trades inside each observation. All ones for returns and equity. */
  counts: number[]
  unit: 'fraction' | 'money'
  years: number
  /** False when the length is a guess because there are no dates. */
  dated: boolean
  every: Every
  /** Net result of each trade, in file order, when there are trades. */
  trades: number[] | null
  tradeUnit: 'fraction' | 'money'
  notes: string[]
}

const dayOf = (t: number) => Math.floor(t / DAY)
function wordFor(gap: number): Every { return gap < 4.5 * DAY ? 'day' : gap < 20 * DAY ? 'week' : 'month' }
function medianGap(t: number[]): number {
  const g = t.slice(1).map((x, i) => x - t[i]!).sort((a, b) => a - b)
  return g[g.length >> 1] ?? DAY
}
function span(times: number[], from = times[0]!): number {
  const gap = Math.min(medianGap(times), 31 * DAY)
  return Math.max((times[times.length - 1]! - from + gap) / YEAR, 1 / 365.25)
}

/** Joins everything that happened on one day. `join` combines two values. */
function daily(values: number[], times: number[], join: (a: number, b: number) => number) {
  const v: number[] = [], t: number[] = [], c: number[] = []
  values.forEach((x, i) => {
    const d = dayOf(times[i]!) * DAY, last = t.length - 1
    if (last >= 0 && t[last] === d) { v[last] = join(v[last]!, x); c[last]!++ } else { v.push(x); t.push(d); c.push(1) }
  })
  return { v, t, c }
}
const compound = (a: number, b: number) => (1 + a) * (1 + b) - 1
const add = (a: number, b: number) => a + b
/**
 * What to take off each result so that the average is zero exactly when the record grew as fast as holding did.
 * Compares growth with growth. Taking a compound yearly rate from a plain average would be too harsh.
 */
function holding(v: number[], hurdle: number, years: number): number {
  if (!hurdle) return 0
  let mean = 0, log = 0
  for (const x of v) { mean += x / v.length; log += Math.log1p(x) / v.length }
  return Math.log1p(Math.max(-0.99, hurdle)) * years / v.length + (Number.isFinite(log) ? mean - log : 0)
}

const less = (v: number[], x: number) => (x ? v.map(y => y - x) : v)

function fromSeries(values: number[], times: (number | null)[], o: Options, notes: string[]): Sample {
  let v = values, t: number[] | null = null
  const missing = times.reduce<number>((n, x) => n + (x === null ? 1 : 0), 0)
  if (missing && missing < values.length / 2) {
    notes.push(`Left out ${missing} ${missing === 1 ? 'row' : 'rows'} with no readable date.`)
    v = values = values.filter((_, i) => times[i] !== null); times = times.filter(x => x !== null)
  } else if (missing && missing < values.length) notes.push('Most dates could not be read, so all of them are ignored.')
  const known = values.length > 1 && times.every(x => x !== null)
  if (known) {
    const all = times as number[], d = daily(values, all, compound)
    if (d.v.length < values.length) notes.push(`Joined ${values.length.toLocaleString('en-US')} rows into ${d.v.length.toLocaleString('en-US')} days.`)
    v = d.v; t = d.t
  }
  const every = t && t.length > 1 ? wordFor(medianGap(t)) : o.every
  const years = t && t.length > 1 ? span(t) : v.length / PER_YEAR[o.every]
  const drag = o.costPerYear * years / v.length + holding(v, o.hurdle, years)
  return { values: less(v, drag), times: t, counts: v.map(() => 1), unit: 'fraction', years, dated: !!t, every, trades: null, tradeUnit: 'fraction', notes }
}

function fromTrades(list: Trade[], start: number | null, o: Options, notes: string[]): Sample {
  const has = (k: 'pnl' | 'ret' | 'exit', l = list) => l.filter(x => x[k] !== null)
  const money = has('pnl').length >= has('ret').length
  let usable = has(money ? 'pnl' : 'ret')
  if (usable.length < 2) throw new Error('Fewer than two trades here have a profit or a percentage.')
  const skipped = (n: number, what: string) => notes.push(`Left out ${n} ${n === 1 ? 'trade' : 'trades'} with no ${what}.`)
  if (usable.length < list.length) skipped(list.length - usable.length, money ? 'profit' : 'percentage')
  const closed = has('exit', usable)
  if (closed.length < usable.length && closed.length > usable.length / 2) { skipped(usable.length - closed.length, 'readable exit date'); usable = closed }
  else if (closed.length && closed.length < usable.length) notes.push('Most exit dates could not be read, so all of them are ignored.')
  const net = usable.map(x => (money ? x.pnl! : x.ret!) - o.costPerTrade)
  let values = net, unit: Sample['unit'] = money ? 'money' : 'fraction'
  if (money && start && start > 0) {
    // Measure each trade against the account at the time, so growth doesn't make late trades count for more.
    let balance = start
    const scaled = net.map(x => { const r = x / balance; balance += x; return balance > 0 ? r : NaN })
    if (scaled.every(Number.isFinite)) { values = scaled; unit = 'fraction' }
    else notes.push('The account hits zero along the way, so trades are judged in money, not percent.')
  }
  const dated = usable.length > 1 && usable.every(x => x.exit !== null)
  if (!dated) {
    const years = Math.max(usable.length / o.tradesPerYear, 1 / 365.25)
    return { values: unit === 'fraction' ? less(values, holding(values, o.hurdle, years)) : values, times: null, counts: values.map(() => 1), unit, years, dated, every: 'trade', trades: net, tradeUnit: money ? 'money' : 'fraction', notes }
  }
  const d = daily(values, usable.map(x => x.exit!), add)
  if (d.v.length < values.length) notes.push(`Trades closed on the same day are counted together: ${values.length.toLocaleString('en-US')} trades on ${d.v.length.toLocaleString('en-US')} days.`)
  // An entry long before anything else is a typo or an empty date, not an early start.
  const last = d.t[d.t.length - 1]!, earliest = d.t[0]! - Math.max(last - d.t[0]!, 60 * DAY)
  const first = usable.reduce((a, x) => (x.entry !== null && x.entry >= earliest && x.entry < a ? x.entry : a), d.t[0]!)
  const years = Math.max((last + DAY - first) / YEAR, 1 / 365.25)
  const v = unit === 'fraction' ? less(d.v, holding(d.v, o.hurdle, years)) : d.v
  return { values: v, times: d.t, counts: d.c, unit, years, dated, every: 'day', trades: net, tradeUnit: money ? 'money' : 'fraction', notes }
}

const toReturns = (v: number[]) => v.slice(1).map((x, i) => x / v[i]! - 1)

/** Turns whatever was imported into one clean series. Throws with a plain message when it can't. */
export function prepare(p: Pick<Parsed, 'kind' | 'trades' | 'points' | 'startingBalance'>, o: Options = NO_EXTRAS): Sample {
  const notes: string[] = []
  if (p.kind === 'trades') {
    if (p.trades.length < 2) throw new Error('There need to be at least two closed trades.')
    return fromTrades(p.trades, p.startingBalance, o, notes)
  }
  if (p.points.length < 3) throw new Error('There need to be at least three rows of numbers.')
  let v = p.points.map(x => x.v), t = p.points.map(x => x.t)
  if (p.kind === 'equity') {
    if (v.some(x => !(x > 0))) throw new Error('The equity curve touches zero or goes negative, so percentage moves can\'t be worked out. If it shows profit rather than account value, pick "Trades" and use the profit per trade.')
    // Rows go before the moves are worked out. Dropping one afterwards would lose the move into it.
    const missing = t.filter(x => x === null).length
    if (missing && missing < v.length / 2) { notes.push(`Left out ${missing} ${missing === 1 ? 'row' : 'rows'} with no readable date.`); v = v.filter((_, i) => t[i] !== null); t = t.filter(x => x !== null) }
    if (t.every(x => x !== null)) { const d = daily(v, t as number[], (_, b) => b); v = d.v; t = d.t }
    v = toReturns(v); t = t.slice(1)
    if (v.length < 2) throw new Error('There need to be at least three different days.')
  }
  return fromSeries(v, t, o, notes)
}

/** Several versions side by side, as period returns. */
export function prepareVariants(p: Parsed, o: Options = NO_EXTRAS): { names: string[]; samples: Sample[] } | null {
  if (!p.variants || p.variants.columns.length < 2) return null
  const { names, times, columns } = p.variants
  // Version columns are always returns by now, whatever the file held.
  const samples = columns.map(c => prepare({ kind: 'returns', trades: [], points: c.map((v, i) => ({ t: times[i] ?? null, v })), startingBalance: null }, o))
  return { names, samples }
}
