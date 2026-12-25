import { detectDateOrder, parseDate } from '../date'
import { parseCsv } from '../csv'
import { detectNumberFormat, parseNumber } from '../number'
import { ImportError, type Parsed, type Point, type Trade } from '../types'

function norm(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function parseBacktraderWriter(text: string): Parsed | null {
  const firstNewline = text.indexOf('\n')
  if (firstNewline === -1) return null
  const firstLine = text.slice(0, firstNewline).trim()
  if (firstLine.length < 20 || !/^=+$/.test(firstLine)) return null

  const rest = text.slice(firstNewline + 1)
  // Stop at the second ==== separator line
  const sepMatch = /\r?\n={20,}(?:\r?\n|$)/.exec(rest)
  const csvBlock = sepMatch ? rest.slice(0, sepMatch.index) : rest
  const rows = parseCsv(csvBlock, ',')
  if (rows.length < 2) return null

  const header = rows[0]!.map(norm)
  if (header[0] !== 'id' || !header.includes('len')) return null

  // Locate columns contextually by observer/data section
  let colDatetime = -1
  let colCash = -1
  let colValue = -1
  let colBuy = -1
  let colSell = -1
  let colPnlPlus = -1
  let colPnlMinus = -1

  for (let i = 0; i < header.length; i++) {
    const h = header[i]!
    if (colDatetime === -1 && h === 'datetime') colDatetime = i
    else if (colCash === -1 && h === 'cash') colCash = i
    else if (colValue === -1 && h === 'value') colValue = i
    else if (colBuy === -1 && h === 'buy') colBuy = i
    else if (colSell === -1 && h === 'sell') colSell = i
    else if (colPnlPlus === -1 && h === 'pnlplus') colPnlPlus = i
    else if (colPnlMinus === -1 && h === 'pnlminus') colPnlMinus = i
  }

  if (colDatetime === -1 || (colValue === -1 && colPnlPlus === -1 && colPnlMinus === -1)) {
    return null
  }

  const dataRows = rows.slice(1)
  const trades: Trade[] = []
  const equityPoints: Point[] = []

  let openEntryTime: number | null = null
  let openSide: 'long' | 'short' | null = null
  let cumPnl = 0
  let startingBalance: number | null = null

  for (const r of dataRows) {
    const dt = parseDate(r[colDatetime] ?? '', 'ymd')
    const cash = colCash >= 0 ? parseNumber(r[colCash] ?? '', 'dot') : null
    const value = colValue >= 0 ? parseNumber(r[colValue] ?? '', 'dot') : null
    if (value !== null) equityPoints.push({ t: dt, v: value })

    const buyVal = colBuy >= 0 ? parseNumber(r[colBuy] ?? '', 'dot') : null
    const sellVal = colSell >= 0 ? parseNumber(r[colSell] ?? '', 'dot') : null
    const plus = colPnlPlus >= 0 ? parseNumber(r[colPnlPlus] ?? '', 'dot') : null
    const minus = colPnlMinus >= 0 ? parseNumber(r[colPnlMinus] ?? '', 'dot') : null
    const tradePnl = plus !== null ? plus : minus

    if (tradePnl !== null) {
      cumPnl += tradePnl
      trades.push({
        entry: openEntryTime,
        exit: dt,
        pnl: tradePnl,
        ret: null,
        fees: null,
        notional: null,
        side: openSide,
        symbol: null,
      })
      openEntryTime = null
      openSide = null
    } else if (openEntryTime === null) {
      if (buyVal !== null) {
        openEntryTime = dt
        openSide = 'long'
      } else if (sellVal !== null) {
        openEntryTime = dt
        openSide = 'short'
      }
    }

    if (startingBalance === null && cash !== null && value !== null && Math.abs(cash - value) < 1e-6) {
      startingBalance = Math.round((value - cumPnl) * 1e6) / 1e6
    }
  }

  if (trades.length > 0) {
    trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
    return {
      source: 'backtrader-writer',
      label: 'Backtrader writer CSV',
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

  if (equityPoints.length > 0) {
    return {
      source: 'backtrader-writer',
      label: 'Backtrader equity curve',
      kind: 'equity',
      trades: [],
      points: equityPoints,
      variants: null,
      startingBalance: startingBalance ?? equityPoints[0]!.v,
      currency: null,
      notes: [],
      table: null,
      mapping: null,
    }
  }

  throw new ImportError('No trades or equity values were found in this Backtrader CSV.')
}

export function parseBacktestingPy(rows: readonly string[][]): Parsed | null {
  if (rows.length < 2) return null
  const h = rows[0]!.map(norm)

  // _equity_curve CSV: ,Equity,DrawdownPct,DrawdownDuration
  const colEq = h.indexOf('equity')
  const colDdPct = h.indexOf('drawdownpct')
  const colDdDur = h.indexOf('drawdownduration')
  if (colEq !== -1 && colDdPct !== -1 && colDdDur !== -1) {
    const colDate = colEq > 0 ? 0 : -1
    const dataRows = rows.slice(1)
    const dateInfo = colDate >= 0 ? detectDateOrder(dataRows.map((r) => r[colDate] ?? '')) : null
    const eqFmt = detectNumberFormat(dataRows.map((r) => r[colEq] ?? ''))
    const points: Point[] = []
    let skipped = 0
    for (const r of dataRows) {
      const v = parseNumber(r[colEq] ?? '', eqFmt.decimal)
      if (v === null) {
        skipped++
        continue
      }
      const t = colDate >= 0 && dateInfo ? parseDate(r[colDate] ?? '', dateInfo.order) : null
      points.push({ t, v })
    }
    if (points.length === 0) {
      throw new ImportError('No equity values were found in this backtesting.py equity curve.')
    }
    const notes: string[] = []
    if (dateInfo?.ambiguous) notes.push('Date order was ambiguous; assumed month/day/year.')
    if (skipped > 0) notes.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with missing values.`)
    return {
      source: 'backtesting-py-equity',
      label: 'backtesting.py equity curve',
      kind: 'equity',
      trades: [],
      points,
      variants: null,
      startingBalance: points[0]!.v,
      currency: null,
      notes,
      table: null,
      mapping: null,
    }
  }

  // _trades CSV: EntryBar, ExitBar, EntryPrice, ExitPrice, PnL, ReturnPct
  const colSize = h.indexOf('size')
  const colEntryBar = h.indexOf('entrybar')
  const colExitBar = h.indexOf('exitbar')
  const colEntryPrice = h.indexOf('entryprice')
  const colExitPrice = h.indexOf('exitprice')
  const colPnl = h.indexOf('pnl')
  const colComm = h.indexOf('commission')
  const colRet = h.indexOf('returnpct')
  const colEntryTime = h.indexOf('entrytime')
  const colExitTime = h.indexOf('exittime')

  if (colEntryBar === -1 || colExitBar === -1 || colEntryPrice === -1 || colExitPrice === -1 || colPnl === -1 || colRet === -1) {
    return null
  }

  const dataRows = rows.slice(1)
  const dateInfo =
    colExitTime >= 0
      ? detectDateOrder(dataRows.flatMap((r) => [colEntryTime >= 0 ? r[colEntryTime] ?? '' : '', r[colExitTime] ?? '']))
      : null
  const trades: Trade[] = []
  let skipped = 0

  for (const r of dataRows) {
    const pnl = parseNumber(r[colPnl] ?? '', 'dot')
    const ret = parseNumber(r[colRet] ?? '', 'dot')
    if (pnl === null && ret === null) {
      skipped++
      continue
    }
    const size = colSize >= 0 ? parseNumber(r[colSize] ?? '', 'dot') : null
    const entryPrice = parseNumber(r[colEntryPrice] ?? '', 'dot')
    const comm = colComm >= 0 ? parseNumber(r[colComm] ?? '', 'dot') : null
    const entry = colEntryTime >= 0 && dateInfo ? parseDate(r[colEntryTime] ?? '', dateInfo.order) : null
    const exit = colExitTime >= 0 && dateInfo ? parseDate(r[colExitTime] ?? '', dateInfo.order) : null

    trades.push({
      entry,
      exit,
      pnl,
      ret,
      fees: comm !== null ? Math.abs(comm) : null,
      notional: entryPrice !== null && size !== null && entryPrice > 0 && size !== 0 ? Math.abs(entryPrice * size) : null,
      side: size !== null ? (size > 0 ? 'long' : size < 0 ? 'short' : null) : null,
      symbol: null,
    })
  }

  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this backtesting.py trades file.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))

  const notes: string[] = []
  if (dateInfo?.ambiguous) notes.push('Date order was ambiguous; assumed month/day/year.')
  if (skipped > 0) notes.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with missing P&L.`)

  return {
    source: 'backtesting-py-trades',
    label: 'backtesting.py trades',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance: null,
    currency: null,
    notes,
    table: null,
    mapping: null,
  }
}

export function parseVectorBt(rows: readonly string[][]): Parsed | null {
  if (rows.length < 2) return null
  const h = rows[0]!.map(norm)

  const isReadable =
    h.includes('entry timestamp') &&
    h.includes('exit timestamp') &&
    h.includes('pnl') &&
    h.includes('return') &&
    h.includes('status')

  const isRaw =
    !isReadable &&
    h.includes('entry_idx') &&
    h.includes('exit_idx') &&
    h.includes('pnl') &&
    h.includes('return') &&
    h.includes('status')

  if (!isReadable && !isRaw) return null

  const colColumn = isReadable ? h.indexOf('column') : h.indexOf('col')
  const colSize = h.indexOf('size')
  const colEntryTime = isReadable ? h.indexOf('entry timestamp') : -1
  const colExitTime = isReadable ? h.indexOf('exit timestamp') : -1
  const colEntryPrice = isReadable ? h.indexOf('avg entry price') : h.indexOf('entry_price')
  const colEntryFees = isReadable ? h.indexOf('entry fees') : h.indexOf('entry_fees')
  const colExitFees = isReadable ? h.indexOf('exit fees') : h.indexOf('exit_fees')
  const colPnl = h.indexOf('pnl')
  const colRet = h.indexOf('return')
  const colDir = h.indexOf('direction')
  const colStatus = h.indexOf('status')

  const dataRows = rows.slice(1)
  const dateInfo =
    colExitTime >= 0
      ? detectDateOrder(dataRows.flatMap((r) => [colEntryTime >= 0 ? r[colEntryTime] ?? '' : '', r[colExitTime] ?? '']))
      : null

  const trades: Trade[] = []
  const distinctCols = new Set<string>()
  let openSkipped = 0
  let badSkipped = 0

  for (const r of dataRows) {
    const status = norm(r[colStatus] ?? '')
    if (status === 'open' || status === '0') {
      openSkipped++
      continue
    }

    const pnl = parseNumber(r[colPnl] ?? '', 'dot')
    const ret = parseNumber(r[colRet] ?? '', 'dot')
    if (pnl === null && ret === null) {
      badSkipped++
      continue
    }

    const entryFees = colEntryFees >= 0 ? parseNumber(r[colEntryFees] ?? '', 'dot') : null
    const exitFees = colExitFees >= 0 ? parseNumber(r[colExitFees] ?? '', 'dot') : null
    const fees = entryFees !== null || exitFees !== null ? Math.abs(entryFees ?? 0) + Math.abs(exitFees ?? 0) : null

    const size = colSize >= 0 ? parseNumber(r[colSize] ?? '', 'dot') : null
    const entryPrice = colEntryPrice >= 0 ? parseNumber(r[colEntryPrice] ?? '', 'dot') : null
    const dirRaw = colDir >= 0 ? norm(r[colDir] ?? '') : ''
    const side: 'long' | 'short' | null =
      dirRaw === 'long' || dirRaw === '0' ? 'long' : dirRaw === 'short' || dirRaw === '1' ? 'short' : null

    const sym = colColumn >= 0 ? (r[colColumn] ?? '').trim() || null : null
    if (sym) distinctCols.add(sym)

    trades.push({
      entry: colEntryTime >= 0 && dateInfo ? parseDate(r[colEntryTime] ?? '', dateInfo.order) : null,
      exit: colExitTime >= 0 && dateInfo ? parseDate(r[colExitTime] ?? '', dateInfo.order) : null,
      pnl,
      ret,
      fees,
      notional: entryPrice !== null && size !== null && entryPrice > 0 && size !== 0 ? Math.abs(entryPrice * size) : null,
      side,
      symbol: sym,
    })
  }

  if (trades.length === 0) {
    throw new ImportError('No closed trades were found in this vectorbt export.')
  }
  trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))

  const notes: string[] = []
  if (openSkipped > 0) notes.push(`Skipped ${openSkipped} open ${openSkipped === 1 ? 'trade' : 'trades'}.`)
  if (badSkipped > 0) notes.push(`Skipped ${badSkipped} ${badSkipped === 1 ? 'row' : 'rows'} with missing P&L.`)
  if (distinctCols.size > 1) {
    notes.push(`Combined trades from ${distinctCols.size} columns (${[...distinctCols].slice(0, 4).join(', ')}).`)
  }
  if (dateInfo?.ambiguous) notes.push('Date order was ambiguous; assumed month/day/year.')

  return {
    source: 'vectorbt-trades',
    label: 'vectorbt trades',
    kind: 'trades',
    trades,
    points: [],
    variants: null,
    startingBalance: null,
    currency: null,
    notes,
    table: null,
    mapping: null,
  }
}
