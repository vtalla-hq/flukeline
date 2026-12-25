import { detectDateOrder, parseDate } from '../date'
import { parseNumber } from '../number'
import { ImportError, type Parsed, type Trade } from '../types'

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

interface IbkrLot {
  time: number | null
  side: 'long' | 'short'
  qty: number
  comm: number
  price: number
  multiplier: number
}

interface IbkrExec {
  symbol: string
  time: number | null
  qty: number
  price: number
  multiplier: number
  comm: number
  realizedPnl: number
  isOpen: boolean
  isClose: boolean
}

function pairIbkrExecutions(execs: readonly IbkrExec[]): { trades: Trade[]; openSkipped: number } {
  const openBySym = new Map<string, IbkrLot[]>()
  const trades: Trade[] = []

  for (const e of execs) {
    const absQty = Math.abs(e.qty)
    if (absQty <= 1e-12) continue
    const fillSide: 'long' | 'short' = e.qty > 0 ? 'long' : 'short'
    const oppSide: 'long' | 'short' = fillSide === 'long' ? 'short' : 'long'
    const lots = openBySym.get(e.symbol) ?? []

    let availOpp = 0
    for (const lot of lots) {
      if (lot.side === oppSide && lot.qty > 1e-12) availOpp += lot.qty
    }

    const closesExisting = e.isClose || (!e.isOpen && availOpp > 1e-12) || (e.realizedPnl !== 0 && !e.isOpen)
    if (!closesExisting) {
      lots.push({ time: e.time, side: fillSide, qty: absQty, comm: e.comm, price: e.price, multiplier: e.multiplier })
      openBySym.set(e.symbol, lots)
      continue
    }

    const closeQty = availOpp > 1e-12 ? Math.min(availOpp, absQty) : absQty
    const closeShare = absQty > 1e-12 ? closeQty / absQty : 1
    const exitComm = e.comm * closeShare
    const remainComm = e.comm - exitComm

    let toClose = closeQty
    let allocEntryComm = 0
    let entryTime: number | null = null
    let notionalSum = 0
    let matchedSide: 'long' | 'short' = oppSide

    for (let i = 0; i < lots.length && toClose > 1e-12; i++) {
      const lot = lots[i]!
      if (lot.side !== oppSide || lot.qty <= 1e-12) continue
      if (entryTime === null) {
        entryTime = lot.time
        matchedSide = lot.side
      }
      const take = Math.min(lot.qty, toClose)
      const frac = lot.qty > 1e-12 ? take / lot.qty : 1
      const partComm = lot.comm * frac
      allocEntryComm += partComm
      notionalSum += lot.price * take * lot.multiplier
      lot.qty -= take
      lot.comm -= partComm
      toClose -= take
    }

    const kept = lots.filter((l) => l.qty > 1e-9)
    if (e.isOpen && absQty - closeQty > 1e-9) {
      kept.push({ time: e.time, side: fillSide, qty: absQty - closeQty, comm: remainComm, price: e.price, multiplier: e.multiplier })
    }
    openBySym.set(e.symbol, kept)

    trades.push({
      entry: entryTime,
      exit: e.time,
      pnl: e.realizedPnl,
      ret: null,
      fees: exitComm + allocEntryComm,
      notional: notionalSum > 0 ? notionalSum : e.price > 0 ? e.price * closeQty * e.multiplier : null,
      side: matchedSide,
      symbol: e.symbol || null,
    })
  }

  let openSkipped = 0
  for (const lots of openBySym.values()) {
    for (const lot of lots) {
      if (lot.qty > 1e-9) openSkipped++
    }
  }
  return { trades, openSkipped }
}

