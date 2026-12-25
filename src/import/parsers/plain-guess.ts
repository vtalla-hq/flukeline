import { detectDateOrder, parseDate } from '../date'
import { detectNumberFormat, extractCurrencyFromHeader, parseNumber, type NumberFormat } from '../number'
import { ImportError, type DateOrder, type Kind, type Mapping } from '../types'

const BENCHMARK_RE = /^(?:(?:benchmark|bench|bmk|spy|spx|s&p ?500|sp500|qqq|nasdaq|market|mkt|index|asset|underlying|buy ?(?:and|&|n)? ?hold|b&h|bnh|hold(?:ing)?)(?: (?:daily )?(?:ret|returns?|equity|value|curve|pct|%))?)$/i
const STRATEGY_RE = /\b(?:strategy|strat|system|portfolio|algo)\b/i
/** Columns that usually sit beside one strategy, rather than being versions of it. */
const MARKET_LIKE_RE = /ret|chg|change|pct|price|close|signal|weight|market|asset|position|vol/i
const CUMULATIVE_RE = /^(?:cum|cumulative|running|total) ?(?:.*)?$/i
const PROFIT_RE = /\b(?:net\s*p&l|net\s*pnl|net\s*profit|realized|pnl|p&l|p\/l|profit)\b/i
/** Names that can only mean account value, even when the numbers look odd. */
const ACCOUNT_RE = /\b(?:equity|balance|nav|account|capital|wealth)\b/i
const NON_VARIANT_ROLE_RE =
  /^(?:open|high|low|close|adj[\s_-]?close|adjusted[\s_-]?close|volume|vol|vwap|open[\s_-]?interest|oi|bid|ask|(?:\w+ )*(?:drawdown|dd)(?: (?:pct|%))?|fees?|commission|comm|swap|tax(?:es)?|qty|quantity|size|contracts?|shares?|price|entry[\s_-]?price|exit[\s_-]?price|sl|tp|mae|mfe|etd|bars?|cash|leverage|exposure|positions?|cum(?:ulative)?[\s_-]?.*|benchmark|bench|bmk)$/i
