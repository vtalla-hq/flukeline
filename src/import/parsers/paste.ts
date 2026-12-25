import { detectDelimiter, parseCsv } from '../csv'
import { ImportError, type Mapping, type Parsed } from '../types'
import { parsePlainTable } from './plain'

function isSingleLocaleNumber(line: string): boolean {
  const s = line.trim()
  // e.g. "1 234,56", "-500,25", "1.234,56", "$1,234.56", "$(1,200.00)", "1,2%", "−12,34 €"
  if (/^[+-]?[$€£¥₹]?\s*\(?[+-]?[$€£¥₹]?\s*\d{1,3}(?:[ .]\d{3})*,\d+\)?\s*%?\s*[$€£¥₹]?$/.test(s)) return true
  if (/^[+-]?[$€£¥₹]?\s*\(?[+-]?[$€£¥₹]?\s*\d+,\d+\)?\s*%?\s*[$€£¥₹]?$/.test(s)) return true
  if (/^[+-]?[$€£¥₹]?\s*\(?[+-]?[$€£¥₹]?\s*\d{1,3}(?:,\d{3})+(?:\.\d+)?\)?\s*%?\s*[$€£¥₹]?$/.test(s)) return true
  return false
}

function splitPastedNumbers(trimmed: string): string[] {
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  const hasTabs = trimmed.includes('\t')
  const hasSemi = trimmed.includes(';')

  if (lines.length >= 2 && !hasTabs && !hasSemi) {
    const allSinglePerLine = lines.every((l) => {
      if (isSingleLocaleNumber(l)) return true
      if (l.includes(',')) return false
      const parts = l.split(/\s+/)
      return parts.length === 1 || parts.every((p, i) => i === 0 || /^\d{3}(?:[.,]\d+)?%?$/.test(p))
    })
    if (allSinglePerLine) {
      return lines
    }
  }

  if (hasTabs) {
    return trimmed
      .split(/[\r\n\t]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }

  if (hasSemi) {
    return trimmed
      .split(/[\r\n;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
  }

  // Single line or multi-line comma/whitespace list
  if (trimmed.includes(',')) {
    const commaParts = trimmed
      .split(/[\r\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
    // Distinguish "1.2%, -0.5%, 2.1%" from a single EU decimal "1,25"
    if (commaParts.length >= 2) {
      return commaParts
    }
  }

  return trimmed
    .split(/\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const DATED_LINE = /^(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}(?:[ T]\d{1,2}:\d{2}(?::\d{2})?)?)\s+(\S+)$/

export function parsePastedTableOrList(text: string, mapping?: Mapping): Parsed {
  const trimmed = text.trim()
  // "2024-01-02 0.4%" on each line: a date, a space, a number.
  const raw = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean), dated = raw.filter((l) => DATED_LINE.test(l))
  if (raw.length >= 2 && dated.length >= raw.length * 0.8) {
    // Split here, so a decimal comma isn't mistaken for a column break.
    return parsePlainTable([['Date', 'Value'], ...dated.map((l) => DATED_LINE.exec(l)!.slice(1, 3))], mapping, { source: 'pasted', label: 'Pasted table' })
  }
  if (!trimmed) {
    throw new ImportError('Nothing was pasted. Paste some numbers or a table to get started.')
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)

  // Check if every line is a single locale-formatted number (e.g. "1 234,56\n-500,25")
  const allSingleNums = lines.length >= 2 && lines.every(isSingleLocaleNumber)

  // Check if it looks like a multi-column table (>= 2 lines with consistent >= 2 columns)
  if (lines.length >= 2 && !allSingleNums) {
    const delim = detectDelimiter(trimmed)
    const rows = parseCsv(trimmed, delim)
    const colCounts = rows.slice(0, 20).map((r) => r.length)
    const firstCols = colCounts[0] ?? 0
    const isTable =
      firstCols >= 2 &&
      colCounts.filter((c) => c === firstCols).length >= Math.ceil(colCounts.length * 0.7)

    if (isTable) {
      return parsePlainTable(rows, mapping, { source: 'pasted', label: 'Pasted table' })
    }
  }

  const tokens = splitPastedNumbers(trimmed)
  if (tokens.length === 0) {
    throw new ImportError("Couldn't find any numbers in what you pasted.")
  }

  const rows = tokens.map((t) => [t])
  return parsePlainTable(rows, mapping, {
    source: 'pasted',
    label: 'Pasted numbers',
    forcedHeaders: ['Value'],
  })
}