export function parseIbkrActivity(rows: readonly string[][]): Parsed | null {
  let tradesHeaderIdx = -1
  let currency: string | null = null

  const scanLimit = Math.min(rows.length, 1500)
  for (let i = 0; i < scanLimit; i++) {
    const r = rows[i]!
    const sec = norm(r[0] ?? '')
    const kind = norm(r[1] ?? '')
    if (sec === 'account information' && kind === 'data' && norm(r[2] ?? '') === 'base currency') {
      currency = (r[3] ?? '').trim().toUpperCase() || null
    }
    if (sec === 'trades' && kind === 'header' && norm(r[2] ?? '') === 'datadiscriminator') {
      tradesHeaderIdx = i
      break
    }
  }
  if (tradesHeaderIdx === -1) return null

  const h = rows[tradesHeaderIdx]!.map(norm)
  const colDisc = h.indexOf('datadiscriminator')
  const colCcy = h.indexOf('currency')
  const colSym = h.indexOf('symbol')
  const colDt = h.indexOf('date/time')
  const colQty = h.indexOf('quantity')
  const colPrice = h.indexOf('t. price')
  const colComm = h.indexOf('comm/fee')
  const colRealized = h.indexOf('realized p/l')
  const colCode = h.indexOf('code')
  if (colSym === -1 || colDt === -1 || colQty === -1 || colRealized === -1) return null

  const dataRows: string[][] = []
  for (let i = tradesHeaderIdx + 1; i < rows.length; i++) {
    const r = rows[i]!
    if (norm(r[0] ?? '') === 'trades' && norm(r[1] ?? '') === 'data') dataRows.push(r)
  }

  const orderRows = dataRows.filter((r) => norm(r[colDisc] ?? '') === 'order')
  const chosen = orderRows.length > 0 ? orderRows : dataRows.filter((r) => norm(r[colDisc] ?? '') === 'trade')
  if (chosen.length === 0) {
    throw new ImportError('No trade rows were found in this IBKR Activity Statement.')
  }

  const execs: IbkrExec[] = []
  for (const r of chosen) {
    if (!currency && colCcy >= 0) {
      const c = (r[colCcy] ?? '').trim().toUpperCase()
      if (c) currency = c
    }
    const qty = parseNumber(r[colQty] ?? '', 'dot')
    const realized = parseNumber(r[colRealized] ?? '', 'dot')
    if (qty === null || realized === null) continue
    const code = colCode >= 0 ? (r[colCode] ?? '').toUpperCase().split(/[;,\s]+/) : []
    execs.push({
      symbol: (r[colSym] ?? '').trim(),
      time: parseDate(r[colDt] ?? '', 'ymd'),
      qty,
      price: colPrice >= 0 ? Math.abs(parseNumber(r[colPrice] ?? '', 'dot') ?? 0) : 0,
      multiplier: 1,
      comm: colComm >= 0 ? Math.abs(parseNumber(r[colComm] ?? '', 'dot') ?? 0) : 0,
      realizedPnl: realized,
      isOpen: code.includes('O'),
      isClose: code.includes('C'),
    })
  }

  const { trades, openSkipped } = pairIbkrExecutions(execs)
  if (trades.length === 0) {
    throw new ImportError('No closed trades with realized P&L were found in this IBKR Activity Statement.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))

  return {
    source: 'ibkr-activity',
    label: 'IBKR Activity Statement',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance: null,
    currency,
    notes: openSkipped > 0 ? [`Skipped ${openSkipped} open ${openSkipped === 1 ? 'position' : 'positions'}.`] : [],
    table: null,
    mapping: null,
  }
}

export function parseIbkrFlex(rows: readonly string[][]): Parsed | null {
  if (rows.length < 2) return null

  let headerRow = rows[0]!
  let dataRows = rows.slice(1)
  if (norm(headerRow[0] ?? '') === 'header' || rows.some((r) => norm(r[0] ?? '') === 'header' && norm(r[1] ?? '') === 'trnt')) {
    const hdrIdx = rows.findIndex((r) => norm(r[0] ?? '') === 'header' && norm(r[1] ?? '') === 'trnt')
    if (hdrIdx !== -1) {
      headerRow = rows[hdrIdx]!
      dataRows = rows.filter((r) => norm(r[0] ?? '') === 'data' && norm(r[1] ?? '') === 'trnt')
    }
  }

  const h = headerRow.map(norm)
  if (!h.includes('clientaccountid') || !h.includes('currencyprimary') || !h.includes('symbol') || (!h.includes('tradeprice') && !h.includes('price'))) {
    return null
  }

  const colRealized = h.indexOf('fifopnlrealized')
  if (colRealized === -1) {
    throw new ImportError(
      'This IBKR Flex file only has fills and no realized P&L column. Add FifoPnlRealized to your Activity Flex Query and export again.',
    )
  }

  const colCcy = h.indexOf('currencyprimary')
  const colSym = h.indexOf('symbol')
  const colMult = h.indexOf('multiplier')
  const colDt = h.indexOf('datetime') !== -1 ? h.indexOf('datetime') : h.indexOf('date/time') !== -1 ? h.indexOf('date/time') : h.indexOf('tradedate')
  const colQty = h.indexOf('quantity')
  const colPrice = h.indexOf('tradeprice') !== -1 ? h.indexOf('tradeprice') : h.indexOf('price')
  const colComm = h.indexOf('ibcommission') !== -1 ? h.indexOf('ibcommission') : h.indexOf('commission')
  const colOC = h.indexOf('open/closeindicator')
  const colCode = h.indexOf('notes/codes') !== -1 ? h.indexOf('notes/codes') : h.indexOf('code')
  const colLevel = h.indexOf('levelofdetail')

  const notes: string[] = []
  let filtered = dataRows
  if (colLevel >= 0) {
    const levels = new Set(dataRows.map((r) => norm(r[colLevel] ?? '')).filter(Boolean))
    if (levels.size > 1) {
      const target = levels.has('execution') ? 'execution' : levels.has('order') ? 'order' : [...levels][0]!
      filtered = dataRows.filter((r) => norm(r[colLevel] ?? '') === target)
      notes.push(`Filtered LevelOfDetail to ${target.toUpperCase()} rows to avoid double-counting.`)
    }
  }

  const dateInfo = colDt >= 0 ? detectDateOrder(filtered.map((r) => r[colDt] ?? '')) : null
  let currency: string | null = null
  const execs: IbkrExec[] = []

  for (const r of filtered) {
    if (!currency && colCcy >= 0) {
      const c = (r[colCcy] ?? '').trim().toUpperCase()
      if (c) currency = c
    }
    const qty = parseNumber(r[colQty] ?? '', 'dot')
    const realized = parseNumber(r[colRealized] ?? '', 'dot')
    if (qty === null || realized === null) continue
    const oc = (colOC >= 0 ? r[colOC] ?? '' : colCode >= 0 ? r[colCode] ?? '' : '').toUpperCase().split(/[;,\s]+/)
    execs.push({
      symbol: (r[colSym] ?? '').trim(),
      time: colDt >= 0 && dateInfo ? parseDate(r[colDt] ?? '', dateInfo.order) : null,
      qty,
      price: colPrice >= 0 ? Math.abs(parseNumber(r[colPrice] ?? '', 'dot') ?? 0) : 0,
      multiplier: colMult >= 0 ? Math.abs(parseNumber(r[colMult] ?? '', 'dot') ?? 1) || 1 : 1,
      comm: colComm >= 0 ? Math.abs(parseNumber(r[colComm] ?? '', 'dot') ?? 0) : 0,
      realizedPnl: realized,
      isOpen: oc.includes('O'),
      isClose: oc.includes('C'),
    })
  }

  const { trades, openSkipped } = pairIbkrExecutions(execs)
  if (trades.length === 0) {
    throw new ImportError('No closed trades with realized P&L were found in this IBKR Flex file.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
  if (openSkipped > 0) notes.push(`Skipped ${openSkipped} open ${openSkipped === 1 ? 'position' : 'positions'}.`)

  return {
    source: 'ibkr-flex',
    label: 'IBKR Flex Query trades',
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
