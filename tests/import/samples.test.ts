import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { ImportError, parseFile, type Parsed } from '../../src/import'

const SAMPLES_DIR = path.resolve(process.cwd(), 'research/samples')

function loadSample(filename: string): Uint8Array {
  return new Uint8Array(fs.readFileSync(path.join(SAMPLES_DIR, filename)))
}

function sumPnl(parsed: Parsed): number {
  return parsed.trades.reduce((acc, t) => acc + (t.pnl ?? 0), 0)
}

function utc(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0): number {
  return Date.UTC(y, m - 1, d, hh, mm, ss)
}

function expectChronologicalExits(parsed: Parsed): void {
  for (let i = 1; i < parsed.trades.length; i++) {
    const prev = parsed.trades[i - 1]!.exit
    const cur = parsed.trades[i]!.exit
    if (prev !== null && cur !== null) {
      expect(cur).toBeGreaterThanOrEqual(prev)
    }
  }
}

describe('research/samples golden tests', () => {
  it('tradingview_list_of_trades_new.csv (UTF-8 BOM, Unicode minus, newest-first, 1 open skipped)', () => {
    const res = parseFile(loadSample('tradingview_list_of_trades_new.csv'), 'tradingview_list_of_trades_new.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-320.5, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 9, 30))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 9, 30))
    expect(res.trades[0]!.ret).toBeCloseTo(-0.0121, 6)
    expect(res.trades[0]!.pnl).toBeCloseTo(-112, 2)
    expect(res.trades[0]!.notional).toBeCloseTo(9250, 2)
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 10, 17, 30))
    expect(res.trades[14]!.pnl).toBeCloseTo(-191.5, 2)
    expect(res.startingBalance).toBeNull()
    expect(res.currency).toBe('USD')
    expect(res.notes.some((n) => /skipped 1 open trade/i.test(n))).toBe(true)
    expectChronologicalExits(res)
  })

  it('tradingview_list_of_trades_legacy.csv', () => {
    const res = parseFile(loadSample('tradingview_list_of_trades_legacy.csv'), 'tradingview_list_of_trades_legacy.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(12)
    expect(sumPnl(res)).toBeCloseTo(190.5, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 9, 30))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 9, 30))
    expect(res.trades[11]!.exit).toBe(utc(2025, 2, 19, 21, 30))
    expect(res.trades[11]!.ret).toBeCloseTo(0.0219, 6)
    expect(res.startingBalance).toBeNull()
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('tradingview_strategy_report.xlsx', () => {
    const res = parseFile(loadSample('tradingview_strategy_report.xlsx'), 'tradingview_strategy_report.xlsx')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-320.5, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 9, 30))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 9, 30))
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 10, 17, 30))
    expect(res.startingBalance).toBe(10000)
    expect(res.currency).toBe('USD')
    expect(res.trades[0]!.symbol).toBe('NASDAQ:SYNTH')
    expectChronologicalExits(res)
  })

  it('mt4_strategy_tester.html', () => {
    const res = parseFile(loadSample('mt4_strategy_tester.html'), 'mt4_strategy_tester.html')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-425.36, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 2, 3, 8, 15))
    expect(res.trades[0]!.exit).toBe(utc(2025, 2, 3, 14, 15))
    expect(res.trades[0]!.symbol).toBe('EURUSD')
    expect(res.trades[14]!.exit).toBe(utc(2025, 2, 21, 19, 15))
    expect(res.startingBalance).toBe(10000)
    expectChronologicalExits(res)
  })

  it('mt4_account_statement.html (includes commission + swap, excludes balance row)', () => {
    const res = parseFile(loadSample('mt4_account_statement.html'), 'mt4_account_statement.html')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-456.86, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 2, 3, 8, 15))
    expect(res.trades[0]!.exit).toBe(utc(2025, 2, 3, 14, 15))
    expect(res.trades[0]!.pnl).toBeCloseTo(-37.4, 2)
    expect(res.trades[0]!.fees).toBeCloseTo(1.4, 2)
    expect(res.trades[14]!.exit).toBe(utc(2025, 2, 21, 19, 15))
    expect(res.startingBalance).toBe(10000)
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('mt5_tester_report.html (UTF-16LE, entry commission allocation + in/out reversal)', () => {
    const res = parseFile(loadSample('mt5_tester_report.html'), 'mt5_tester_report.html')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(17)
    expect(sumPnl(res)).toBeCloseTo(-389.66, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 2, 3, 8, 15))
    expect(res.trades[0]!.exit).toBe(utc(2025, 2, 3, 14, 15))
    expect(res.trades[0]!.pnl).toBeCloseTo(-37.4, 2)
    expect(res.trades[0]!.fees).toBeCloseTo(1.4, 2)
    // Verify the in/out reversal trades #16 and #17
    expect(res.trades[15]!.side).toBe('long')
    expect(res.trades[15]!.pnl).toBeCloseTo(38.6, 2)
    expect(res.trades[15]!.fees).toBeCloseTo(1.4, 2)
    expect(res.trades[16]!.side).toBe('short')
    expect(res.trades[16]!.pnl).toBeCloseTo(28.6, 2)
    expect(res.trades[16]!.fees).toBeCloseTo(1.4, 2)
    expect(res.trades[16]!.exit).toBe(utc(2025, 2, 23, 6, 15))
    expect(res.startingBalance).toBe(10000)
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('mt5_history_report.xlsx', () => {
    const res = parseFile(loadSample('mt5_history_report.xlsx'), 'mt5_history_report.xlsx')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-456.86, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 2, 3, 8, 15))
    expect(res.trades[0]!.exit).toBe(utc(2025, 2, 3, 14, 15))
    expect(res.trades[14]!.exit).toBe(utc(2025, 2, 21, 19, 15))
    expect(res.startingBalance).toBe(10000)
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('mt5_broker_history_semicolon.csv (semicolon + EU decimals + EU DD.MM.YYYY dates)', () => {
    const res = parseFile(loadSample('mt5_broker_history_semicolon.csv'), 'mt5_broker_history_semicolon.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-456.86, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 2, 3, 8, 15))
    expect(res.trades[0]!.exit).toBe(utc(2025, 2, 3, 14, 15))
    expect(res.trades[14]!.exit).toBe(utc(2025, 2, 21, 19, 15))
    expect(res.startingBalance).toBeNull()
    expectChronologicalExits(res)
  })

  it('quantconnect_backtest_result.json (modern camelCase)', () => {
    const res = parseFile(loadSample('quantconnect_backtest_result.json'), 'quantconnect_backtest_result.json')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-2161, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 15, 0))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 15, 0))
    expect(res.trades[0]!.pnl).toBeCloseTo(-578, 2)
    expect(res.trades[0]!.fees).toBe(2)
    expect(res.trades[0]!.symbol).toBe('SPY')
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 12, 9, 0))
    expect(res.startingBalance).toBe(100000)
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('quantconnect_backtest_result_legacy.json (legacy PascalCase)', () => {
    const res = parseFile(loadSample('quantconnect_backtest_result_legacy.json'), 'quantconnect_backtest_result_legacy.json')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-2161, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 15, 0))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 15, 0))
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 12, 9, 0))
    expect(res.startingBalance).toBeCloseTo(100000, 2)
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('quantconnect_trades.csv', () => {
    const res = parseFile(loadSample('quantconnect_trades.csv'), 'quantconnect_trades.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-2161, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 15, 0))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 15, 0))
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 12, 9, 0))
    expect(res.startingBalance).toBeNull()
    expectChronologicalExits(res)
  })

  it('quantconnect_orders.csv throws ImportError naming Trades export', () => {
    expect(() => parseFile(loadSample('quantconnect_orders.csv'), 'quantconnect_orders.csv')).toThrow(ImportError)
    try {
      parseFile(loadSample('quantconnect_orders.csv'), 'quantconnect_orders.csv')
    } catch (e) {
      expect((e as Error).message).toMatch(/trades\.csv|backtest json/i)
    }
  })

  it('backtrader_writer.csv', () => {
    const res = parseFile(loadSample('backtrader_writer.csv'), 'backtrader_writer.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(12)
    expect(sumPnl(res)).toBeCloseTo(82, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 2))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 6))
    expect(res.trades[11]!.exit).toBe(utc(2025, 2, 20))
    expect(res.startingBalance).toBe(10000)
    expectChronologicalExits(res)
  })

  it('backtesting_py_trades.csv', () => {
    const res = parseFile(loadSample('backtesting_py_trades.csv'), 'backtesting_py_trades.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-320.5, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13))
    expect(res.trades[0]!.ret).toBeCloseTo(-0.0121, 6)
    expect(res.trades[0]!.fees).toBe(1)
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 10))
    expect(res.startingBalance).toBeNull()
    expectChronologicalExits(res)
  })

  it('backtesting_py_equity_curve.csv', () => {
    const res = parseFile(loadSample('backtesting_py_equity_curve.csv'), 'backtesting_py_equity_curve.csv')
    expect(res.kind).toBe('equity')
    expect(res.points).toHaveLength(40)
    expect(res.points[0]!.t).toBe(utc(2025, 1, 2))
    expect(res.points[0]!.v).toBeCloseTo(10062.56, 2)
    expect(res.points[39]!.t).toBe(utc(2025, 2, 26))
    expect(res.points[39]!.v).toBeCloseTo(10807.99, 2)
    expect(res.startingBalance).toBeCloseTo(10062.56, 2)
  })

  it('vectorbt_trades_readable.csv (skips 1 open trade)', () => {
    const res = parseFile(loadSample('vectorbt_trades_readable.csv'), 'vectorbt_trades_readable.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-320.5, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 9, 30))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 9, 30))
    expect(res.trades[0]!.ret).toBeCloseTo(-0.0121, 6)
    expect(res.trades[0]!.fees).toBeCloseTo(1, 2)
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 10, 17, 30))
    expect(res.startingBalance).toBeNull()
    expect(res.notes.some((n) => /skipped 1 open trade/i.test(n))).toBe(true)
    expectChronologicalExits(res)
  })

  it('quantstats_returns.csv', () => {
    const res = parseFile(loadSample('quantstats_returns.csv'), 'quantstats_returns.csv')
    expect(res.kind).toBe('returns')
    expect(res.points).toHaveLength(40)
    expect(res.points[0]!.t).toBe(utc(2025, 1, 2))
    expect(res.points[0]!.v).toBeCloseTo(0.006278, 6)
    expect(res.points[39]!.t).toBe(utc(2025, 2, 26))
    expect(res.points[39]!.v).toBeCloseTo(0.008874, 6)
    const totalRet = res.points.reduce((a, p) => a + p.v, 0)
    expect(totalRet).toBeCloseTo(0.045485, 6)
    expect(res.startingBalance).toBeNull()
    expect(res.table).not.toBeNull()
    expect(res.mapping?.unit).toBe('fraction')
  })

  it('ibkr_activity_statement.csv', () => {
    const res = parseFile(loadSample('ibkr_activity_statement.csv'), 'ibkr_activity_statement.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-320.5, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 9, 30))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 9, 30))
    expect(res.trades[0]!.fees).toBeCloseTo(1, 2)
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 10, 17, 30))
    expect(res.startingBalance).toBeNull()
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('ibkr_flex_trades.csv', () => {
    const res = parseFile(loadSample('ibkr_flex_trades.csv'), 'ibkr_flex_trades.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-320.5, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 1, 6, 9, 30))
    expect(res.trades[0]!.exit).toBe(utc(2025, 1, 13, 9, 30))
    expect(res.trades[0]!.fees).toBeCloseTo(1, 2)
    expect(res.trades[14]!.exit).toBe(utc(2025, 3, 10, 17, 30))
    expect(res.startingBalance).toBeNull()
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('tradovate_performance.csv (gross P&L, accounting parens, inferred sides)', () => {
    const res = parseFile(loadSample('tradovate_performance.csv'), 'tradovate_performance.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-1928, 2)
    expect(res.trades[0]!.side).toBe('long')
    expect(res.trades[0]!.entry).toBe(utc(2025, 3, 3, 9, 35))
    expect(res.trades[0]!.exit).toBe(utc(2025, 3, 3, 13, 35))
    // Trade #3 sold at 09:35, bought at 17:35 -> short
    expect(res.trades[2]!.side).toBe('short')
    expect(res.trades[2]!.entry).toBe(utc(2025, 3, 10, 9, 35))
    expect(res.trades[2]!.exit).toBe(utc(2025, 3, 10, 17, 35))
    expect(res.trades[14]!.exit).toBe(utc(2025, 4, 15, 5, 35))
    expect(res.startingBalance).toBeNull()
    expect(res.currency).toBe('USD')
    expect(res.notes.some((n) => /gross|commission/i.test(n))).toBe(true)
    expectChronologicalExits(res)
  })

  it('tradovate_orders.csv throws ImportError naming Performance export', () => {
    expect(() => parseFile(loadSample('tradovate_orders.csv'), 'tradovate_orders.csv')).toThrow(ImportError)
    try {
      parseFile(loadSample('tradovate_orders.csv'), 'tradovate_orders.csv')
    } catch (e) {
      expect((e as Error).message).toMatch(/Performance/i)
    }
  })

  it('ninjatrader_trades.csv (12h AM/PM, net Profit, all 5 fee columns summed)', () => {
    const res = parseFile(loadSample('ninjatrader_trades.csv'), 'ninjatrader_trades.csv')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(15)
    expect(sumPnl(res)).toBeCloseTo(-1957.7, 2)
    expect(res.trades[0]!.entry).toBe(utc(2025, 3, 3, 9, 35))
    expect(res.trades[0]!.exit).toBe(utc(2025, 3, 3, 13, 35))
    expect(res.trades[0]!.fees).toBeCloseTo(1.98, 2)
    expect(res.trades[0]!.symbol).toBe('MNQ 03-25')
    expect(res.trades[14]!.exit).toBe(utc(2025, 4, 15, 5, 35))
    expect(res.startingBalance).toBeNull()
    expect(res.currency).toBe('USD')
    expectChronologicalExits(res)
  })

  it('thinkorswim_account_statement.csv throws ImportError explaining fills-only', () => {
    expect(() =>
      parseFile(loadSample('thinkorswim_account_statement.csv'), 'thinkorswim_account_statement.csv'),
    ).toThrow(ImportError)
    try {
      parseFile(loadSample('thinkorswim_account_statement.csv'), 'thinkorswim_account_statement.csv')
    } catch (e) {
      expect((e as Error).message).toMatch(/thinkorswim|fills/i)
    }
  })
})
