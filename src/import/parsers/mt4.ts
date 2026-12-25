import { detectDateOrder, parseDate } from '../date'
import { visibleRowCells, type HtmlDoc } from '../html'
import { detectNumberFormat, parseLooseNumber, parseNumber } from '../number'
import { ImportError, type Parsed, type Trade } from '../types'
import { MT_NON_TRADE_TYPES, normMt, parseMtSide } from './mt5'

function parseMt4Statement(doc: HtmlDoc): Parsed | null {
  const table = doc.tables.find((t) =>
    t.rows.some((r) => visibleRowCells(r).some((c) => normMt(c) === 'closed transactions:')),
  )
  if (!table) return null

  let currency: string | null = null
  let startingBalance: number | null = null
  let inClosed = false
  let header: string[] | null = null
  const trades: Trade[] = []

  let colOpenTime = -1
  let colType = -1
  let colItem = -1
  let colCloseTime = -1
  let colComm = -1
  let colTax = -1
  let colSwap = -1
  let colProfit = -1

  for (const rawRow of table.rows) {
    const rawCells = visibleRowCells(rawRow, false)
    const joined = normMt(rawCells.join(' '))

    if (!currency) {
      const m = /currency:\s*([A-Z]{3})\b/i.exec(rawCells.join(' '))
      if (m && m[1]) currency = m[1].toUpperCase()
    }
    if (joined.includes('closed transactions:')) { inClosed = true; continue }
    if (!inClosed) continue
    if (joined.includes('closed p/l:') || joined.includes('open trades:') || joined.includes('working orders:')) break

    const cells = visibleRowCells(rawRow, true)
    if (!header) {
      const h = cells.map(normMt)
      if (h.includes('ticket') && h.includes('open time') && h.includes('profit')) {
        header = h
        colOpenTime = h.indexOf('open time')
        colType = h.indexOf('type')
        colItem = h.indexOf('item')
        colCloseTime = h.indexOf('close time')
        colComm = h.indexOf('commission')
        colTax = h.indexOf('taxes')
        colSwap = h.indexOf('swap')
        colProfit = h.indexOf('profit')
      }
      continue
    }

    const ticket = (cells[0] ?? '').trim()
    const typeRaw = normMt(cells[colType] ?? '')
    if (!ticket && !typeRaw) break

    if (MT_NON_TRADE_TYPES.has(typeRaw)) {
      const amt = parseLooseNumber(cells[colProfit] ?? rawCells[rawCells.length - 1] ?? '')
      if (startingBalance === null && (typeRaw === 'balance' || typeRaw === 'deposit') && amt !== null && amt > 0) {
        startingBalance = amt
      }
      continue
    }

    const side = parseMtSide(typeRaw)
    if (!side) continue
    const profit = parseLooseNumber(cells[colProfit] ?? '')
    if (profit === null) continue
    const comm = colComm >= 0 ? parseLooseNumber(cells[colComm] ?? '') ?? 0 : 0
    const tax = colTax >= 0 ? parseLooseNumber(cells[colTax] ?? '') ?? 0 : 0
    const swap = colSwap >= 0 ? parseLooseNumber(cells[colSwap] ?? '') ?? 0 : 0

    trades.push({
      entry: colOpenTime >= 0 ? parseDate(cells[colOpenTime] ?? '', 'ymd') : null,
      exit: colCloseTime >= 0 ? parseDate(cells[colCloseTime] ?? '', 'ymd') : null,
      pnl: profit + comm + tax + swap,
      ret: null,
      fees: colComm >= 0 || colTax >= 0 ? Math.max(0, -(comm + tax)) : null,
      notional: null,
      side,
      symbol: colItem >= 0 ? (cells[colItem] ?? '').trim() || null : null,
    })
  }

  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this MetaTrader 4 statement.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
  return {
    source: 'mt4-statement',
    label: 'MetaTrader 4 account statement',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance,
    currency,
    notes: [],
    table: null,
    mapping: null,
  }
}