const INDEX_HEADER_RE = /^(?:|#|id|idx|index|row|no\.?|unnamed:\s*0|bar|step|n)$/i
const TRADE_HEADER_RE = /\b(?:profit|pnl|p&l|p\/l|realized|gain|loss|trade|entry|exit|side|direction)\b/i
const EQUITY_HEADER_RE = /\b(?:equity|balance|nav|portfolio|account|capital|wealth|value)\b/i
const RETURN_HEADER_RE = /\b(?:ret|return|returns|pct|chg|change|daily|monthly|weekly)\b/i
const DATE_HEADER_RE = /\b(?:date|time|timestamp|datetime|day|period|month|year|exit)\b/i

export interface ColProfile {
  idx: number
  header: string
  nonEmpty: number
  numValid: number
  numRatio: number
  numFmt: NumberFormat
  dateOrder: DateOrder
  dateAmbiguous: boolean
  dateRatio: number
  sampleNums: number[]
  isIndex: boolean
  isBenchmark: boolean
  isKnownNonVariant: boolean
}

export function normHeader(s: string): string {
  return s.trim().toLowerCase().replace(/[\s_-]+/g, ' ').trim()
}

function medianAbs(vals: readonly number[]): number {
  if (vals.length === 0) return 0
  const nonZero = vals.filter((v) => v !== 0).map((v) => Math.abs(v))
  const arr = nonZero.length >= vals.length * 0.2 ? nonZero : vals.map((v) => Math.abs(v))
  arr.sort((a, b) => a - b)
  const mid = arr.length >> 1
  return arr.length % 2 === 1 ? arr[mid]! : (arr[mid - 1]! + arr[mid]!) / 2
}

function percentileAbs(vals: readonly number[], p: number): number {
  if (vals.length === 0) return 0
  const arr = vals.map((v) => Math.abs(v)).sort((a, b) => a - b)
  return arr[Math.min(arr.length - 1, Math.floor(arr.length * p))]!
}

export function looksLikeHeaderRow(row0: readonly string[], row1: readonly string[] | undefined): boolean {
  if (!row1) return false
  let r0Text = 0
  let r0NumOrDate = 0
  let r1NumOrDate = 0
  for (let i = 0; i < row0.length; i++) {
    const c0 = (row0[i] ?? '').trim()
    if (!c0) continue
    if (parseNumber(c0, 'dot') !== null || parseNumber(c0, 'comma') !== null || parseDate(c0, 'mdy') !== null || parseDate(c0, 'dmy') !== null) {
      r0NumOrDate++
    } else {
      r0Text++
    }
  }
  for (let i = 0; i < row1.length; i++) {
    const c1 = (row1[i] ?? '').trim()
    if (!c1) continue
    if (parseNumber(c1, 'dot') !== null || parseNumber(c1, 'comma') !== null || parseDate(c1, 'mdy') !== null || parseDate(c1, 'dmy') !== null) {
      r1NumOrDate++
    }
  }
  return r0Text > 0 && r0Text >= r0NumOrDate && r1NumOrDate > 0
}

export function profileColumns(headers: readonly string[], dataRows: readonly string[][]): ColProfile[] {
  const sampleLen = Math.min(dataRows.length, 2000)
  const profiles: ColProfile[] = []

  for (let c = 0; c < headers.length; c++) {
    const header = headers[c] ?? ''
    const sampleStrings: string[] = []
    let nonEmpty = 0
    for (let r = 0; r < sampleLen; r++) {
      const cell = (dataRows[r]?.[c] ?? '').trim()
      if (cell) { nonEmpty++; sampleStrings.push(cell) }
    }

    const numFmt = detectNumberFormat(sampleStrings)
    const dateInfo = detectDateOrder(sampleStrings)

    const sampleNums: number[] = []
    let numValid = 0
    for (let i = 0; i < sampleStrings.length; i++) {
      const n = parseNumber(sampleStrings[i]!, numFmt.decimal)
      if (n !== null) { numValid++; sampleNums.push(n) }
    }

    const numRatio = nonEmpty > 0 ? numValid / nonEmpty : 0
    const hNorm = normHeader(header)

    let isSeq = sampleNums.length >= 3 && numRatio >= 0.98 && !numFmt.hasPercent && !numFmt.currency
    if (isSeq) {
      const first = sampleNums[0]!
      if (first !== 0 && first !== 1) {
        isSeq = false
      } else {
        for (let i = 1; i < sampleNums.length; i++) {
          if (sampleNums[i] !== sampleNums[i - 1]! + 1) { isSeq = false; break }
        }
      }
    }

    const isIndex = isSeq && (INDEX_HEADER_RE.test(hNorm) || c === 0)
    const isBenchmark = BENCHMARK_RE.test(hNorm) || hNorm.includes('benchmark')
    const isKnownNonVariant = isBenchmark || NON_VARIANT_ROLE_RE.test(hNorm)

    profiles.push({
      idx: c,
      header,
      nonEmpty,
      numValid,
      numRatio,
      numFmt,
      dateOrder: dateInfo.order,
      dateAmbiguous: dateInfo.ambiguous,
      dateRatio: dateInfo.validRatio,
      sampleNums,
      isIndex,
      isBenchmark,
      isKnownNonVariant,
    })
  }

  const numericCols = profiles.filter((p) => p.numRatio >= 0.6 && p.dateRatio < 0.7)
  if (numericCols.length === 1 && numericCols[0]!.isIndex) {
    numericCols[0]!.isIndex = false
  }
  return profiles
}

function looksLikeEquity(nums: readonly number[], minPositive = 0.98): boolean {
  if (nums.length < 3) return false
  let posCount = 0
  for (const n of nums) if (n > 0) posCount++
  if (posCount / nums.length < minPositive) return false

  const steps: number[] = []
  for (let i = 1; i < nums.length; i++) {
    const prev = nums[i - 1]!
    if (prev > 0) steps.push(Math.abs(nums[i]! - prev) / prev)
  }
  if (steps.length === 0) return false
  steps.sort((a, b) => a - b)
  const medStep = steps[steps.length >> 1]!
  return medStep < 0.25 && (Math.max(...nums) > 1 || Math.min(...nums) >= 0.5)
}

function looksLikeReturns(nums: readonly number[], hasPercent: boolean): boolean {
  if (nums.length === 0) return false
  let neg = 0
  let pos = 0
  for (const n of nums) {
    if (n < 0) neg++
    else if (n > 0) pos++
  }
  const p90 = percentileAbs(nums, 0.9)
  const med = medianAbs(nums)
  if (hasPercent) return p90 < 100
  if (p90 <= 0.5 && (neg > 0 || med < 0.15)) return true
  if (neg > 0 && pos > 0 && p90 <= 25 && med <= 10) return true
  return false
}

function datesAreIrregularOrRepeated(dataRows: readonly string[][], dateCol: number, order: DateOrder): boolean {
  const limit = Math.min(dataRows.length, 500)
  let prev: number | null = null
  let totalPairs = 0
  let repeats = 0
  let asc = 0
  let desc = 0
  for (let r = 0; r < limit; r++) {
    const t = parseDate(dataRows[r]?.[dateCol] ?? '', order)
    if (t === null) continue
    if (prev !== null) {
      totalPairs++
      if (t === prev) repeats++
      else if (t > prev) asc++
      else desc++
    }
    prev = t
  }
  if (totalPairs < 4) return false
  return repeats / totalPairs >= 0.15 || (asc > 0 && desc > 0 && Math.min(asc, desc) / totalPairs >= 0.15)
}

export function guessAutoMapping(
  profiles: readonly ColProfile[],
  dataRows: readonly string[][],
): { mapping: Mapping; notes: string[]; variantCols: number[] } {
  const notes: string[] = []
  const dateCandidates = profiles.filter((p) => p.dateRatio >= 0.7 && !p.isIndex)
  const dateProfile =
    dateCandidates.find((p) => normHeader(p.header).includes('exit')) ??
    dateCandidates.find((p) => DATE_HEADER_RE.test(normHeader(p.header))) ??
    dateCandidates[0] ??
    null

  const numericCandidates = profiles.filter(
    (p) => p.idx !== dateProfile?.idx && !p.isIndex && p.numRatio >= 0.6 && p.sampleNums.length > 0,
  )
  if (numericCandidates.length === 0) {
    throw new ImportError("Couldn't find a numeric column in that file.")
  }

  const benchmarkCols = numericCandidates.filter((p) => p.isBenchmark)
  const nonBench = numericCandidates.filter((p) => !p.isBenchmark)
  const usable = nonBench.filter((p) => !p.isKnownNonVariant)
  // Prices, volume and the like are only judged when there is nothing else in the file.
  const pool = usable.length > 0 ? usable : nonBench.length > 0 ? nonBench : numericCandidates
  const ignoredBenchmarks = nonBench.length > 0 ? benchmarkCols.map((b) => b.header || `Column ${b.idx + 1}`) : []

  const hasTradeHeader = profiles.some((p) => TRADE_HEADER_RE.test(normHeader(p.header)) && !normHeader(p.header).includes('drawdown'))
  const irregularDates = dateProfile ? datesAreIrregularOrRepeated(dataRows, dateProfile.idx, dateProfile.dateOrder) : false

  let primary =
    pool.find((p) => PROFIT_RE.test(normHeader(p.header))) ??
    pool.find((p) => STRATEGY_RE.test(normHeader(p.header))) ??
    pool.find((p) => RETURN_HEADER_RE.test(normHeader(p.header))) ??
    pool.find((p) => EQUITY_HEADER_RE.test(normHeader(p.header))) ??
    pool[0]!

  const head = normHeader(primary.header)
  // "total" can also mean one day's total. Those keep changing sign; a running total rarely does.
  const flips = primary.sampleNums.filter((x, i) => i > 0 && x * primary.sampleNums[i - 1]! < 0).length
  const running = CUMULATIVE_RE.test(head) && !ACCOUNT_RE.test(head) && !(head.startsWith('total') && flips > primary.sampleNums.length * 0.1)
  if (running && PROFIT_RE.test(head)) throw new ImportError('This looks like a running total of profit. Export the profit of each trade, or the account value, instead.')
  const steps = primary.sampleNums.slice(1).map((x, i) => x - primary.sampleNums[i]!)
  // A running return starts near zero. One that starts near 1 is a growth factor, which works as account value.
  const runningReturn = running && /ret(?:urns?)?\b/.test(head) && Math.abs(primary.sampleNums[0]!) < (primary.numFmt.hasPercent || medianAbs(steps) > 0.2 ? 50 : 0.5)

  let kind: Kind
  if (runningReturn || (running && looksLikeEquity(primary.sampleNums))) kind = 'equity'
  else if (hasTradeHeader) kind = 'trades'
  else if (ACCOUNT_RE.test(head) && !RETURN_HEADER_RE.test(head) && primary.sampleNums[0]! > 0 && looksLikeEquity(primary.sampleNums, 0.5)) kind = 'equity'
  else if (EQUITY_HEADER_RE.test(normHeader(primary.header)) && looksLikeEquity(primary.sampleNums)) kind = 'equity'
  else if (RETURN_HEADER_RE.test(normHeader(primary.header))) kind = 'returns'
  else if (irregularDates) kind = 'trades'
  else if (looksLikeEquity(primary.sampleNums)) kind = 'equity'
  else if (looksLikeReturns(primary.sampleNums, primary.numFmt.hasPercent || normHeader(primary.header).includes('%')) && !primary.numFmt.currency) kind = 'returns'
  else if (primary.numFmt.currency) kind = 'trades'
  else if (looksLikeReturns(primary.sampleNums, false)) kind = 'returns'
  else kind = 'trades'

  let variants = false
  let variantCols: number[] = []
  if (kind === 'returns' || kind === 'equity') {
    const varCandidates = pool.filter((p) => !p.isKnownNonVariant)
    const named = varCandidates.filter((p) => STRATEGY_RE.test(normHeader(p.header)))
    // "returns, strategy" is a market beside one strategy, not two versions of it.
    const beside = varCandidates.filter((p) => !named.includes(p))
    if (named.length === 1 && beside.length > 0 && (beside.length <= 2 || beside.every((p) => MARKET_LIKE_RE.test(normHeader(p.header))))) {
      primary = named[0]!
      notes.push(`Judging "${primary.header}" and leaving out ${varCandidates.filter((p) => p !== primary).map((p) => `"${p.header}"`).join(' and ')}.`)
    } else if (varCandidates.length >= 2) {
      if (kind === 'returns') {
        const allRet = varCandidates.every((p) => looksLikeReturns(p.sampleNums, p.numFmt.hasPercent || normHeader(p.header).includes('%')))
        const meds = varCandidates.map((p) => medianAbs(p.sampleNums)).filter((m) => m > 0)
        const similarScale = meds.length === 0 || Math.max(...meds) / Math.min(...meds) <= 25
        if (allRet && similarScale) {
          variants = true
          variantCols = varCandidates.map((p) => p.idx)
          primary = varCandidates[0]!
        }
      } else if (varCandidates.every((p) => looksLikeEquity(p.sampleNums))) {
        variants = true
        variantCols = varCandidates.map((p) => p.idx)
        primary = varCandidates[0]!
      }
    }
  }

  let unit: 'fraction' | 'percent' | 'money'
  if (kind === 'equity') {
    unit = !runningReturn ? 'money' : head.includes('%') || primary.numFmt.hasPercent || medianAbs(steps) > 0.2 ? 'percent' : 'fraction'
  } else if (kind === 'trades') {
    const h = normHeader(primary.header)
    if (h.includes('%') || /\b(?:pct|percent)\b/.test(h) || primary.numFmt.hasPercent) unit = 'percent'
    else if (RETURN_HEADER_RE.test(h) && !primary.numFmt.currency && !extractCurrencyFromHeader(primary.header) && medianAbs(primary.sampleNums) < 0.5) unit = 'fraction'
    else unit = 'money'
  } else {
    const checkCols = variants ? variantCols.map((idx) => profiles[idx]!) : [primary]
    const anyPct = checkCols.some((p) => normHeader(p.header).includes('%') || /\b(?:pct|percent)\b/.test(normHeader(p.header)) || p.numFmt.hasPercent)
    if (anyPct) {
      unit = 'percent'
    } else if (medianAbs(checkCols.flatMap((p) => p.sampleNums)) > 0.2) {
      unit = 'percent'
      notes.push('Values look like percentages rather than decimals, so they were divided by 100.')
    } else {
      unit = 'fraction'
    }
  }

  if (!variants && numericCandidates.length > 1 && !notes.some((n) => n.startsWith('Judging'))) {
    notes.push(`Reading the column "${primary.header || `Column ${primary.idx + 1}`}" as ${kind === 'equity' ? (runningReturn ? 'running total return' : 'account value') : kind === 'returns' ? 'returns' : 'profit per trade'}.`)
  }
  if (dateProfile?.dateAmbiguous) notes.push('Date order was ambiguous; assumed month/day/year.')
  for (const bName of ignoredBenchmarks) notes.push(`Ignored benchmark column "${bName}".`)

  return {
    mapping: {
      kind,
      date: dateProfile ? dateProfile.idx : null,
      value: primary.idx,
      unit,
      dateOrder: dateProfile ? dateProfile.dateOrder : 'ymd',
      variants,
    },
    notes,
    variantCols,
  }
}
