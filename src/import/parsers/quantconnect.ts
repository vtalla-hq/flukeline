import { parseDate } from '../date'
import { detectNumberFormat, extractCurrencyFromValue, parseLooseNumber, parseNumber } from '../number'
import { ImportError, type Parsed, type Point, type Trade } from '../types'

function getProp(obj: unknown, key: string): unknown {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined
  const rec = obj as Record<string, unknown>
  if (Object.prototype.hasOwnProperty.call(rec, key)) return rec[key]
  const lower = key.toLowerCase()
  for (const k of Object.keys(rec)) {
    if (k.toLowerCase() === lower) return rec[k]
  }
  return undefined
}

function asNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string') return parseLooseNumber(v)
  return null
}

function parseQcDirection(v: unknown): 'long' | 'short' | null {
  if (v === 0) return 'long'
  if (v === 1) return 'short'
  if (typeof v === 'string') {
    const s = v.trim().toLowerCase()
    if (s === '0' || s === 'long' || s === 'buy') return 'long'
    if (s === '1' || s === 'short' || s === 'sell') return 'short'
  }
  return null
}

function extractQcSymbol(trade: unknown): string | null {
  const syms = getProp(trade, 'symbols')
  if (Array.isArray(syms) && syms.length > 0) {
    const first = syms[0]
    if (typeof first === 'string') return first.trim() || null
    const val = getProp(first, 'value') ?? getProp(first, 'permtick')
    if (typeof val === 'string') return val.trim() || null
  }
  const single = getProp(trade, 'symbol')
  if (typeof single === 'string') return single.trim() || null
  if (single && typeof single === 'object') {
    const val = getProp(single, 'value') ?? getProp(single, 'permtick')
    if (typeof val === 'string') return val.trim() || null
  }
  return null
}

function extractEquitySeries(strategyEquity: unknown): {
  points: Point[]
  firstOpen: number | null
  currency: string | null
} {
  const series = getProp(strategyEquity, 'series')
  const eq = getProp(series, 'Equity')
  const unit = getProp(eq, 'unit')
  const currency = typeof unit === 'string' ? extractCurrencyFromValue(unit) : null
  const values = getProp(eq, 'values')
  const points: Point[] = []
  let firstOpen: number | null = null

  if (Array.isArray(values)) {
    for (const item of values) {
      if (Array.isArray(item)) {
        if (item.length >= 5) {
          const ts = asNum(item[0])
          const open = asNum(item[1])
          const close = asNum(item[4])
          if (firstOpen === null && open !== null) firstOpen = open
          if (ts !== null && close !== null) points.push({ t: ts * 1000, v: close })
        } else if (item.length >= 2) {
          const ts = asNum(item[0])
          const val = asNum(item[1])
          if (ts !== null && val !== null) points.push({ t: ts * 1000, v: val })
        }
      } else if (item && typeof item === 'object') {
        const ts = asNum(getProp(item, 'x'))
        const val = asNum(getProp(item, 'y'))
        if (ts !== null && val !== null) points.push({ t: ts * 1000, v: val })
      }
    }
  }
  points.sort((a, b) => (a.t ?? 0) - (b.t ?? 0))
  return { points, firstOpen, currency }
}

function extractReturnSeries(strategyEquity: unknown): Point[] {
  const series = getProp(strategyEquity, 'series')
  const retSeries = getProp(series, 'Return') ?? getProp(series, 'Daily Performance')
  const values = getProp(retSeries, 'values')
  const unit = getProp(retSeries, 'unit')
  const isPct = typeof unit === 'string' ? unit.includes('%') : true
  const points: Point[] = []

  if (Array.isArray(values)) {
    for (const item of values) {
      let ts: number | null = null
      let val: number | null = null
      if (Array.isArray(item) && item.length >= 2) {
        ts = asNum(item[0])
        val = asNum(item[1])
      } else if (item && typeof item === 'object') {
        ts = asNum(getProp(item, 'x'))
        val = asNum(getProp(item, 'y'))
      }
      if (ts !== null && val !== null) {
        points.push({ t: ts * 1000, v: isPct ? val / 100 : val })
      }
    }
  }
  points.sort((a, b) => (a.t ?? 0) - (b.t ?? 0))
  return points
}