function parseMt4Tester(doc: HtmlDoc): Parsed | null {
  let startingBalance: number | null = null
  let symbol: string | null = null
  let opsTableIdx = -1

  for (let ti = 0; ti < doc.tables.length; ti++) {
    const t = doc.tables[ti]!
    for (const r of t.rows) {
      const cells = visibleRowCells(r, false)
      const h = cells.map(normMt)
      if (h.includes('#') && h.includes('order') && h.includes('profit') && h.includes('balance')) {
        opsTableIdx = ti
        break
      }
      for (let i = 0; i < cells.length - 1; i++) {
        const k = normMt(cells[i]!)
        const v = cells[i + 1]!.trim()
        if (k === 'initial deposit') startingBalance = parseLooseNumber(v) ?? startingBalance
        else if (k === 'symbol' && v) symbol = v.split(/\s+/)[0] ?? v
      }
    }
  }
  if (opsTableIdx === -1) return null

  const opsTable = doc.tables[opsTableIdx]!
  const h = visibleRowCells(opsTable.rows[0]!, false).map(normMt)
  const colTime = h.indexOf('time')
  const colType = h.indexOf('type')
  const colOrder = h.indexOf('order')
  const colSize = h.indexOf('size')
  const colProfit = h.indexOf('profit')

  const openOrders = new Map<string, { entry: number | null; side: 'long' | 'short'; remaining: number }>()
  const trades: Trade[] = []

  for (let ri = 1; ri < opsTable.rows.length; ri++) {
    const cells = visibleRowCells(opsTable.rows[ri]!, true)
    const typeRaw = normMt(cells[colType] ?? '')
    const orderId = (cells[colOrder] ?? '').trim()
    if (!typeRaw || !orderId) continue

    const time = colTime >= 0 ? parseDate(cells[colTime] ?? '', 'ymd') : null
    const size = colSize >= 0 ? Math.abs(parseLooseNumber(cells[colSize] ?? '') ?? 0) : 0

    if (typeRaw === 'buy' || typeRaw === 'sell') {
      openOrders.set(orderId, { entry: time, side: typeRaw === 'buy' ? 'long' : 'short', remaining: size })
      continue
    }
    if (typeRaw === 'modify' || typeRaw === 'delete' || typeRaw.includes('limit') || (typeRaw.includes('stop') && !typeRaw.includes('close'))) {
      continue
    }

    const profitRaw = (cells[colProfit] ?? '').trim()
    if (!profitRaw) continue
    const profit = parseLooseNumber(profitRaw)
    if (profit === null) continue

    const open = openOrders.get(orderId)
    if (open) {
      open.remaining -= size
      if (open.remaining <= 1e-9) openOrders.delete(orderId)
    }

    trades.push({
      entry: open?.entry ?? null,
      exit: time,
      pnl: profit,
      ret: null,
      fees: null,
      notional: null,
      side: open?.side ?? null,
      symbol,
    })
  }

  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this MetaTrader 4 tester report.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
  return {
    source: 'mt4-tester',
    label: 'MetaTrader 4 Strategy Tester',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance,
    currency: null,
    notes: [],
    table: null,
    mapping: null,
  }
}

export function parseMt4Html(doc: HtmlDoc): Parsed | null {
  return parseMt4Statement(doc) ?? parseMt4Tester(doc)
}

export function parseMetaTraderCsv(rows: readonly string[][]): Parsed | null {
  if (rows.length < 2) return null
  let headerIdx = -1
  for (let i = 0; i < Math.min(rows.length, 5); i++) {
    const h = rows[i]!.map(normMt)
    if (h.includes('open time') && h.includes('close time') && h.includes('profit') && (h.includes('ticket') || (h.includes('swap') && h.includes('commission')))) {
      headerIdx = i
      break
    }
  }
  if (headerIdx === -1) return null

  const h = rows[headerIdx]!.map(normMt)
  const colOpenTime = h.indexOf('open time')
  const colCloseTime = h.indexOf('close time')
  const colType = h.indexOf('type')
  const colSym = h.indexOf('symbol') !== -1 ? h.indexOf('symbol') : h.indexOf('item')
  const colComm = h.indexOf('commission')
  const colSwap = h.indexOf('swap')
  const colProfit = h.indexOf('profit')

  const dataRows = rows.slice(headerIdx + 1)
  const dateInfo = detectDateOrder(dataRows.flatMap((r) => [r[colOpenTime] ?? '', r[colCloseTime] ?? '']))
  const profitFmt = detectNumberFormat(dataRows.map((r) => r[colProfit] ?? ''))
  const commFmt = colComm >= 0 ? detectNumberFormat(dataRows.map((r) => r[colComm] ?? '')) : null
  const swapFmt = colSwap >= 0 ? detectNumberFormat(dataRows.map((r) => r[colSwap] ?? '')) : null

  const notes: string[] = []
  if (dateInfo.ambiguous) notes.push('Date order was ambiguous; assumed month/day/year.')

  let startingBalance: number | null = null
  const trades: Trade[] = []

  for (const r of dataRows) {
    const typeRaw = normMt(r[colType] ?? '')
    const profit = parseNumber(r[colProfit] ?? '', profitFmt.decimal)
    if (MT_NON_TRADE_TYPES.has(typeRaw)) {
      if (startingBalance === null && (typeRaw === 'balance' || typeRaw === 'deposit') && profit !== null && profit > 0) {
        startingBalance = profit
      }
      continue
    }
    const side = parseMtSide(typeRaw)
    if (!side || profit === null) continue
    const comm = colComm >= 0 && commFmt ? parseNumber(r[colComm] ?? '', commFmt.decimal) ?? 0 : 0
    const swap = colSwap >= 0 && swapFmt ? parseNumber(r[colSwap] ?? '', swapFmt.decimal) ?? 0 : 0

    trades.push({
      entry: parseDate(r[colOpenTime] ?? '', dateInfo.order),
      exit: parseDate(r[colCloseTime] ?? '', dateInfo.order),
      pnl: profit + comm + swap,
      ret: null,
      fees: colComm >= 0 ? Math.max(0, -comm) : null,
      notional: null,
      side,
      symbol: colSym >= 0 ? (r[colSym] ?? '').trim() || null : null,
    })
  }

  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this MetaTrader CSV.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
  return {
    source: 'mt-csv',
    label: 'MetaTrader trade history CSV',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance,
    currency: profitFmt.currency,
    notes,
    table: null,
    mapping: null,
  }
}
