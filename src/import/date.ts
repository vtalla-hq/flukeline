import type { DateOrder } from './types'

export interface DateDetection {
  order: DateOrder
  ambiguous: boolean
  validRatio: number
}

const MIN_UNIX_SEC = 157766400 // 1975-01-01
const MAX_UNIX_SEC = 4102444800 // 2100-01-01
const MIN_UNIX_MS = MIN_UNIX_SEC * 1000
const MAX_UNIX_MS = MAX_UNIX_SEC * 1000

function makeUtc(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0, ms = 0): number | null {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return null
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59 || ss < 0 || ss > 59 || ms < 0 || ms > 999) return null
  const t = Date.UTC(y, m - 1, d, hh, mm, ss, ms)
  const check = new Date(t)
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    return null
  }
  return t
}

function expandYear(y: number): number {
  if (y >= 100) return y
  return y >= 70 ? 1900 + y : 2000 + y
}

function parseTimePart(timeStr: string): [number, number, number, number] | null {
  const s = timeStr.trim()
  if (!s) return [0, 0, 0, 0]
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?(?:\s*(AM|PM))?$/i.exec(s)
  if (!m) return null
  let hh = Number(m[1])
  const mm = Number(m[2])
  const ss = m[3] ? Number(m[3]) : 0
  const ms = m[4] ? Number(m[4].slice(0, 3).padEnd(3, '0')) : 0
  const ampm = m[5]?.toUpperCase()
  if (ampm) {
    if (hh < 1 || hh > 12) return null
    if (ampm === 'AM') {
      if (hh === 12) hh = 0
    } else {
      if (hh !== 12) hh += 12
    }
  }
  return [hh, mm, ss, ms]
}

export function parseDate(raw: string, order: DateOrder = 'mdy'): number | null {
  if (!raw) return null
  const s = raw.trim()
  const len = s.length
  if (len < 6 || len > 40) return null

  // Fast path: YYYY-MM-DD (10 chars)
  if (len === 10 && s.charCodeAt(4) === 45 && s.charCodeAt(7) === 45) {
    const y = Number(s.slice(0, 4))
    const m = Number(s.slice(5, 7))
    const d = Number(s.slice(8, 10))
    if (Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d)) {
      return makeUtc(y, m, d)
    }
  }

  // Fast path: YYYY-MM-DD HH:MM(:SS) or YYYY.MM.DD HH:MM(:SS)
  if (
    len >= 16 &&
    (s.charCodeAt(4) === 45 || s.charCodeAt(4) === 46) &&
    s.charCodeAt(7) === s.charCodeAt(4) &&
    s.charCodeAt(10) === 32 &&
    !s.includes('+') &&
    s.indexOf('Z') === -1 &&
    s.indexOf('-', 10) === -1
  ) {
    const y = Number(s.slice(0, 4))
    const m = Number(s.slice(5, 7))
    const d = Number(s.slice(8, 10))
    const tp = parseTimePart(s.slice(11))
    if (tp && Number.isInteger(y) && Number.isInteger(m) && Number.isInteger(d)) {
      return makeUtc(y, m, d, tp[0], tp[1], tp[2], tp[3])
    }
  }

  // Compact ISO with explicit timezone (Z or +/-HH:MM or +/-HHMM)
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const normalized = s.includes(' ') ? s.replace(' ', 'T') : s
    const t = Date.parse(normalized)
    return Number.isFinite(t) ? t : null
  }

  // ISO with T and no zone: treat wall clock as UTC
  const isoNoZone = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T,\s]+(.+))?$/.exec(s)
  if (isoNoZone) {
    const tp = isoNoZone[4] ? parseTimePart(isoNoZone[4]) : ([0, 0, 0, 0] as [number, number, number, number])
    if (!tp) return null
    return makeUtc(Number(isoNoZone[1]), Number(isoNoZone[2]), Number(isoNoZone[3]), tp[0], tp[1], tp[2], tp[3])
  }

  // YYYY.MM.DD or YYYY/MM/DD with optional time
  const ymdDot = /^(\d{4})[./](\d{1,2})[./](\d{1,2})(?:[,\s]+(.+))?$/.exec(s)
  if (ymdDot) {
    const tp = ymdDot[4] ? parseTimePart(ymdDot[4]) : ([0, 0, 0, 0] as [number, number, number, number])
    if (!tp) return null
    return makeUtc(Number(ymdDot[1]), Number(ymdDot[2]), Number(ymdDot[3]), tp[0], tp[1], tp[2], tp[3])
  }

  // IBKR Flex YYYYMMDD;HHmmss or YYYYMMDD
  const compact = /^(\d{4})(\d{2})(\d{2})(?:[;T\s](\d{2})(\d{2})(\d{2}))?$/.exec(s)
  if (compact) {
    const y = Number(compact[1])
    const m = Number(compact[2])
    const d = Number(compact[3])
    const hh = compact[4] ? Number(compact[4]) : 0
    const mm = compact[5] ? Number(compact[5]) : 0
    const ss = compact[6] ? Number(compact[6]) : 0
    return makeUtc(y, m, d, hh, mm, ss)
  }

  // Unix timestamps (pure digits: 9-10 digits seconds, 12-13 digits ms)
  if (/^\d{9,13}$/.test(s)) {
    const n = Number(s)
    if (len <= 10 && n >= MIN_UNIX_SEC && n <= MAX_UNIX_SEC) return n * 1000
    if (len >= 12 && n >= MIN_UNIX_MS && n <= MAX_UNIX_MS) return n
    return null
  }

  // Slash, dot, or dash non-YMD: A/B/Y, A.B.Y, A-B-Y with optional time + AM/PM
  const dmyOrMdy = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2,4})(?:[,\s]+(.+))?$/.exec(s)
  if (dmyOrMdy) {
    const a = Number(dmyOrMdy[1])
    const b = Number(dmyOrMdy[3])
    const y = expandYear(Number(dmyOrMdy[4]))
    const tp = dmyOrMdy[5] ? parseTimePart(dmyOrMdy[5]) : ([0, 0, 0, 0] as [number, number, number, number])
    if (!tp) return null
    const month = order === 'dmy' ? b : a
    const day = order === 'dmy' ? a : b
    return makeUtc(y, month, day, tp[0], tp[1], tp[2], tp[3])
  }

  return null
}

