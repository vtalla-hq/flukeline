import { detectDateOrder, parseDate } from '../date'
import { detectNumberFormat, parseNumber } from '../number'
import { ImportError, type Parsed, type Trade } from '../types'

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function parseTradovate(rows: readonly string[][]): Parsed | null {
  if (rows.length < 2) return null
  const h = rows[0]!.map(norm)

  const isOrders =
    h.includes('b/s') &&
    h.includes('contract') &&
    h.includes('product') &&
    (h.includes('status') || h.includes('fill time') || h.includes('fill id'))
  if (isOrders && !h.includes('pnl') && !h.includes('p/l')) {
    throw new ImportError(
      'This is a Tradovate orders export (fills only, no trade P&L). Export the Performance report (Performance.csv) or Position History instead.',
    )
  }

  const isPerf =
    h.includes('buyfillid') &&
    h.includes('sellfillid') &&
    h.includes('boughttimestamp') &&
    h.includes('soldtimestamp') &&
    h.includes('pnl')
  const isPaired =
    h.includes('buy fill id') &&
    h.includes('sell fill id') &&
    h.includes('bought timestamp') &&
    h.includes('sold timestamp') &&
    h.includes('p/l')
  if (!isPerf && !isPaired) return null

  const colSym = isPerf ? h.indexOf('symbol') : h.indexOf('contract')
  const colBuyPrice = isPerf ? h.indexOf('buyprice') : h.indexOf('buy price')
  const colSellPrice = isPerf ? h.indexOf('sellprice') : h.indexOf('sell price')
  const colPnl = isPerf ? h.indexOf('pnl') : h.indexOf('p/l')
  const colBoughtTs = isPerf ? h.indexOf('boughttimestamp') : h.indexOf('bought timestamp')
  const colSoldTs = isPerf ? h.indexOf('soldtimestamp') : h.indexOf('sold timestamp')
  const colCcy = h.indexOf('currency')

  const dataRows = rows.slice(1)
  const dateInfo = detectDateOrder(dataRows.flatMap((r) => [r[colBoughtTs] ?? '', r[colSoldTs] ?? '']))
  const pnlFmt = detectNumberFormat(dataRows.map((r) => r[colPnl] ?? ''))

  const trades: Trade[] = []
  let currency: string | null = pnlFmt.currency
  let skipped = 0

  for (const r of dataRows) {
    const pnl = parseNumber(r[colPnl] ?? '', pnlFmt.decimal)
    if (pnl === null) {
      skipped++
      continue
    }
    if (!currency && colCcy >= 0) {
      const c = (r[colCcy] ?? '').trim().toUpperCase()
      if (c) currency = c
    }

    const boughtTs = parseDate(r[colBoughtTs] ?? '', dateInfo.order)
    const soldTs = parseDate(r[colSoldTs] ?? '', dateInfo.order)
    const buyPrice = colBuyPrice >= 0 ? parseNumber(r[colBuyPrice] ?? '', 'dot') : null
    const sellPrice = colSellPrice >= 0 ? parseNumber(r[colSellPrice] ?? '', 'dot') : null

    let side: 'long' | 'short' | null = null
    let entry: number | null = boughtTs
    let exit: number | null = soldTs

    if (boughtTs !== null && soldTs !== null) {
      if (boughtTs < soldTs) {
        side = 'long'
        entry = boughtTs
        exit = soldTs
      } else if (soldTs < boughtTs) {
        side = 'short'
        entry = soldTs
        exit = boughtTs
      } else if (buyPrice !== null && sellPrice !== null && sellPrice !== buyPrice && pnl !== 0) {
        side = (sellPrice - buyPrice) * pnl > 0 ? 'long' : 'short'
      } else {
        side = 'long'
      }
    }

    trades.push({
      entry,
      exit,
      pnl,
      ret: null,
      fees: null,
      notional: null,
      side,
      symbol: colSym >= 0 ? (r[colSym] ?? '').trim() || null : null,
    })
  }

  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this Tradovate report.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))

  const notes: string[] = ['Tradovate Performance exports exclude commissions; P&L is gross.']
  if (dateInfo.ambiguous) notes.push('Date order was ambiguous; assumed month/day/year.')
  if (skipped > 0) notes.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with missing P&L.`)

  return {
    source: 'tradovate-performance',
    label: 'Tradovate Performance report',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance: null,
    currency,
    notes,
    table: null,
    mapping: null,
  }
}

export function parseNinjaTrader(rows: readonly string[][]): Parsed | null {
  if (rows.length < 2) return null
  const h = rows[0]!.map(norm)

  if (h.includes('instrument') && h.includes('action') && h.includes('e/x') && h.includes('order id') && !h.includes('profit')) {
    throw new ImportError(
      'This is a NinjaTrader executions export (fills only, no trade P&L). Export from Trade Performance -> Trades instead.',
    )
  }

  const colInst = h.indexOf('instrument')
  const colPos = h.indexOf('market pos.')
  const colEntryTime = h.indexOf('entry time')
  const colExitTime = h.indexOf('exit time')
  const colProfit = h.indexOf('profit')

  if (!h.includes('trade number') || colInst === -1 || colPos === -1 || colEntryTime === -1 || colExitTime === -1 || colProfit === -1) {
    return null
  }

  const feeCols = ['commission', 'clearing fee', 'exchange fee', 'ip fee', 'nfa fee']
    .map((name) => h.indexOf(name))
    .filter((idx) => idx >= 0)

  const dataRows = rows.slice(1)
  const dateInfo = detectDateOrder(dataRows.flatMap((r) => [r[colEntryTime] ?? '', r[colExitTime] ?? '']))
  const profitFmt = detectNumberFormat(dataRows.map((r) => r[colProfit] ?? ''))
  const feeFmts = feeCols.map((idx) => detectNumberFormat(dataRows.map((r) => r[idx] ?? '')))

  const trades: Trade[] = []
  const notes: string[] = []
  if (dateInfo.ambiguous) notes.push('Date order was ambiguous; assumed month/day/year.')

  const isPercentMode = profitFmt.hasPercent
  if (isPercentMode) {
    notes.push('NinjaTrader Profit column is in percent mode; imported as per-trade returns.')
  } else if (!profitFmt.currency) {
    notes.push('No currency symbol in NinjaTrader Profit column; verify export was in Currency mode, not points or ticks.')
  }

  let skipped = 0
  for (const r of dataRows) {
    const val = parseNumber(r[colProfit] ?? '', profitFmt.decimal)
    if (val === null) {
      skipped++
      continue
    }

    let feeSum = 0
    let hasAnyFee = false
    for (let i = 0; i < feeCols.length; i++) {
      const fv = parseNumber(r[feeCols[i]!] ?? '', feeFmts[i]!.decimal)
      if (fv !== null) {
        feeSum += Math.abs(fv)
        hasAnyFee = true
      }
    }

    const posRaw = norm(r[colPos] ?? '')
    const side: 'long' | 'short' | null = posRaw === 'long' ? 'long' : posRaw === 'short' ? 'short' : null

    trades.push({
      entry: parseDate(r[colEntryTime] ?? '', dateInfo.order),
      exit: parseDate(r[colExitTime] ?? '', dateInfo.order),
      pnl: isPercentMode ? null : val,
      ret: isPercentMode ? val / 100 : null,
      fees: hasAnyFee ? feeSum : null,
      notional: null,
      side,
      symbol: (r[colInst] ?? '').trim() || null,
    })
  }

  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this NinjaTrader export.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
  if (skipped > 0) notes.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with missing Profit.`)

  return {
    source: 'ninjatrader-trades',
    label: 'NinjaTrader trades',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance: null,
    currency: profitFmt.currency,
    notes,
    table: null,
    mapping: null,
  }
}

export function detectThinkOrSwim(rows: readonly string[][]): void {
  const limit = Math.min(rows.length, 120)
  let sawAccountStatement = false
  let sawTradeHistory = false
  let sawCashBalance = false

  for (let i = 0; i < limit; i++) {
    const r = rows[i]!
    const first = norm(r[0] ?? '')
    if (first.startsWith('account statement for ')) sawAccountStatement = true
    if (first === 'account trade history') sawTradeHistory = true
    if (first === 'cash balance') sawCashBalance = true
    if (norm(r[1] ?? '') === 'exec time' && norm(r[2] ?? '') === 'spread' && norm(r[5] ?? '') === 'pos effect') {
      sawTradeHistory = true
    }
  }

  if ((sawAccountStatement && (sawCashBalance || sawTradeHistory)) || (sawTradeHistory && sawCashBalance)) {
    throw new ImportError(
      'This thinkorswim Account Statement only lists raw fills and symbol totals, not P&L per trade. Export a closed-trades CSV with P&L per trade instead.',
    )
  }
}
