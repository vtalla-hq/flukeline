import { detectDateOrder, parseDate } from '../date'
import { detectNumberFormat, extractCurrencyFromHeader, parseLooseNumber, parseNumber } from '../number'
import { ImportError, type Parsed, type Trade } from '../types'
import type { XlsxWorkbook } from '../xlsx'

interface TvColumns {
  tradeNum: number
  type: number
  date: number
  signal: number
  price: number
  qty: number
  value: number
  pnl: number
  pnlPct: number
  currency: string | null
}

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function matchTradingViewHeader(headers: readonly string[]): TvColumns | null {
  let tradeNum = -1
  let type = -1
  let date = -1
  let signal = -1
  let price = -1
  let qty = -1
  let value = -1
  let pnl = -1
  let pnlPct = -1
  let currency: string | null = null

  for (let i = 0; i < headers.length; i++) {
    const raw = headers[i] ?? ''
    const h = norm(raw)
    if (tradeNum === -1 && (h === 'trade #' || h === 'trade number' || h === 'n° du trade' || h === 'trade no.')) {
      tradeNum = i
    } else if (type === -1 && (h === 'type')) {
      type = i
    } else if (date === -1 && (h === 'date and time' || h === 'date/time' || h === 'date et heure')) {
      date = i
    } else if (signal === -1 && h === 'signal') {
      signal = i
    } else if (price === -1 && (h === 'price' || h.startsWith('price ') || h.startsWith('prix'))) {
      price = i
      if (!currency) currency = extractCurrencyFromHeader(raw)
    } else if (qty === -1 && (h === 'position size (qty)' || h === 'contracts' || h === 'position size' || h === 'size (qty)')) {
      qty = i
    } else if (value === -1 && h === 'position size (value)') {
      value = i
    } else if (!h.startsWith('cum') && !h.startsWith('favorable') && !h.startsWith('adverse') && !h.startsWith('run-up') && !h.startsWith('drawdown')) {
      if (pnlPct === -1 && (h === 'net p&l %' || h === 'p&l %' || h === 'profit %' || h === 'net pnl %')) {
        pnlPct = i
      } else if (
        pnl === -1 &&
        (h === 'net p&l' || h.startsWith('net p&l ') || h === 'p&l' || h.startsWith('p&l ') || h === 'profit' || h.startsWith('profit ') || h.startsWith('net pnl'))
      ) {
        pnl = i
        currency = extractCurrencyFromHeader(raw) ?? currency
      }
    }
  }

  if (tradeNum === -1 || type === -1 || date === -1 || pnl === -1) return null
  if (signal === -1 && pnlPct === -1) return null
  return { tradeNum, type, date, signal, price, qty, value, pnl, pnlPct, currency }
}

interface TvGroup {
  id: string
  numId: number
  entryRow?: string[]
  exitRow?: string[]
}

function isOpenSignal(sig: string): boolean {
  const s = sig.trim().toLowerCase()
  return s === 'open' || s === 'ouvert' || s === 'ouverte'
}

function parseSide(typeCell: string): 'long' | 'short' | null {
  const t = typeCell.toLowerCase()
  if (t.includes('long') || t.includes('achat')) return 'long'
  if (t.includes('short') || t.includes('vente')) return 'short'
  return null
}