export function detectDateOrder(values: readonly string[], forced?: DateOrder): DateDetection {
  let ymdCount = 0
  let slashOrDotCount = 0
  let aOver12 = 0
  let bOver12 = 0
  let aNotEqB = 0
  let nonEmpty = 0
  let validYmdOrIso = 0

  const limit = Math.min(values.length, 10000)
  for (let i = 0; i < limit; i++) {
    const raw = values[i]
    if (!raw) continue
    const s = raw.trim()
    if (!s) continue
    nonEmpty++

    // Check YMD / ISO / compact / unix first
    if (
      /^\d{4}[-./]\d{1,2}[-./]\d{1,2}/.test(s) ||
      /^\d{8}(?:[;T\s]\d{6})?$/.test(s) ||
      /^\d{9,13}$/.test(s)
    ) {
      if (parseDate(s, 'ymd') !== null) {
        ymdCount++
        validYmdOrIso++
      }
      continue
    }

    const m = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{2,4})/.exec(s)
    if (m) {
      const a = Number(m[1])
      const b = Number(m[3])
      slashOrDotCount++
      if (a > 12 && b <= 12) aOver12++
      else if (b > 12 && a <= 12) bOver12++
      if (a !== b && a <= 12 && b <= 12) aNotEqB++
    }
  }

  if (forced) {
    let valid = 0
    const checkLimit = Math.min(values.length, 500)
    let checked = 0
    for (let i = 0; i < checkLimit; i++) {
      const v = values[i]?.trim()
      if (!v) continue
      checked++
      if (parseDate(v, forced) !== null) valid++
    }
    return { order: forced, ambiguous: false, validRatio: checked > 0 ? valid / checked : 0 }
  }

  if (ymdCount > 0 && ymdCount >= slashOrDotCount) {
    return {
      order: 'ymd',
      ambiguous: false,
      validRatio: nonEmpty > 0 ? validYmdOrIso / nonEmpty : 0,
    }
  }

  if (slashOrDotCount > 0) {
    let order: DateOrder = 'mdy'
    let ambiguous = false
    if (aOver12 > 0 && bOver12 === 0) {
      order = 'dmy'
    } else if (bOver12 > 0 && aOver12 === 0) {
      order = 'mdy'
    } else if (aOver12 > 0 && bOver12 > 0) {
      order = aOver12 > bOver12 ? 'dmy' : 'mdy'
      ambiguous = true
    } else {
      // All values have a <= 12 and b <= 12
      order = 'mdy'
      ambiguous = aNotEqB > 0
    }

    // Verify valid ratio on a quick pass
    let valid = 0
    const checkLimit = Math.min(values.length, 500)
    let checked = 0
    for (let i = 0; i < checkLimit; i++) {
      const v = values[i]?.trim()
      if (!v) continue
      checked++
      if (parseDate(v, order) !== null) valid++
    }
    return { order, ambiguous, validRatio: checked > 0 ? valid / checked : 0 }
  }

  return { order: 'ymd', ambiguous: false, validRatio: 0 }
}
