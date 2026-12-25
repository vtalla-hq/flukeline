import { detectDelimiter, parseCsv } from './csv'
import { decodeBytes, isZipBytes, stripBom } from './decode'
import { parseHtmlTables } from './html'
import { detectThinkOrSwim, parseNinjaTrader, parseTradovate } from './parsers/brokers'
import { parseIbkrActivity, parseIbkrFlex } from './parsers/ibkr'
import { parseMetaTraderCsv, parseMt4Html } from './parsers/mt4'
import { parseMt5Html, parseMt5Xlsx } from './parsers/mt5'
import { parsePastedTableOrList } from './parsers/paste'
import { parsePlainTable } from './parsers/plain'
import { parseBacktestingPy, parseBacktraderWriter, parseVectorBt } from './parsers/python'
import { parseQuantConnectCsv, parseQuantConnectJson } from './parsers/quantconnect'
import { parseTradingViewRows, parseTradingViewXlsx } from './parsers/tradingview'
import { ImportError, type Mapping, type Parsed } from './types'
import { parseXlsx } from './xlsx'

export * from './types'

function looksLikeHtml(text: string): boolean {
  const head = text.slice(0, 2048).toLowerCase()
  return head.includes('<html') || head.includes('<!doctype html') || (head.includes('<table') && head.includes('<tr'))
}

function looksLikeJson(text: string): boolean {
  const trimmed = text.trimStart()
  return trimmed.startsWith('{') || trimmed.startsWith('[')
}

function parseStructuredText(text: string, mapping?: Mapping): Parsed {
  const trimmed = text.trim()
  if (!trimmed) {
    throw new ImportError('This file is empty. Drop a trade list, equity curve, or returns file to get started.')
  }

  // If user passed an explicit mapping, go straight to table/paste mapper
  if (mapping) {
    const delim = detectDelimiter(trimmed)
    const rows = parseCsv(trimmed, delim)
    if (rows.length >= 1 && rows[0]!.length >= 2) {
      return parsePlainTable(rows, mapping)
    }
    return parsePastedTableOrList(trimmed, mapping)
  }

  // JSON (QuantConnect)
  if (looksLikeJson(trimmed)) {
    const qc = parseQuantConnectJson(trimmed)
    if (qc) return qc
    throw new ImportError("Couldn't recognize this JSON format. Export a QuantConnect backtest JSON or a CSV/XLSX table instead.")
  }

  // HTML (MT4 / MT5)
  if (looksLikeHtml(trimmed)) {
    const doc = parseHtmlTables(trimmed)
    const mt = parseMt5Html(doc) ?? parseMt4Html(doc)
    if (mt) return mt
    // Fallback: if HTML contains a plain data table, try parsing the largest table
    const largest = [...doc.tables].sort((a, b) => b.rows.length - a.rows.length)[0]
    if (largest && largest.rows.length >= 2) {
      const plainRows = largest.rows.map((r) => r.filter((c) => !c.hidden).map((c) => c.text))
      return parsePlainTable(plainRows, undefined, { source: 'html-table', label: 'HTML table' })
    }
    throw new ImportError("Couldn't find a trade report or data table in this HTML file.")
  }

  // Backtrader Writer CSV (starts with ==== line)
  const btWriter = parseBacktraderWriter(trimmed)
  if (btWriter) return btWriter

  // Delimited CSV/TSV/semicolon
  const delim = detectDelimiter(trimmed)
  const rows = parseCsv(trimmed, delim)
  if (rows.length === 0) {
    throw new ImportError('This file is empty. Drop a trade list, equity curve, or returns file to get started.')
  }

  // Known structured CSV formats (order: most specific first)
  detectThinkOrSwim(rows)

  const tv = parseTradingViewRows(rows)
  if (tv) return tv

  const ibkrAct = parseIbkrActivity(rows)
  if (ibkrAct) return ibkrAct

  const ibkrFlex = parseIbkrFlex(rows)
  if (ibkrFlex) return ibkrFlex

  const qcCsv = parseQuantConnectCsv(rows)
  if (qcCsv) return qcCsv

  const tradovate = parseTradovate(rows)
  if (tradovate) return tradovate

  const ninja = parseNinjaTrader(rows)
  if (ninja) return ninja

  const btPy = parseBacktestingPy(rows)
  if (btPy) return btPy

  const vbt = parseVectorBt(rows)
  if (vbt) return vbt

  const mtCsv = parseMetaTraderCsv(rows)
  if (mtCsv) return mtCsv

  // Plain CSV/TSV/semicolon table
  return parsePlainTable(rows)
}

