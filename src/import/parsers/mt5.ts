import { parseDate } from '../date'
import { visibleRowCells, type HtmlDoc } from '../html'
import { extractCurrencyFromHeader, parseLooseNumber } from '../number'
import { ImportError, type Parsed, type Trade } from '../types'
import type { XlsxWorkbook } from '../xlsx'

export const MT_NON_TRADE_TYPES = new Set([
  'balance',
  'credit',
  'deposit',
  'withdrawal',
  'bonus',
  'charge',
  'correction',
  'commission',
  'commission daily',
  'commission monthly',
  'interest',
  'dividend',
  'tax',
])

export function normMt(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function parseMtSide(raw: string): 'long' | 'short' | null {
  const t = normMt(raw)
  if (t === 'buy' || t === 'long') return 'long'
  if (t === 'sell' || t === 'short') return 'short'
  return null
}

interface OpenLot {
  time: number | null
  side: 'long' | 'short'
  vol: number
  comm: number
  price: number | null
}

function parseMt5Deals(
  header: readonly string[],
  dataRows: readonly string[][],
  fallbackSymbol: string | null,
  startingBalanceHint: number | null,
  currency: string | null,
  source: string,
  label: string,
): Parsed {
  const h = header.map(normMt)
  const colTime = h.indexOf('time')
  const colSym = h.indexOf('symbol')
  const colType = h.indexOf('type')
  const colDir = h.indexOf('direction')
  const colVol = h.indexOf('volume')
  const colPrice = h.indexOf('price')
  const colComm = h.indexOf('commission')
  const colFee = h.indexOf('fee')
  const colSwap = h.indexOf('swap')
  const colProfit = h.indexOf('profit')

  let startingBalance = startingBalanceHint
  const openBySymbol = new Map<string, OpenLot[]>()
  const trades: Trade[] = []
  const notes: string[] = []

  for (const r of dataRows) {
    if (r.length < 6) continue
    const typeRaw = normMt(r[colType] ?? '')
    if (!typeRaw) continue

    const profit = colProfit >= 0 ? parseLooseNumber(r[colProfit] ?? '') ?? 0 : 0
    if (MT_NON_TRADE_TYPES.has(typeRaw)) {
      if (startingBalance === null && (typeRaw === 'balance' || typeRaw === 'deposit') && profit > 0) {
        startingBalance = profit
      }
      continue
    }

    const dir = colDir >= 0 ? normMt(r[colDir] ?? '') : ''
    const dealSide = parseMtSide(typeRaw)
    if (!dir || !dealSide) continue

    const time = colTime >= 0 ? parseDate(r[colTime] ?? '', 'ymd') : null
    const sym = (colSym >= 0 ? (r[colSym] ?? '').trim() : '') || fallbackSymbol || ''
    const vol = colVol >= 0 ? Math.abs(parseLooseNumber(r[colVol] ?? '') ?? 0) : 0
    const price = colPrice >= 0 ? parseLooseNumber(r[colPrice] ?? '') : null
    const comm = colComm >= 0 ? parseLooseNumber(r[colComm] ?? '') ?? 0 : 0
    const fee = colFee >= 0 ? parseLooseNumber(r[colFee] ?? '') ?? 0 : 0
    const swap = colSwap >= 0 ? parseLooseNumber(r[colSwap] ?? '') ?? 0 : 0
    const totalDealComm = comm + fee

    if (dir === 'in') {
      const lots = openBySymbol.get(sym) ?? []
      lots.push({ time, side: dealSide, vol, comm: totalDealComm, price })
      openBySymbol.set(sym, lots)
      continue
    }

    if (dir === 'out' || dir === 'out by' || dir === 'in/out') {
      const oppositeSide: 'long' | 'short' = dealSide === 'long' ? 'short' : 'long'
      const lots = openBySymbol.get(sym) ?? []

      let availOpposite = 0
      for (const lot of lots) {
        if (lot.side === oppositeSide && lot.vol > 1e-12) availOpposite += lot.vol
      }

      const isReversal = dir === 'in/out'
      const closeVol = isReversal && availOpposite > 1e-12 ? Math.min(availOpposite, vol) : vol
      const closeShare = isReversal && vol > 1e-12 ? closeVol / vol : 1
      const exitComm = totalDealComm * closeShare
      const remainComm = totalDealComm - exitComm

      let toClose = closeVol
      let allocEntryComm = 0
      let entryTime: number | null = null
      let matchedSide: 'long' | 'short' = oppositeSide

      for (let i = 0; i < lots.length && toClose > 1e-12; i++) {
        const lot = lots[i]!
        if (lot.side !== oppositeSide || lot.vol <= 1e-12) continue
        if (entryTime === null) {
          entryTime = lot.time
          matchedSide = lot.side
        }
        const take = Math.min(lot.vol, toClose)
        const frac = lot.vol > 1e-12 ? take / lot.vol : 1
        const partComm = lot.comm * frac
        allocEntryComm += partComm
        lot.vol -= take
        lot.comm -= partComm
        toClose -= take
      }

      const kept = lots.filter((l) => l.vol > 1e-9)
      if (isReversal && vol - closeVol > 1e-9) {
        kept.push({ time, side: dealSide, vol: vol - closeVol, comm: remainComm, price })
      }
      openBySymbol.set(sym, kept)

      const totalComm = exitComm + allocEntryComm
      trades.push({
        entry: entryTime,
        exit: time,
        pnl: profit + swap + totalComm,
        ret: null,
        fees: Math.abs(totalComm) > 0 || colComm >= 0 || colFee >= 0 ? Math.max(0, -totalComm) : null,
        notional: null,
        side: matchedSide,
        symbol: sym || null,
      })
    }
  }

  let openRemaining = 0
  for (const lots of openBySymbol.values()) {
    for (const lot of lots) {
      if (lot.vol > 1e-9) openRemaining++
    }
  }
  if (openRemaining > 0) {
    notes.push(`Skipped ${openRemaining} open ${openRemaining === 1 ? 'position' : 'positions'}.`)
  }
  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this MetaTrader 5 report.')
  }

  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
  return {
    source,
    label,
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance,
    currency,
    notes,
    table: null,
    mapping: null,
  }
}

