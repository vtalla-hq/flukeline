import { parseDate } from '../date'
import { extractCurrencyFromHeader, parseNumber } from '../number'
import { ImportError, type Mapping, type Parsed, type Point, type Trade, type Variants } from '../types'
import { guessAutoMapping, looksLikeHeaderRow, normHeader, profileColumns } from './plain-guess'

const PREVIEW_ROW_CAP = 50

function shouldReverseChronology(times: readonly (number | null)[]): boolean {
  let asc = 0
  let desc = 0
  let prev: number | null = null
  const limit = Math.min(times.length, 500)
  for (let i = 0; i < limit; i++) {
    const t = times[i] ?? null
    if (t === null) continue
    if (prev !== null) {
      if (t > prev) asc++
      else if (t < prev) desc++
    }
    prev = t
  }
  return desc > 0 && desc > asc * 3
}

/** Turns a running total return into account value, so 0.25 (or 25%) becomes 1.25. Money stays as it is. */
const level = (v: number, unit: Mapping['unit']) => (unit === 'money' ? v : 1 + v / (unit === 'percent' ? 100 : 1))

/** Some cells say "0.61%" and others "0.0061". True when the ones with no sign are clearly fractions. */
function mixedPercent(cells: readonly string[], decimal: 'dot' | 'comma'): boolean {
  const size = (list: string[]) => { const v = list.map((c) => Math.abs(parseNumber(c, decimal) ?? 0)).filter((x) => x > 0).sort((a, b) => a - b); return v[v.length >> 1] ?? 0 }
  const signed = size(cells.filter((c) => c.includes('%'))), bare = size(cells.filter((c) => !c.includes('%')))
  return signed > 0 && bare > 0 && bare < signed / 10
}

