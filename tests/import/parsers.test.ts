import { zipSync, strToU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { ImportError, parseFile, parseText } from '../../src/import'
import { detectDateOrder, parseDate } from '../../src/import/date'
import { detectNumberFormat, parseNumber } from '../../src/import/number'

const enc = (s: string) => new TextEncoder().encode(s)

describe('number parsing', () => {
  it('handles locale formats decided per column', () => {
    const euSpace = ['1 234,56', '-45,10', '0,50', '10\u00a0000,00']
    const f1 = detectNumberFormat(euSpace)
    expect(f1.decimal).toBe('comma')
    expect(parseNumber('1 234,56', f1.decimal)).toBeCloseTo(1234.56, 6)
    expect(parseNumber('10\u00a0000,00', f1.decimal)).toBeCloseTo(10000, 6)

    const euDot = ['1.234,56', '-2.345,00', '100,25']
    const f2 = detectNumberFormat(euDot)
    expect(f2.decimal).toBe('comma')
    expect(parseNumber('1.234,56', f2.decimal)).toBeCloseTo(1234.56, 6)

    const us = ['1,234.56', '(12.3)', '$-1,200', '$(2,130.00)', '\u2212191.50']
    const f3 = detectNumberFormat(us)
    expect(f3.decimal).toBe('dot')
    expect(parseNumber('1,234.56', f3.decimal)).toBeCloseTo(1234.56, 6)
    expect(parseNumber('(12.3)', f3.decimal)).toBeCloseTo(-12.3, 6)
    expect(parseNumber('$-1,200', f3.decimal)).toBeCloseTo(-1200, 6)
    expect(parseNumber('$(2,130.00)', f3.decimal)).toBeCloseTo(-2130, 6)
    expect(parseNumber('\u2212191.50', f3.decimal)).toBeCloseTo(-191.5, 6)
  })

  it('never treats blanks or garbage as zero', () => {
    expect(parseNumber('', 'dot')).toBeNull()
    expect(parseNumber('   ', 'dot')).toBeNull()
    expect(parseNumber('-', 'dot')).toBeNull()
    expect(parseNumber('N/A', 'dot')).toBeNull()
    expect(parseNumber('abc', 'dot')).toBeNull()
  })
})

describe('date parsing and ambiguity', () => {
  it('parses ISO, MT dots, YYYYMMDD, unix sec/ms, and compact ISO with zone', () => {
    expect(parseDate('2024-01-31')).toBe(Date.UTC(2024, 0, 31))
    expect(parseDate('2024.01.31 14:05')).toBe(Date.UTC(2024, 0, 31, 14, 5))
    expect(parseDate('20240131')).toBe(Date.UTC(2024, 0, 31))
    expect(parseDate('20240131;140509')).toBe(Date.UTC(2024, 0, 31, 14, 5, 9))
    expect(parseDate('1736780400')).toBe(1736780400 * 1000)
    expect(parseDate('1736780400000')).toBe(1736780400000)
    expect(parseDate('2025-01-06T15:00:00+02:00')).toBe(Date.UTC(2025, 0, 6, 13, 0))
    expect(parseDate('2024-02-30')).toBeNull()
  })

  it('resolves US vs EU order from the whole column and notes ambiguity', () => {
    const eu = detectDateOrder(['01/02/2025', '15/02/2025', '28/02/2025'])
    expect(eu.order).toBe('dmy')
    expect(eu.ambiguous).toBe(false)

    const us = detectDateOrder(['01/02/2025', '02/15/2025', '02/28/2025'])
    expect(us.order).toBe('mdy')
    expect(us.ambiguous).toBe(false)

    const amb = detectDateOrder(['01/02/2025', '01/03/2025', '01/04/2025'])
    expect(amb.order).toBe('mdy')
    expect(amb.ambiguous).toBe(true)
  })
})

describe('plain tables, variants, mapping, and paste', () => {
  it('auto-detects percent returns when median abs > 20% and adds a note', () => {
    const csv = 'Date,Return\n2025-01-01,1.5\n2025-01-02,-0.8\n2025-01-03,2.1\n2025-01-04,-1.2\n'
    const res = parseFile(enc(csv), 'ret.csv')
    expect(res.kind).toBe('returns')
    expect(res.mapping?.unit).toBe('percent')
    expect(res.points[0]!.v).toBeCloseTo(0.015, 6)
    expect(res.notes.some((n) => /100|percent/i.test(n))).toBe(true)
  })

  it('ignores index and benchmark columns, detects variants, and drops rows with missing cells', () => {
    const csv = [
      ',Date,Benchmark,ema_10_20,ema_20_50,rsi_14',
      '0,2025-01-02,0.005,0.010,0.012,-0.004',
      '1,2025-01-03,-0.002,-0.005,,0.008',
      '2,2025-01-06,0.003,0.007,0.009,0.002',
      '3,2025-01-07,0.001,0.004,-0.003,0.005',
    ].join('\n')
    const res = parseFile(enc(csv), 'sweep.csv')
    expect(res.kind).toBe('returns')
    expect(res.mapping?.variants).toBe(true)
    expect(res.variants).not.toBeNull()
    expect(res.variants!.names).toEqual(['ema_10_20', 'ema_20_50', 'rsi_14'])
    expect(res.variants!.times).toHaveLength(3)
    expect(res.variants!.columns[0]).toEqual([0.01, 0.007, 0.004])
    expect(res.notes.some((n) => /benchmark/i.test(n))).toBe(true)
    expect(res.notes.some((n) => /skipped 1 row/i.test(n))).toBe(true)
  })

  it('does not treat OHLCV columns as variants', () => {
    const csv = [
      'Date,Open,High,Low,Close,Volume',
      '2025-01-02,100,102,99,101,50000',
      '2025-01-03,101,103,100,102,52000',
      '2025-01-06,102,105,101,104,61000',
      '2025-01-07,104,106,103,105,58000',
    ].join('\n')
    const res = parseFile(enc(csv), 'ohlc.csv')
    expect(res.variants).toBeNull()
    expect(res.mapping?.variants).toBe(false)
  })

  it('honours an explicit mapping verbatim', () => {
    const csv = 'Date,A,B\n01/02/2025,10,200\n01/03/2025,-5,195\n01/04/2025,15,210\n'
    const res = parseFile(enc(csv), 'custom.csv', {
      kind: 'trades',
      date: 0,
      value: 1,
      unit: 'money',
      dateOrder: 'dmy',
      variants: false,
    })
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(3)
    expect(res.trades[0]!.exit).toBe(Date.UTC(2025, 1, 1))
    expect(res.trades[0]!.pnl).toBe(10)
    expect(res.mapping?.dateOrder).toBe('dmy')
    expect(res.mapping?.value).toBe(1)
  })

  it('skips missing or unreadable values without treating blank as zero', () => {
    const csv = 'Date,Return\n2025-01-02,0.01\n2025-01-03,\n2025-01-06,bad\n2025-01-07,-0.02\n'
    const res = parseFile(enc(csv), 'gaps.csv')
    expect(res.points).toHaveLength(2)
    expect(res.points.map((p) => p.v)).toEqual([0.01, -0.02])
    expect(res.notes.some((n) => /skipped 2 rows/i.test(n))).toBe(true)
  })

  it('parses pasted numbers in multiple layouts including percents', () => {
    const pct = parseText('1.2%, -0.5%, 2.1%, -0.3%')
    expect(pct.source).toBe('pasted')
    expect(pct.kind).toBe('returns')
    expect(pct.points.map((p) => p.v)).toEqual([0.012, -0.005, 0.021, -0.003])

    const lines = parseText('10000\n10120\n10080\n10250\n')
    expect(lines.kind).toBe('equity')
    expect(lines.points).toHaveLength(4)
    expect(lines.startingBalance).toBe(10000)

    const tsv = parseText('Date\tReturn\n2025-01-02\t0.01\n2025-01-03\t-0.005\n')
    expect(tsv.kind).toBe('returns')
    expect(tsv.points).toHaveLength(2)
  })

  it('allocates MT5 entry commission proportionally across partial closes', () => {
    const html = `<html><head><meta name="generator" content="client terminal"><title>Strategy Tester Report: Test</title></head><body><table>
      <tr><th colspan="13">Deals</th></tr>
      <tr><td>Time</td><td>Deal</td><td>Symbol</td><td>Type</td><td>Direction</td><td>Volume</td><td>Price</td><td>Order</td><td>Commission</td><td>Swap</td><td>Profit</td><td>Balance</td><td>Comment</td></tr>
      <tr><td>2025.02.01 00:00:00</td><td>1</td><td></td><td>balance</td><td></td><td></td><td></td><td></td><td>0.00</td><td>0.00</td><td>10 000.00</td><td>10 000.00</td><td></td></tr>
      <tr><td>2025.02.03 08:00:00</td><td>2</td><td>EURUSD</td><td>buy</td><td>in</td><td>1.00</td><td>1.1000</td><td>2</td><td>-4.00</td><td>0.00</td><td>0.00</td><td>9 996.00</td><td></td></tr>
      <tr><td>2025.02.03 10:00:00</td><td>3</td><td>EURUSD</td><td>sell</td><td>out</td><td>0.40</td><td>1.1020</td><td>3</td><td>-1.60</td><td>0.00</td><td>80.00</td><td>10 074.40</td><td>partial 1</td></tr>
      <tr><td>2025.02.03 12:00:00</td><td>4</td><td>EURUSD</td><td>sell</td><td>out</td><td>0.60</td><td>1.1030</td><td>4</td><td>-2.40</td><td>-0.50</td><td>180.00</td><td>10 251.50</td><td>partial 2</td></tr>
    </table></body></html>`
    const res = parseFile(enc(html), 'mt5_partial.html')
    expect(res.trades).toHaveLength(2)
    // Entry comm -4.00 splits 40% (-1.60) and 60% (-2.40)
    expect(res.trades[0]!.pnl).toBeCloseTo(80 - 1.6 - 1.6, 4)
    expect(res.trades[0]!.fees).toBeCloseTo(3.2, 4)
    expect(res.trades[1]!.pnl).toBeCloseTo(180 - 0.5 - 2.4 - 2.4, 4)
    expect(res.trades[1]!.fees).toBeCloseTo(4.8, 4)
    expect(res.trades[0]!.pnl! + res.trades[1]!.pnl!).toBeCloseTo(251.5, 4)
  })

  it('parses a plain XLSX with Excel serial dates and shared strings', () => {
    const workbook = `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheets><sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`
    const rels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
    const ss = `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Date</t></si><si><t>Return</t></si></sst>`
    const styles = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>`
    // Excel serial 45659 = 2025-01-02, 45660 = 2025-01-03
    const sheet1 = `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
      <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
      <row r="2"><c r="A2" s="1"><v>45659</v></c><c r="B2"><v>0.015</v></c></row>
      <row r="3"><c r="A3" s="1"><v>45660</v></c><c r="B3"><v>-0.008</v></c></row>
    </sheetData></worksheet>`
    const xlsx = zipSync({
      'xl/workbook.xml': strToU8(workbook),
      'xl/_rels/workbook.xml.rels': strToU8(rels),
      'xl/sharedStrings.xml': strToU8(ss),
      'xl/styles.xml': strToU8(styles),
      'xl/worksheets/sheet1.xml': strToU8(sheet1),
    })
    const res = parseFile(xlsx, 'plain.xlsx')
    expect(res.kind).toBe('returns')
    expect(res.points).toHaveLength(2)
    expect(res.points[0]!.t).toBe(Date.UTC(2025, 0, 2))
    expect(res.points[0]!.v).toBeCloseTo(0.015, 6)
    expect(res.points[1]!.t).toBe(Date.UTC(2025, 0, 3))
    expect(res.points[1]!.v).toBeCloseTo(-0.008, 6)
  })

  it('rejects empty text with ImportError', () => {
    expect(() => parseText('')).toThrow(ImportError)
    expect(() => parseText('   \n\t  ')).toThrow(ImportError)
  })

  it('decides decimal separator per column rather than per cell', () => {
    const csv = 'Date;Return\n2025-01-02;0,500\n2025-01-03;-0,125\n2025-01-06;1,250\n'
    const res = parseFile(enc(csv), 'eu_col.csv')
    expect(res.kind).toBe('returns')
    // 1,250 must be parsed as 1.25 (comma decimal from whole column), then auto-percent / 100
    expect(res.points[2]!.v).toBeCloseTo(0.0125, 6)
  })

  it('adds a note for ambiguous dates and reverses newest-first plain tables', () => {
    const csv = 'Date,Return\n01/04/2025,0.02\n01/03/2025,-0.01\n01/02/2025,0.015\n'
    const res = parseFile(enc(csv), 'amb_desc.csv')
    expect(res.mapping?.dateOrder).toBe('mdy')
    expect(res.notes.some((n) => /ambiguous/i.test(n))).toBe(true)
    expect(res.points[0]!.t).toBe(Date.UTC(2025, 0, 2))
    expect(res.points[2]!.t).toBe(Date.UTC(2025, 0, 4))
  })

  it('converts equity variants to fraction returns and supports repeated-date trades', () => {
    const eqCsv = [
      'Date,strat_a,strat_b',
      '2025-01-02,10000,10000',
      '2025-01-03,10100,9900',
      '2025-01-06,10302,10098',
    ].join('\n')
    const eqRes = parseFile(enc(eqCsv), 'eq_vars.csv')
    expect(eqRes.kind).toBe('equity')
    expect(eqRes.variants).not.toBeNull()
    expect(eqRes.variants!.columns[0]![0]).toBeCloseTo(0.01, 6)
    expect(eqRes.variants!.columns[0]![1]).toBeCloseTo(0.02, 6)
    expect(eqRes.variants!.columns[1]![0]).toBeCloseTo(-0.01, 6)
    expect(eqRes.variants!.columns[1]![1]).toBeCloseTo(0.02, 6)

    const repCsv = [
      'Date,Amount',
      '2025-01-02,120',
      '2025-01-02,-45',
      '2025-01-02,80',
      '2025-01-05,-30',
      '2025-01-05,95',
    ].join('\n')
    const repRes = parseFile(enc(repCsv), 'repeated.csv')
    expect(repRes.kind).toBe('trades')
    expect(repRes.trades).toHaveLength(5)
  })

  it('handles pasted EU locale numbers one per line', () => {
    const res = parseText('1 234,56\n-500,25\n2 100,00\n')
    expect(res.source).toBe('pasted')
    expect(res.kind).toBe('trades')
    expect(res.trades.map((t) => t.pnl)).toEqual([1234.56, -500.25, 2100])
  })

  it('skips hidden MT5 spacer and Costs cells and handles MT4 partial closes', () => {
    const mt5Html = `<html><head><meta name="generator" content="client terminal"><title>Trade History Report</title></head><body><table>
      <tr><th colspan="13">Positions</th></tr>
      <tr><td>Time</td><td>Position</td><td>Symbol</td><td>Type</td><td class="hidden" colspan="8"></td><td>Volume</td><td>Price</td><td>S / L</td><td>T / P</td><td>Time</td><td>Price</td><td>Commission</td><td>Swap</td><td>Profit</td></tr>
      <tr><td>2025.02.03 08:15:00</td><td>1</td><td>EURUSD</td><td>buy</td><td class="hidden" colspan="8"></td><td>0.20</td><td>1.084</td><td>0</td><td>0</td><td>2025.02.03 14:15:00</td><td>1.086</td><td>-1.40</td><td>-0.20</td><td>40.00</td></tr>
      <tr><th colspan="14">Deals</th></tr>
      <tr><td>Time</td><td>Deal</td><td>Symbol</td><td>Type</td><td>Direction</td><td>Volume</td><td>Price</td><td>Order</td><td class="hidden"><b>Costs</b></td><td>Commission</td><td>Fee</td><td>Swap</td><td>Profit</td><td>Balance</td><td>Comment</td></tr>
      <tr><td>2025.02.01 00:00:00</td><td>1</td><td></td><td>balance</td><td></td><td></td><td></td><td></td><td class="hidden">0</td><td>0</td><td>0</td><td>0</td><td>5 000.00</td><td>5 000.00</td><td></td></tr>
    </table></body></html>`
    const mt5Res = parseFile(enc(mt5Html), 'ReportHistory.html')
    expect(mt5Res.trades).toHaveLength(1)
    expect(mt5Res.trades[0]!.pnl).toBeCloseTo(38.4, 2)
    expect(mt5Res.startingBalance).toBe(5000)

    const mt4Partial = `<html><head><title>Strategy Tester: PartialEA</title></head><body>
      <table><tr><td>Initial deposit</td><td>10000.00</td></tr><tr><td>Symbol</td><td>EURUSD</td></tr></table>
      <table>
        <tr><td>#</td><td>Time</td><td>Type</td><td>Order</td><td>Size</td><td>Price</td><td>S/L</td><td>T/P</td><td>Profit</td><td>Balance</td></tr>
        <tr><td>1</td><td>2025.02.03 08:00</td><td>buy</td><td>1</td><td>1.00</td><td>1.1000</td><td>0</td><td>0</td><td colspan="2"></td></tr>
        <tr><td>2</td><td>2025.02.03 10:00</td><td>close</td><td>1</td><td>0.40</td><td>1.1020</td><td>0</td><td>0</td><td>80.00</td><td>10080.00</td></tr>
        <tr><td>3</td><td>2025.02.03 12:00</td><td>close</td><td>1</td><td>0.60</td><td>1.1030</td><td>0</td><td>0</td><td>180.00</td><td>10260.00</td></tr>
      </table></body></html>`
    const mt4Res = parseFile(enc(mt4Partial), 'mt4_partial.html')
    expect(mt4Res.trades).toHaveLength(2)
    expect(mt4Res.trades[0]!.entry).toBe(Date.UTC(2025, 1, 3, 8, 0))
    expect(mt4Res.trades[1]!.entry).toBe(Date.UTC(2025, 1, 3, 8, 0))
    expect(mt4Res.trades[0]!.pnl).toBe(80)
    expect(mt4Res.trades[1]!.pnl).toBe(180)
  })

  it('handles QuantConnect JSON without closedTrades (equity & returns fallback)', () => {
    const eqOnly = JSON.stringify({
      charts: {
        'Strategy Equity': {
          series: {
            Equity: { unit: '$', values: [[1736780400, 10000, 10200, 9900, 10150], [1736866800, 10150, 10300, 10100, 10280]] },
          },
        },
      },
    })
    const res = parseFile(enc(eqOnly), 'qc_eq.json')
    expect(res.kind).toBe('equity')
    expect(res.points).toHaveLength(2)
    expect(res.points[0]!.v).toBe(10150)
    expect(res.startingBalance).toBe(10000)
  })

  it('worker.ts responds with {id, ok:true, parsed} and {id, ok:false, message}', async () => {
    const posted: unknown[] = []
    const origPost = globalThis.postMessage
    ;(globalThis as unknown as { postMessage: (m: unknown) => void }).postMessage = (m: unknown) => posted.push(m)
    try {
      await import('../../src/import/worker')
      const handler = (globalThis as unknown as { onmessage: ((ev: { data: unknown }) => void) | null }).onmessage
      expect(typeof handler).toBe('function')
      handler!({ data: { id: 1, text: '1%, -0.5%, 2%' } })
      handler!({ data: { id: 2, bytes: new Uint8Array(0), name: 'empty.csv' } })
      expect(posted).toHaveLength(2)
      expect((posted[0] as { id: number; ok: boolean; parsed: { kind: string } }).id).toBe(1)
      expect((posted[0] as { ok: boolean }).ok).toBe(true)
      expect((posted[1] as { id: number; ok: boolean; message: string }).id).toBe(2)
      expect((posted[1] as { ok: boolean }).ok).toBe(false)
      expect((posted[1] as { message: string }).message).toMatch(/empty/i)
    } finally {
      ;(globalThis as unknown as { postMessage: unknown }).postMessage = origPost
    }
  })
})