function inferNotional(entryPrice: number | null, exitPrice: number | null, qty: number | null, grossPnl: number | null): number | null {
  if (entryPrice === null || qty === null || entryPrice <= 0 || qty === 0) return null
  const absQty = Math.abs(qty)
  if (exitPrice !== null && grossPnl !== null) {
    const diff = Math.abs(exitPrice - entryPrice)
    if (diff > 1e-9 && Math.abs(grossPnl) > 1e-9) {
      const impliedMult = Math.abs(grossPnl) / (diff * absQty)
      // If multiplier is cleanly close to an integer or 1 (e.g. 1, 2, 5, 10, 20, 50, 100), use it
      const rounded = Math.round(impliedMult)
      if (rounded >= 1 && Math.abs(impliedMult - rounded) / rounded < 0.02) {
        return entryPrice * absQty * rounded
      }
    }
  }
  return entryPrice * absQty
}

export function parseQuantConnectJson(text: string): Parsed | null {
  let obj: unknown
  try {
    obj = JSON.parse(text)
  } catch {
    throw new ImportError("This JSON file is damaged or incomplete and couldn't be parsed.")
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null

  const charts = getProp(obj, 'charts')
  const strategyEquity = getProp(charts, 'Strategy Equity')
  const totalPerf = getProp(obj, 'totalPerformance')
  const closedTrades = getProp(totalPerf, 'closedTrades')

  if (!strategyEquity && !Array.isArray(closedTrades)) return null

  const stats = getProp(obj, 'statistics')
  let startingBalance = asNum(getProp(stats, 'Start Equity'))

  const eqInfo = strategyEquity ? extractEquitySeries(strategyEquity) : { points: [], firstOpen: null, currency: null }
  if (startingBalance === null && eqInfo.firstOpen !== null) {
    startingBalance = eqInfo.firstOpen
  }

  if (Array.isArray(closedTrades) && closedTrades.length > 0) {
    const trades: Trade[] = []
    for (const raw of closedTrades) {
      if (!raw || typeof raw !== 'object') continue
      const grossPnl = asNum(getProp(raw, 'profitLoss'))
      if (grossPnl === null) continue
      const feesRaw = asNum(getProp(raw, 'totalFees'))
      const fees = feesRaw !== null ? Math.abs(feesRaw) : 0
      const netPnl = grossPnl - fees

      const entryStr = getProp(raw, 'entryTime')
      const exitStr = getProp(raw, 'exitTime')
      const entry = typeof entryStr === 'string' ? parseDate(entryStr, 'ymd') : null
      const exit = typeof exitStr === 'string' ? parseDate(exitStr, 'ymd') : null
      const entryPrice = asNum(getProp(raw, 'entryPrice'))
      const exitPrice = asNum(getProp(raw, 'exitPrice'))
      const qty = asNum(getProp(raw, 'quantity'))

      trades.push({
        entry,
        exit,
        pnl: netPnl,
        ret: null,
        fees: feesRaw !== null ? fees : null,
        notional: inferNotional(entryPrice, exitPrice, qty, grossPnl),
        side: parseQcDirection(getProp(raw, 'direction')),
        symbol: extractQcSymbol(raw),
      })
    }

    if (trades.length > 0) {
      trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
      // Legacy JSON lacks Start Equity & candle open; infer from first equity point if timestamp matches first trade exit
      if (startingBalance === null && eqInfo.points.length > 0) {
        const p0 = eqInfo.points[0]!
        const t0 = trades[0]!
        if (p0.t !== null && t0.exit !== null && p0.t === t0.exit && t0.pnl !== null) {
          startingBalance = p0.v - t0.pnl
        }
      }
      return {
        source: 'quantconnect-json',
        label: 'QuantConnect backtest',
        kind: 'trades',
        trades,
        points: [],
        variants: null,
        startingBalance,
        currency: eqInfo.currency,
        notes: [],
        table: null,
        mapping: null,
      }
    }
  }

  if (eqInfo.points.length > 0) {
    return {
      source: 'quantconnect-json',
      label: 'QuantConnect equity curve',
      kind: 'equity',
      trades: [],
      points: eqInfo.points,
      variants: null,
      startingBalance: startingBalance ?? eqInfo.points[0]!.v,
      currency: eqInfo.currency,
      notes: [],
      table: null,
      mapping: null,
    }
  }

  const retPoints = strategyEquity ? extractReturnSeries(strategyEquity) : []
  if (retPoints.length > 0) {
    return {
      source: 'quantconnect-json',
      label: 'QuantConnect returns',
      kind: 'returns',
      trades: [],
      points: retPoints,
      variants: null,
      startingBalance,
      currency: eqInfo.currency,
      notes: [],
      table: null,
      mapping: null,
    }
  }

  throw new ImportError('No closed trades or equity data were found in this QuantConnect JSON file.')
}

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function parseQuantConnectCsv(rows: readonly string[][]): Parsed | null {
  if (rows.length < 2) return null
  const h = rows[0]!.map(norm)

  // Reject QuantConnect orders.csv (fills only)
  if (
    h.length === 8 &&
    h[0] === 'time' &&
    h[1] === 'symbol' &&
    h[2] === 'price' &&
    h[3] === 'quantity' &&
    h[4] === 'type' &&
    h[5] === 'status' &&
    h[6] === 'value' &&
    h[7] === 'tag'
  ) {
    throw new ImportError(
      'This is a QuantConnect orders export (fills only, no trade P&L). Export Trades (trades.csv) or the full backtest JSON instead.',
    )
  }

  // Match QuantConnect trades.csv
  const colEntry = h.indexOf('entry time')
  const colExit = h.indexOf('exit time')
  const colSyms = h.indexOf('symbols')
  const colDir = h.indexOf('direction')
  const colEntryPrice = h.indexOf('entry price')
  const colExitPrice = h.indexOf('exit price')
  const colQty = h.indexOf('quantity')
  const colPnl = h.indexOf('p&l')
  const colFees = h.indexOf('fees')

  if (colEntry === -1 || colExit === -1 || colSyms === -1 || colPnl === -1 || colFees === -1) {
    return null
  }

  const dataRows = rows.slice(1)
  const pnlFmt = detectNumberFormat(dataRows.map((r) => r[colPnl] ?? ''))
  const feesFmt = detectNumberFormat(dataRows.map((r) => r[colFees] ?? ''))

  const trades: Trade[] = []
  let skipped = 0

  for (const r of dataRows) {
    const gross = parseNumber(r[colPnl] ?? '', pnlFmt.decimal)
    if (gross === null) {
      skipped++
      continue
    }
    const feesVal = parseNumber(r[colFees] ?? '', feesFmt.decimal)
    const fees = feesVal !== null ? Math.abs(feesVal) : 0
    const entry = parseDate(r[colEntry] ?? '', 'ymd')
    const exit = parseDate(r[colExit] ?? '', 'ymd')
    const entryPrice = colEntryPrice >= 0 ? parseNumber(r[colEntryPrice] ?? '', 'dot') : null
    const exitPrice = colExitPrice >= 0 ? parseNumber(r[colExitPrice] ?? '', 'dot') : null
    const qty = colQty >= 0 ? parseNumber(r[colQty] ?? '', 'dot') : null
    const sym = (r[colSyms] ?? '').trim() || null

    trades.push({
      entry,
      exit,
      pnl: gross - fees,
      ret: null,
      fees: feesVal !== null ? fees : null,
      notional: inferNotional(entryPrice, exitPrice, qty, gross),
      side: parseQcDirection(colDir >= 0 ? r[colDir] : null),
      symbol: sym,
    })
  }

  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this QuantConnect trades CSV.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))

  const notes = skipped > 0 ? [`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with missing P&L.`] : []
  return {
    source: 'quantconnect-trades',
    label: 'QuantConnect trades',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance: null,
    currency: pnlFmt.currency,
    notes,
    table: null,
    mapping: null,
  }
}
