export type DecimalSep = 'dot' | 'comma'

export interface NumberFormat {
  decimal: DecimalSep
  hasPercent: boolean
  currency: string | null
}

const SYMBOL_TO_CCY = new Map<string, string>([
  ['$', 'USD'],
  ['€', 'EUR'],
  ['£', 'GBP'],
  ['¥', 'JPY'],
  ['₹', 'INR'],
  ['CHF', 'CHF'],
  ['USD', 'USD'],
  ['USDT', 'USDT'],
  ['USDC', 'USDC'],
  ['EUR', 'EUR'],
  ['GBP', 'GBP'],
  ['JPY', 'JPY'],
  ['CAD', 'CAD'],
  ['AUD', 'AUD'],
  ['NZD', 'NZD'],
  ['INR', 'INR'],
  ['CNY', 'CNY'],
  ['HKD', 'HKD'],
  ['SGD', 'SGD'],
  ['SEK', 'SEK'],
  ['NOK', 'NOK'],
  ['PLN', 'PLN'],
  ['BTC', 'BTC'],
  ['ETH', 'ETH'],
])

const CCY_CODES = new Set(SYMBOL_TO_CCY.values())

export function extractCurrencyFromHeader(header: string): string | null {
  const trimmed = header.trim()
  if (!trimmed) return null
  for (const [sym, code] of SYMBOL_TO_CCY) {
    if (sym.length === 1 && trimmed.includes(sym)) return code
  }
  const tokens = trimmed.toUpperCase().split(/[^A-Z0-9]+/)
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i]
    if (t && CCY_CODES.has(t)) return t
  }
  return null
}

export function extractCurrencyFromValue(raw: string): string | null {
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!
    if (ch === '$') return 'USD'
    if (ch === '€') return 'EUR'
    if (ch === '£') return 'GBP'
    if (ch === '¥') return 'JPY'
    if (ch === '₹') return 'INR'
  }
  const m = /\b(USD|USDT|USDC|EUR|GBP|JPY|CAD|AUD|NZD|CHF|INR)\b/i.exec(raw)
  return m && m[1] ? m[1].toUpperCase() : null
}

function stripDecorators(raw: string): { core: string; neg: boolean; pct: boolean; ccy: string | null } | null {
  let s = raw.trim()
  if (!s) return null
  if (s === '-' || s === '—' || s === '–' || s === '−' || s === 'N/A' || s === 'n/a' || s === 'NaN' || s === 'null' || s === 'NULL' || s === '--') {
    return null
  }

  let neg = false
  let pct = false
  let ccy: string | null = null

  // Normalize unicode minuses to ASCII '-'
  if (s.includes('\u2212') || s.includes('\u2013') || s.includes('\u2014')) {
    s = s.replace(/[\u2212\u2013\u2014]/g, '-')
  }

  // Strip surrounding whitespace / NBSP
  s = s.replace(/[\u00a0\u202f\u2009]/g, ' ').trim()

  // Leading currency symbol before parens, e.g. "$(1,200.00)" or "$-1,200"
  if (s.startsWith('$') || s.startsWith('€') || s.startsWith('£') || s.startsWith('¥') || s.startsWith('₹')) {
    ccy = SYMBOL_TO_CCY.get(s[0]!) ?? null
    s = s.slice(1).trim()
  }

  // Accounting parentheses: (123.45) or ($123.45)
  if (s.startsWith('(') && s.endsWith(')')) {
    neg = true
    s = s.slice(1, -1).trim()
  }

  // Leading sign
  if (s.startsWith('-')) {
    neg = !neg
    s = s.slice(1).trim()
  } else if (s.startsWith('+')) {
    s = s.slice(1).trim()
  }

  // Currency after sign or inside parens: "-$1,200", "($50)"
  if (s.startsWith('$') || s.startsWith('€') || s.startsWith('£') || s.startsWith('¥') || s.startsWith('₹')) {
    ccy = ccy ?? SYMBOL_TO_CCY.get(s[0]!) ?? null
    s = s.slice(1).trim()
    if (s.startsWith('-')) {
      neg = !neg
      s = s.slice(1).trim()
    }
  }

  // Trailing percent
  if (s.endsWith('%')) {
    pct = true
    s = s.slice(0, -1).trim()
  }

  // Trailing currency symbol or code: "0,62 $", "10000 USD"
  if (s.endsWith('$') || s.endsWith('€') || s.endsWith('£') || s.endsWith('¥') || s.endsWith('₹')) {
    ccy = ccy ?? SYMBOL_TO_CCY.get(s[s.length - 1]!) ?? null
    s = s.slice(0, -1).trim()
  } else {
    const codeEnd = /\s+([A-Za-z]{3,4})$/.exec(s)
    if (codeEnd && codeEnd[1] && CCY_CODES.has(codeEnd[1].toUpperCase())) {
      ccy = ccy ?? codeEnd[1].toUpperCase()
      s = s.slice(0, codeEnd.index).trim()
    }
  }

  // Leading currency code: "USD 1,200"
  const codeStart = /^([A-Za-z]{3,4})\s+/.exec(s)
  if (codeStart && codeStart[1] && CCY_CODES.has(codeStart[1].toUpperCase())) {
    ccy = ccy ?? codeStart[1].toUpperCase()
    s = s.slice(codeStart[0].length).trim()
  }

  if (!s) return null
  return { core: s, neg, pct, ccy }
}