export function parsePlainTable(
  rawRows: readonly string[][],
  explicitMapping?: Mapping,
  meta?: { source?: string; label?: string; forcedHeaders?: string[] },
): Parsed {
  const nonEmptyRows = rawRows.filter((r) => r.some((c) => c.trim().length > 0))
  if (nonEmptyRows.length === 0) {
    throw new ImportError('This file is empty. Drop a trade list, equity curve, or returns file to get started.')
  }

  let maxCols = 0
  for (let i = 0; i < Math.min(nonEmptyRows.length, 100); i++) {
    if (nonEmptyRows[i]!.length > maxCols) maxCols = nonEmptyRows[i]!.length
  }

  let headers: string[]
  let dataRows: string[][]
  if (meta?.forcedHeaders) {
    headers = meta.forcedHeaders
    dataRows = nonEmptyRows as string[][]
  } else if (looksLikeHeaderRow(nonEmptyRows[0]!, nonEmptyRows[1])) {
    headers = Array.from({ length: maxCols }, (_, i) => (nonEmptyRows[0]![i] ?? '').trim())
    dataRows = nonEmptyRows.slice(1) as string[][]
  } else {
    headers = Array.from({ length: maxCols }, (_, i) => `Column ${i + 1}`)
    dataRows = nonEmptyRows as string[][]
  }

  if (dataRows.length === 0) {
    throw new ImportError('Only a header row was found and no data rows.')
  }

  const profiles = profileColumns(headers, dataRows)
  const notes: string[] = []
  let mapping: Mapping
  let variantCols: number[] = []

  if (explicitMapping) {
    if (explicitMapping.value < 0 || explicitMapping.value >= headers.length) {
      throw new ImportError('The selected value column is out of range for this table.')
    }
    if (explicitMapping.date !== null && (explicitMapping.date < 0 || explicitMapping.date >= headers.length)) {
      throw new ImportError('The selected date column is out of range for this table.')
    }
    mapping = { ...explicitMapping }
    if (mapping.variants && (mapping.kind === 'returns' || mapping.kind === 'equity')) {
      const numeric = profiles.filter((p) => p.idx !== mapping.date && !p.isIndex && !p.isBenchmark && p.numRatio >= 0.5)
      const likely = numeric.filter((p) => !p.isKnownNonVariant)
      variantCols = (likely.length >= 2 ? likely : numeric).map((p) => p.idx)
      if (!variantCols.includes(mapping.value)) variantCols.unshift(mapping.value)
    }
  } else {
    const guessed = guessAutoMapping(profiles, dataRows)
    mapping = guessed.mapping
    notes.push(...guessed.notes)
    variantCols = guessed.variantCols
  }

  const table = {
    headers: headers.map((h, i) => h || `Column ${i + 1}`),
    rows: dataRows.slice(0, PREVIEW_ROW_CAP).map((r) => Array.from({ length: headers.length }, (_, i) => r[i] ?? '')),
  }

  const valProfile = profiles[mapping.value]!
  const currency = extractCurrencyFromHeader(valProfile.header) ?? valProfile.numFmt.currency ?? null
  const source = meta?.source ?? 'plain-table'
  const label = meta?.label ?? 'Plain table'

  if (mapping.variants && (mapping.kind === 'returns' || mapping.kind === 'equity') && variantCols.length >= 2) {
    const colDecimals = variantCols.map((idx) => profiles[idx]!.numFmt.decimal)
    const rawCols: number[][] = variantCols.map(() => [])
    const times: (number | null)[] = []
    let skipped = 0

    for (let r = 0; r < dataRows.length; r++) {
      const row = dataRows[r]!
      const parsedVals: number[] = []
      let ok = true
      for (let k = 0; k < variantCols.length; k++) {
        const v = parseNumber(row[variantCols[k]!] ?? '', colDecimals[k]!)
        if (v === null) { ok = false; break }
        parsedVals.push(v)
      }
      if (!ok) { skipped++; continue }
      times.push(mapping.date !== null ? parseDate(row[mapping.date] ?? '', mapping.dateOrder) : null)
      for (let k = 0; k < variantCols.length; k++) rawCols[k]!.push(parsedVals[k]!)
    }

    // A row with a bad date has to go before moves are worked out, or the move into it is lost.
    const undated = mapping.date === null ? 0 : times.filter((t) => t === null).length
    if (undated > 0 && undated < times.length / 2) {
      const keep = times.map((t) => t !== null)
      for (const col of rawCols) col.splice(0, col.length, ...col.filter((_, i) => keep[i]))
      times.splice(0, times.length, ...times.filter((t) => t !== null))
      notes.push(`Left out ${undated} ${undated === 1 ? 'row' : 'rows'} with no readable date.`)
    }
    if (times.length === 0) {
      throw new ImportError("Couldn't find any complete rows across the strategy columns.")
    }
    if (shouldReverseChronology(times)) {
      times.reverse()
      for (const col of rawCols) col.reverse()
    }

    const names = variantCols.map((idx) => headers[idx] || `Column ${idx + 1}`)
    let variantsObj: Variants
    let points: Point[]

    if (mapping.kind === 'returns') {
      const div = mapping.unit === 'percent' ? 100 : 1
      const fracCols = rawCols.map((col) => col.map((v) => v / div))
      variantsObj = { names, times, columns: fracCols }
      points = times.map((t, i) => ({ t, v: fracCols[0]![i]! }))
    } else {
      const retTimes: (number | null)[] = []
      const retCols: number[][] = variantCols.map(() => [])
      for (let i = 1; i < times.length; i++) {
        let ok = true
        const stepRets: number[] = []
        for (let k = 0; k < variantCols.length; k++) {
          const prev = level(rawCols[k]![i - 1]!, mapping.unit)
          if (prev <= 0) { ok = false; break }
          stepRets.push(level(rawCols[k]![i]!, mapping.unit) / prev - 1)
        }
        if (ok) {
          retTimes.push(times[i]!)
          for (let k = 0; k < variantCols.length; k++) retCols[k]!.push(stepRets[k]!)
        }
      }
      variantsObj = { names, times: retTimes, columns: retCols }
      points = times.map((t, i) => ({ t, v: level(rawCols[0]![i]!, mapping.unit) }))
    }

    if (skipped > 0) notes.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with missing values.`)
    return {
      source,
      label,
      kind: mapping.kind,
      trades: [],
      points,
      variants: variantsObj,
      startingBalance: mapping.kind === 'equity' && points.length > 0 ? points[0]!.v : null,
      currency,
      notes,
      table,
      mapping,
    }
  }

  const dec = valProfile.numFmt.decimal
  let skipped = 0

  if (mapping.kind === 'trades') {
    const colEntryDate = profiles.find((p) => p.idx !== mapping.date && p.dateRatio >= 0.7 && normHeader(p.header).includes('entry'))?.idx ?? -1
    const colSide = profiles.find((p) => /^(?:side|direction|type|market pos\.?)$/i.test(normHeader(p.header)))?.idx ?? -1
    const colSym = profiles.find((p) => /^(?:symbol|ticker|instrument|item|contract|asset)$/i.test(normHeader(p.header)))?.idx ?? -1
    const colFees = profiles.find((p) => /^(?:fees?|commission|comm)$/i.test(normHeader(p.header)))?.idx ?? -1
    const feeDec = colFees >= 0 ? profiles[colFees]!.numFmt.decimal : 'dot'

    const trades: Trade[] = []
    for (let r = 0; r < dataRows.length; r++) {
      const row = dataRows[r]!
      const v = parseNumber(row[mapping.value] ?? '', dec)
      if (v === null) { skipped++; continue }
      const exit = mapping.date !== null ? parseDate(row[mapping.date] ?? '', mapping.dateOrder) : null
      const entry = colEntryDate >= 0 ? parseDate(row[colEntryDate] ?? '', mapping.dateOrder) : null
      const feeVal = colFees >= 0 ? parseNumber(row[colFees] ?? '', feeDec) : null
      const sideRaw = colSide >= 0 ? normHeader(row[colSide] ?? '') : ''
      const side: 'long' | 'short' | null =
        sideRaw.includes('long') || sideRaw === 'buy' ? 'long' : sideRaw.includes('short') || sideRaw === 'sell' ? 'short' : null
      trades.push({
        entry,
        exit,
        pnl: mapping.unit === 'money' ? v : null,
        ret: mapping.unit === 'percent' ? v / 100 : mapping.unit === 'fraction' ? v : null,
        fees: feeVal !== null ? Math.abs(feeVal) : null,
        notional: null,
        side,
        symbol: colSym >= 0 ? (row[colSym] ?? '').trim() || null : null,
      })
    }

    if (trades.length === 0) throw new ImportError("Couldn't find any usable numbers in that file.")
    if (mapping.date !== null) trades.sort((a, b) => (a.exit ?? 0) - (b.exit ?? 0))
    if (skipped > 0) notes.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with a missing or unreadable value.`)

    return {
      source,
      label,
      kind: 'trades',
      trades,
      points: [],
      variants: null,
      startingBalance: null,
      currency: mapping.unit === 'money' ? currency : null,
      notes,
      table,
      mapping,
    }
  }

  const points: Point[] = []
  const div = mapping.kind === 'returns' && mapping.unit === 'percent' ? 100 : 1
  const mixed = div === 100 && mixedPercent(dataRows.map((r) => r[mapping.value] ?? ''), dec)
  if (mixed) notes.push('Some values have a % sign and some are plain fractions. Each was read its own way, so check the total looks right.')
  let copies = 0
  for (let r = 0; r < dataRows.length; r++) {
    const row = dataRows[r]!
    const v = parseNumber(row[mapping.value] ?? '', dec)
    if (v === null) { skipped++; continue }
    if (mapping.date !== null && r > 0 && v !== 0 && row.every((c, i) => c === dataRows[r - 1]![i])) { copies++; continue }
    points.push({
      t: mapping.date !== null ? parseDate(row[mapping.date] ?? '', mapping.dateOrder) : null,
      v: mapping.kind === 'equity' ? level(v, mapping.unit) : v / (mixed && !(row[mapping.value] ?? '').includes('%') ? 1 : div),
    })
  }

  if (points.length === 0) throw new ImportError("Couldn't find any usable numbers in that file.")
  if (copies > 0) notes.push(`${copies} ${copies === 1 ? 'row is an exact copy' : 'rows are exact copies'} of the row before. We counted ${copies === 1 ? 'it' : 'them'} once.`)
  if (mapping.date !== null && shouldReverseChronology(points.map((p) => p.t))) points.reverse()
  if (skipped > 0) notes.push(`Skipped ${skipped} ${skipped === 1 ? 'row' : 'rows'} with a missing or unreadable value.`)

  return {
    source,
    label,
    kind: mapping.kind,
    trades: [],
    points,
    variants: null,
    startingBalance: mapping.kind === 'equity' ? points[0]!.v : null,
    currency: mapping.kind === 'equity' && mapping.unit === 'money' ? currency : null,
    notes,
    table,
    mapping,
  }
}