function parseXlsxFile(bytes: Uint8Array, mapping?: Mapping): Parsed {
  const wb = parseXlsx(bytes)

  if (!mapping) {
    const tv = parseTradingViewXlsx(wb)
    if (tv) return tv

    const mt = parseMt5Xlsx(wb)
    if (mt) return mt
  }

  // Pick the sheet with the most non-empty rows for plain XLSX
  let bestSheet = wb.sheets[0]!
  for (const s of wb.sheets) {
    if (s.rows.length > bestSheet.rows.length) bestSheet = s
  }

  return parsePlainTable(bestSheet.rows, mapping, { source: 'plain-xlsx', label: 'Excel spreadsheet' })
}

export function parseFile(bytes: Uint8Array, name: string, mapping?: Mapping): Parsed {
  try {
    if (!bytes || bytes.length === 0) {
      throw new ImportError('This file is empty. Drop a trade list, equity curve, or returns file to get started.')
    }
    if (isZipBytes(bytes)) {
      return parseXlsxFile(bytes, mapping)
    }
    if (name.toLowerCase().endsWith('.xlsx')) {
      throw new ImportError("This file ends in .xlsx, but it isn't a valid Excel workbook. Try saving it again as .xlsx or .csv.")
    }
    const text = decodeBytes(bytes)
    return parseStructuredText(text, mapping)
  } catch (err) {
    if (err instanceof ImportError) throw err
    throw new ImportError("Couldn't read that file. It may be damaged or in an unsupported format.")
  }
}

export function parseText(text: string, mapping?: Mapping): Parsed {
  try {
    const clean = stripBom(text ?? '').trim()
    if (!clean) {
      throw new ImportError('Nothing was pasted. Paste some numbers or a table to get started.')
    }
    if (mapping) {
      return parsePastedTableOrList(clean, mapping)
    }
    if (looksLikeJson(clean) || looksLikeHtml(clean)) {
      return parseStructuredText(clean)
    }
    // Check if pasted text is a known structured CSV format
    const lines = clean.split(/\r?\n/)
    if (lines.length >= 2) {
      const btWriter = parseBacktraderWriter(clean)
      if (btWriter) return btWriter

      const delim = detectDelimiter(clean)
      const rows = parseCsv(clean, delim)
      if (rows.length >= 2 && rows[0]!.length >= 3) {
        detectThinkOrSwim(rows)
        const known =
          parseTradingViewRows(rows) ??
          parseIbkrActivity(rows) ??
          parseIbkrFlex(rows) ??
          parseQuantConnectCsv(rows) ??
          parseTradovate(rows) ??
          parseNinjaTrader(rows) ??
          parseBacktestingPy(rows) ??
          parseVectorBt(rows) ??
          parseMetaTraderCsv(rows)
        if (known) return known
      }
    }
    return parsePastedTableOrList(clean)
  } catch (err) {
    if (err instanceof ImportError && !/numeric column|usable numbers/.test(err.message)) throw err
    if (err instanceof ImportError) throw new ImportError("We couldn't read numbers in what you pasted. Put one result on each line, like 0.4% or -1.1%.")
    throw new ImportError("Couldn't read what you pasted. Try pasting a plain list of numbers or a CSV table.")
  }
}