export function detectNumberFormat(values: readonly string[]): NumberFormat {
  let dotVotes = 0
  let commaVotes = 0
  let pctCount = 0
  let validCount = 0
  let currency: string | null = null

  const limit = Math.min(values.length, 4000)
  for (let i = 0; i < limit; i++) {
    const raw = values[i]
    if (!raw) continue
    const d = stripDecorators(raw)
    if (!d) continue
    if (d.pct) pctCount++
    if (!currency && d.ccy) currency = d.ccy
    const s = d.core
    // Validate characters: digits, space, dot, comma, e/E, +/-
    if (!/^[0-9][0-9 ,.]*(?:[eE][+-]?[0-9]+)?$/.test(s)) continue
    validCount++

    const hasDot = s.includes('.')
    const hasComma = s.includes(',')
    const hasSpace = s.includes(' ')

    if (hasDot && hasComma) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) commaVotes += 5
      else dotVotes += 5
      continue
    }

    if (hasComma) {
      const parts = s.split(',')
      if (parts.length > 2) {
        // Multiple commas: 1,234,567 -> thousands separator -> dot decimal
        dotVotes += 5
      } else {
        const after = parts[1]!
        const before = parts[0]!
        if (hasSpace || before === '0' || after.length !== 3) {
          commaVotes += 3
        } else {
          // Single comma with exactly 3 digits after, e.g. "1,200" -> likely thousands sep
          dotVotes += 1
        }
      }
      continue
    }

    if (hasDot) {
      const parts = s.split('.')
      if (parts.length > 2) {
        // Multiple dots: 1.234.567 -> thousands separator -> comma decimal
        commaVotes += 5
      } else {
        const after = parts[1]!
        const before = parts[0]!
        if (hasSpace || before === '0' || after.length !== 3) {
          dotVotes += 3
        } else {
          // e.g. "1.000" — slightly favors dot unless comma evidence exists
          dotVotes += 1
        }
      }
    }
  }

  const decimal: DecimalSep = commaVotes > dotVotes ? 'comma' : 'dot'
  const hasPercent = validCount > 0 && pctCount / validCount >= 0.5
  return { decimal, hasPercent, currency }
}

export function parseNumber(raw: string, decimal: DecimalSep = 'dot'): number | null {
  if (!raw) return null
  // Fast path for plain ASCII numbers (huge speedup on 200k-row CSVs)
  const c0 = raw.charCodeAt(0)
  if (decimal === 'dot' && ((c0 >= 48 && c0 <= 57) || c0 === 45 || c0 === 43 || c0 === 46)) {
    let simple = true
    for (let i = 1; i < raw.length; i++) {
      const c = raw.charCodeAt(i)
      if (!((c >= 48 && c <= 57) || c === 46 || c === 101 || c === 69 || c === 45 || c === 43)) {
        simple = false
        break
      }
    }
    if (simple) {
      const n = Number(raw)
      return Number.isFinite(n) ? n : null
    }
  }

  const d = stripDecorators(raw)
  if (!d) return null
  let s = d.core

  // Reject trailing/leading weird garbage
  if (!/^[0-9., ]+(?:[eE][+-]?[0-9]+)?$/.test(s)) return null

  if (decimal === 'comma') {
    // Spaces and dots are thousands separators; comma is decimal
    if (s.includes(' ')) s = s.replace(/ /g, '')
    if (s.includes('.')) {
      // Ensure dot groups look valid (not e.g. "1.5" parsed in a dot-only string without comma?)
      s = s.replace(/\./g, '')
    }
    const commaIdx = s.indexOf(',')
    if (commaIdx !== -1) {
      if (s.indexOf(',', commaIdx + 1) !== -1) return null
      s = s.slice(0, commaIdx) + '.' + s.slice(commaIdx + 1)
    }
  } else {
    if (s.includes(' ')) s = s.replace(/ /g, '')
    if (s.includes(',')) s = s.replace(/,/g, '')
    const dotIdx = s.indexOf('.')
    if (dotIdx !== -1 && s.indexOf('.', dotIdx + 1) !== -1) return null
  }

  if (s === '' || s === '.') return null
  const val = Number(s)
  if (!Number.isFinite(val)) return null
  return d.neg ? (val === 0 ? 0 : -val) : val
}

export function parseLooseNumber(raw: string): number | null {
  const fmt = detectNumberFormat([raw])
  return parseNumber(raw, fmt.decimal)
}