function parseMt5Positions(
  header: readonly string[],
  dataRows: readonly string[][],
  startingBalance: number | null,
  currency: string | null,
): Parsed | null {
  const h = header.map(normMt)
  const colOpenTime = h.indexOf('time')
  const colCloseTime = h.indexOf('time', colOpenTime + 1)
  const colSym = h.indexOf('symbol')
  const colType = h.indexOf('type')
  const colComm = h.indexOf('commission')
  const colSwap = h.indexOf('swap')
  const colProfit = h.indexOf('profit')
  if (colOpenTime === -1 || colCloseTime === -1 || colProfit === -1 || colType === -1) return null

  const trades: Trade[] = []
  for (const r of dataRows) {
    const side = parseMtSide(r[colType] ?? '')
    if (!side) continue
    const profit = parseLooseNumber(r[colProfit] ?? '')
    if (profit === null) continue
    const comm = colComm >= 0 ? parseLooseNumber(r[colComm] ?? '') ?? 0 : 0
    const swap = colSwap >= 0 ? parseLooseNumber(r[colSwap] ?? '') ?? 0 : 0
    trades.push({
      entry: parseDate(r[colOpenTime] ?? '', 'ymd'),
      exit: parseDate(r[colCloseTime] ?? '', 'ymd'),
      pnl: profit + comm + swap,
      ret: null,
      fees: colComm >= 0 ? Math.max(0, -comm) : null,
      notional: null,
      side,
      symbol: colSym >= 0 ? (r[colSym] ?? '').trim() || null : null,
    })
  }

  if (trades.length === 0) return null
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
  return {
    source: 'mt5-history',
    label: 'MetaTrader 5 trade history',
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

function parseMt5Rows(allRows: readonly string[][], isTester: boolean): Parsed | null {
  let startingBalance: number | null = null
  let currency: string | null = null
  let defaultSymbol: string | null = null

  let posHeader: string[] | null = null
  const posRows: string[][] = []
  let dealsHeader: string[] | null = null
  const dealsRows: string[][] = []
  let section: 'meta' | 'positions' | 'orders' | 'deals' | 'results' = 'meta'

  for (const r of allRows) {
    const nonEmpty = r.map((c) => c.trim()).filter((c) => c.length > 0)
    if (nonEmpty.length === 0) continue

    if (nonEmpty.length === 1) {
      const heading = normMt(nonEmpty[0]!)
      if (heading === 'positions') { section = 'positions'; continue }
      if (heading === 'orders' || heading === 'working orders') { section = 'orders'; continue }
      if (heading === 'deals') { section = 'deals'; continue }
      if (heading === 'results' || heading === 'open positions') { section = 'results'; continue }
    }

    if (section === 'meta') {
      for (let i = 0; i < nonEmpty.length - 1; i++) {
        const k = normMt(nonEmpty[i]!)
        const v = nonEmpty[i + 1]!
        if (k === 'initial deposit:' || k === 'initial deposit') {
          startingBalance = parseLooseNumber(v) ?? startingBalance
        } else if (k === 'currency:' || k === 'currency') {
          currency = extractCurrencyFromHeader(v) ?? v.trim().toUpperCase()
        } else if (k === 'symbol:' || k === 'symbol') {
          defaultSymbol = v.split(/\s+/)[0] ?? v
        } else if (k === 'account:' || k === 'account') {
          const m = /\(([A-Z]{3})\b/.exec(v)
          if (m && m[1]) currency = m[1]
        }
      }
      continue
    }

    if (section === 'positions') {
      const h = r.map(normMt)
      if (!posHeader && h.includes('position') && h.includes('profit')) { posHeader = [...r]; continue }
      if (posHeader) posRows.push([...r])
    } else if (section === 'deals') {
      const h = r.map(normMt)
      if (!dealsHeader && h.includes('deal') && h.includes('direction')) { dealsHeader = [...r]; continue }
      if (dealsHeader) dealsRows.push([...r])
    }
  }

  if (startingBalance === null && dealsHeader) {
    const h = dealsHeader.map(normMt)
    const colType = h.indexOf('type')
    const colProfit = h.indexOf('profit')
    for (const r of dealsRows) {
      const t = normMt(r[colType] ?? '')
      if (t === 'balance' || t === 'deposit') {
        const amt = parseLooseNumber(r[colProfit] ?? '')
        if (amt !== null && amt > 0) { startingBalance = amt; break }
      }
    }
  }

  if (!isTester && posHeader && posRows.length > 0) {
    const parsedPos = parseMt5Positions(posHeader, posRows, startingBalance, currency)
    if (parsedPos) return parsedPos
  }
  if (dealsHeader && dealsRows.length > 0) {
    return parseMt5Deals(
      dealsHeader,
      dealsRows,
      defaultSymbol,
      startingBalance,
      currency,
      isTester ? 'mt5-tester' : 'mt5-history',
      isTester ? 'MetaTrader 5 Strategy Tester' : 'MetaTrader 5 trade history',
    )
  }
  return null
}

export function parseMt5Html(doc: HtmlDoc): Parsed | null {
  const gen = (doc.metas.get('generator') ?? '').toLowerCase()
  const allRows: string[][] = []
  for (const t of doc.tables) {
    for (const r of t.rows) allRows.push(visibleRowCells(r, false))
  }
  const hasDeals = allRows.some((r) => {
    const h = r.map(normMt)
    return h.includes('deal') && h.includes('direction') && h.includes('balance')
  })
  const hasPos = allRows.some((r) => {
    const h = r.map(normMt)
    return h.includes('position') && h.includes('symbol') && h.includes('profit')
  })
  if (!gen.includes('client terminal') && !hasDeals && !hasPos) return null

  const isTester =
    doc.title.toLowerCase().includes('strategy tester') ||
    allRows.some((r) => r.some((c) => normMt(c) === 'strategy tester report'))
  return parseMt5Rows(allRows, isTester)
}

export function parseMt5Xlsx(wb: XlsxWorkbook): Parsed | null {
  const sheet = wb.sheets[0]
  if (!sheet || sheet.rows.length < 5) return null
  const top = sheet.rows.slice(0, 15).map((r) => normMt(r[0] ?? '')).join('\n')
  const isHistory = top.includes('trade history report') || top.includes('positions')
  const isTester = top.includes('strategy tester report')
  if (!isHistory && !isTester) return null
  return parseMt5Rows(sheet.rows, isTester && !isHistory)
}