export function parseTradingViewRows(
  rows: readonly string[][],
  meta?: { startingBalance?: number | null; currency?: string | null; symbol?: string | null },
): Parsed | null {
  if (rows.length < 2) return null
  const headerRow = rows[0]!
  const cols = matchTradingViewHeader(headerRow)
  if (!cols) return null

  const dataRows = rows.slice(1)
  const datesCol = dataRows.map((r) => r[cols.date] ?? '')
  const dateInfo = detectDateOrder(datesCol)
  const pnlFmt = detectNumberFormat(dataRows.map((r) => r[cols.pnl] ?? ''))
  const pctFmt = cols.pnlPct >= 0 ? detectNumberFormat(dataRows.map((r) => r[cols.pnlPct] ?? '')) : null
  const priceFmt = cols.price >= 0 ? detectNumberFormat(dataRows.map((r) => r[cols.price] ?? '')) : null
  const qtyFmt = cols.qty >= 0 ? detectNumberFormat(dataRows.map((r) => r[cols.qty] ?? '')) : null
  const valFmt = cols.value >= 0 ? detectNumberFormat(dataRows.map((r) => r[cols.value] ?? '')) : null

  const groups = new Map<string, TvGroup>()
  const notes: string[] = []
  if (dateInfo.ambiguous) {
    notes.push('Date order was ambiguous; assumed month/day/year.')
  }

  for (const r of dataRows) {
    const id = (r[cols.tradeNum] ?? '').trim()
    if (!id) continue
    const typeVal = (r[cols.type] ?? '').trim().toLowerCase()
    if (!typeVal) continue

    let g = groups.get(id)
    if (!g) {
      g = { id, numId: Number(id) || 0 }
      groups.set(id, g)
    }

    if (typeVal.startsWith('entry') || typeVal.startsWith('entr')) {
      g.entryRow = r
    } else if (typeVal.startsWith('exit') || typeVal.startsWith('sortie')) {
      g.exitRow = r
    } else if (!g.exitRow) {
      g.exitRow = r
    }
  }

  const tradesWithOrder: { trade: Trade; numId: number }[] = []
  let openSkipped = 0
  let badSkipped = 0

  for (const g of groups.values()) {
    if (!g.exitRow) {
      openSkipped++
      continue
    }
    const sig = cols.signal >= 0 ? (g.exitRow[cols.signal] ?? '') : ''
    const exitDateRaw = (g.exitRow[cols.date] ?? '').trim()
    if (isOpenSignal(sig) || !exitDateRaw) {
      openSkipped++
      continue
    }

    const exitTime = parseDate(exitDateRaw, dateInfo.order)
    const entryDateRaw = g.entryRow ? (g.entryRow[cols.date] ?? '').trim() : ''
    const entryTime = entryDateRaw ? parseDate(entryDateRaw, dateInfo.order) : null

    const pnlRaw = (g.exitRow[cols.pnl] ?? '').trim() || (g.entryRow ? (g.entryRow[cols.pnl] ?? '').trim() : '')
    const pnl = parseNumber(pnlRaw, pnlFmt.decimal)

    let ret: number | null = null
    if (cols.pnlPct >= 0 && pctFmt) {
      const pctRaw = (g.exitRow[cols.pnlPct] ?? '').trim() || (g.entryRow ? (g.entryRow[cols.pnlPct] ?? '').trim() : '')
      const pctVal = parseNumber(pctRaw, pctFmt.decimal)
      if (pctVal !== null) ret = pctVal / 100
    }

    if (pnl === null && ret === null) {
      badSkipped++
      continue
    }

    let notional: number | null = null
    const srcRow = g.entryRow ?? g.exitRow
    if (cols.value >= 0 && valFmt) {
      const v = parseNumber(srcRow[cols.value] ?? '', valFmt.decimal)
      if (v !== null && v > 0) notional = Math.abs(v)
    }
    if (notional === null && cols.price >= 0 && cols.qty >= 0 && priceFmt && qtyFmt) {
      const p = parseNumber(srcRow[cols.price] ?? '', priceFmt.decimal)
      const q = parseNumber(srcRow[cols.qty] ?? '', qtyFmt.decimal)
      if (p !== null && q !== null && p > 0 && q !== 0) {
        notional = Math.abs(p * q)
      }
    }

    const side = parseSide(g.entryRow?.[cols.type] ?? g.exitRow[cols.type] ?? '')

    tradesWithOrder.push({
      numId: g.numId,
      trade: {
        entry: entryTime,
        exit: exitTime,
        pnl,
        ret,
        fees: null,
        notional,
        side,
        symbol: meta?.symbol ?? null,
      },
    })
  }

  if (openSkipped > 0) {
    notes.push(`Skipped ${openSkipped} open ${openSkipped === 1 ? 'trade' : 'trades'}.`)
  }
  if (badSkipped > 0) {
    notes.push(`Skipped ${badSkipped} ${badSkipped === 1 ? 'trade' : 'trades'} with missing P&L.`)
  }

  if (tradesWithOrder.length === 0) {
    throw new ImportError('No closed trades were found in this TradingView export.')
  }

  tradesWithOrder.sort((a, b) => {
    const ta = a.trade.exit ?? Number.MAX_SAFE_INTEGER
    const tb = b.trade.exit ?? Number.MAX_SAFE_INTEGER
    if (ta !== tb) return ta - tb
    return a.numId - b.numId
  })

  return {
    source: 'tradingview-trades',
    label: 'TradingView list of trades',
    kind: 'trades',
    trades: tradesWithOrder.map((x) => x.trade),
    points: [],
    variants: null,
    startingBalance: meta?.startingBalance ?? null,
    currency: cols.currency ?? meta?.currency ?? pnlFmt.currency ?? null,
    notes,
    table: null,
    mapping: null,
  }
}

export function parseTradingViewXlsx(wb: XlsxWorkbook): Parsed | null {
  let tradeSheet = wb.sheets.find((s) => norm(s.name) === 'list of trades')
  if (!tradeSheet) {
    tradeSheet = wb.sheets.find((s) => s.rows.length >= 2 && matchTradingViewHeader(s.rows[0]!) !== null)
  }
  if (!tradeSheet) return null

  let startingBalance: number | null = null
  let currency: string | null = null
  let symbol: string | null = null

  const propSheet = wb.sheets.find((s) => norm(s.name) === 'properties')
  if (propSheet) {
    for (const r of propSheet.rows) {
      const k = norm(r[0] ?? '')
      const v = (r[1] ?? '').trim()
      if (!v) continue
      if (k === 'initial capital') {
        startingBalance = parseLooseNumber(v)
        currency = extractCurrencyFromHeader(v) ?? currency
      } else if (k === 'symbol') {
        symbol = v
      }
    }
  }

  return parseTradingViewRows(tradeSheet.rows, { startingBalance, currency, symbol })
}
