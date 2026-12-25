/** What a file can hold. */
export type Kind = 'returns' | 'equity' | 'trades'

/** One closed trade. Times are UTC milliseconds of the wall-clock time written in the file (no timezone maths). */
export interface Trade {
  entry: number | null
  exit: number | null
  /** Net profit in account money, after any fees the file lists. Null when the file only gives a percentage. */
  pnl: number | null
  /** Return on the position, as a fraction (0.01 = 1%). Null when the file doesn't say. */
  ret: number | null
  /** Fees already taken off `pnl`, as a positive number. Null when the file doesn't list them. */
  fees: number | null
  /** Position size in account money at entry (price x quantity x point value), when it can be worked out. */
  notional: number | null
  side: 'long' | 'short' | null
  symbol: string | null
}

export interface Point { t: number | null; v: number }

/** Several versions of one strategy, side by side: one column per version. Values are fractions per period. */
export interface Variants { names: string[]; times: (number | null)[]; columns: number[][] }

export type DateOrder = 'ymd' | 'mdy' | 'dmy'

/** How a plain table was read. The visitor can change any of it and parse again. */
export interface Mapping {
  kind: Kind
  /** Column holding the date (exit date for trades), or null. */
  date: number | null
  /** Column holding the value. */
  value: number
  /** What the value column is. For equity, `money` is account value; a fraction or percent is a running total return. */
  unit: 'fraction' | 'percent' | 'money'
  dateOrder: DateOrder
  /** True when every numeric column is a separate version of the strategy. Only for returns and equity. */
  variants: boolean
}

export interface Table { headers: string[]; rows: string[][] }

export interface Parsed {
  /** Machine name, such as `tradingview-trades`, `mt5-report`, `plain-table`, `pasted`. */
  source: string
  /** Shown to people, such as "TradingView list of trades". */
  label: string
  kind: Kind
  /** For kind `trades`, oldest exit first. */
  trades: Trade[]
  /** For `returns` (fractions per period) and `equity` (account value), oldest first. */
  points: Point[]
  variants: Variants | null
  startingBalance: number | null
  currency: string | null
  /** Short plain-English notes: what was skipped or assumed. "Skipped 1 open trade." */
  notes: string[]
  /** Present for plain tables, so the visitor can correct the reading. */
  table: Table | null
  mapping: Mapping | null
}

/** A failure the visitor can act on. `message` is shown as is: say what's wrong and what to do. */
export class ImportError extends Error {}
