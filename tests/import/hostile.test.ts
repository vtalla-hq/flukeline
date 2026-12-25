import fs from 'node:fs'
import path from 'node:path'
import { zipSync, strToU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { ImportError, parseFile, parseText } from '../../src/import'

const SAMPLES_DIR = path.resolve(process.cwd(), 'research/samples')
const enc = (s: string) => new TextEncoder().encode(s)

describe('hostile, empty, performance, and fuzz tests', () => {
  it('throws ImportError on empty, whitespace, header-only, and binary files', () => {
    expect(() => parseFile(new Uint8Array(0), 'empty.csv')).toThrow(ImportError)
    expect(() => parseFile(enc('   \n\r\n '), 'blank.csv')).toThrow(ImportError)
    expect(() => parseFile(enc('Date,Return\n'), 'header-only.csv')).toThrow(ImportError)
    expect(() => parseFile(enc('%PDF-1.7\n%binary'), 'report.pdf')).toThrow(ImportError)
    expect(() => parseFile(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]), 'old.xls')).toThrow(ImportError)
    expect(() => parseFile(enc('not a zip'), 'fake.xlsx')).toThrow(ImportError)
    expect(() => parseFile(enc('{bad json'), 'bad.json')).toThrow(ImportError)
  })

  it('blocks zip bombs exceeding 200 MB uncompressed', () => {
    // Build a valid tiny zip and patch its central directory uncompressed size to 250 MB
    const tiny = zipSync({ 'xl/workbook.xml': strToU8('<workbook/>') })
    const patched = new Uint8Array(tiny)
    // Locate central directory header signature PK\x01\x02 (0x50 0x4b 0x01 0x02)
    let cdIdx = -1
    for (let i = 0; i < patched.length - 4; i++) {
      if (patched[i] === 0x50 && patched[i + 1] === 0x4b && patched[i + 2] === 0x01 && patched[i + 3] === 0x02) {
        cdIdx = i
        break
      }
    }
    expect(cdIdx).toBeGreaterThan(-1)
    // Uncompressed size is at offset +24 in central directory file header (uint32 LE)
    const view = new DataView(patched.buffer)
    view.setUint32(cdIdx + 24, 250 * 1024 * 1024, true)

    expect(() => parseFile(patched, 'bomb.xlsx')).toThrow(ImportError)
  })

  it('handles deeply nested HTML (10,000 levels) and entities without stack overflow', () => {
    const open = '<div>'.repeat(10000)
    const close = '</div>'.repeat(10000)
    const html = `<html><body>${open}<table>
      <tr><th>Date</th><th>Net P&amp;L</th></tr>
      <tr><td>2025-01-02</td><td>&minus;120.50</td></tr>
      <tr><td>2025-01-03</td><td>&#x2212;40.00</td></tr>
      <tr><td>2025-01-06</td><td>250.00</td></tr>
    </table>${close}</body></html>`
    const res = parseFile(enc(html), 'nested.html')
    expect(res.kind).toBe('trades')
    expect(res.trades).toHaveLength(3)
    expect(res.trades[0]!.pnl).toBeCloseTo(-120.5, 2)
    expect(res.trades[1]!.pnl).toBeCloseTo(-40, 2)
    expect(res.trades[2]!.pnl).toBeCloseTo(250, 2)
  })

  it('handles prototype-named headers safely without prototype pollution', () => {
    const csv = [
      'Date,__proto__,constructor,toString,hasOwnProperty',
      '2025-01-02,0.01,0.02,-0.01,0.005',
      '2025-01-03,-0.005,0.01,0.015,-0.002',
      '2025-01-06,0.02,-0.01,0.005,0.01',
    ].join('\n')
    const res = parseFile(enc(csv), 'proto.csv')
    expect(res.kind).toBe('returns')
    expect(res.variants?.names).toEqual(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('parses 200,000 rows in under 3 seconds and caps table preview at 50 rows', () => {
    const lines: string[] = ['Date,Return']
    let day = Date.UTC(2020, 0, 1)
    for (let i = 0; i < 200_000; i++) {
      const d = new Date(day + (i % 1500) * 86400000)
      const ds = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`
      const v = (((i * 37) % 200) - 100) / 10000
      lines.push(`${ds},${v.toFixed(4)}`)
    }
    const bytes = enc(lines.join('\n'))
    const t0 = performance.now()
    const res = parseFile(bytes, 'large.csv')
    const elapsed = performance.now() - t0
    expect(res.points).toHaveLength(200_000)
    expect(res.table?.rows).toHaveLength(50)
    expect(elapsed).toBeLessThan(3000)
  })

  it('fuzz: random bytes only ever succeed cleanly or throw ImportError', () => {
    let seed = 0x12345678
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed
    }

    const prefixes: Uint8Array[] = [
      new Uint8Array([]),
      new Uint8Array([0x50, 0x4b, 0x03, 0x04]), // ZIP magic
      new Uint8Array([0xff, 0xfe]), // UTF-16LE BOM
      enc('{'),
      enc('<html><table><tr><td>'),
      enc('Trade #,Type,Date and time,Signal,Net P&L USD\n'),
    ]

    for (let i = 0; i < 120; i++) {
      const prefix = prefixes[i % prefixes.length]!
      const bodyLen = rand() % 1024
      const buf = new Uint8Array(prefix.length + bodyLen)
      buf.set(prefix, 0)
      for (let j = 0; j < bodyLen; j++) buf[prefix.length + j] = rand() & 0xff

      try {
        const res = parseFile(buf, `fuzz_${i}.dat`)
        expect(res).toBeDefined()
      } catch (err) {
        expect(err).toBeInstanceOf(ImportError)
      }
    }

    // Random text paste fuzz
    for (let i = 0; i < 40; i++) {
      let s = ''
      const len = rand() % 300
      for (let j = 0; j < len; j++) s += String.fromCharCode(32 + (rand() % 95))
      try {
        parseText(s)
      } catch (err) {
        expect(err).toBeInstanceOf(ImportError)
      }
    }
  })

  it('fuzz: truncated prefixes of every sample file only succeed cleanly or throw ImportError', () => {
    const files = fs.readdirSync(SAMPLES_DIR)
    const fracs = [0, 0.02, 0.1, 0.25, 0.5, 0.75, 0.92]

    for (const file of files) {
      const full = new Uint8Array(fs.readFileSync(path.join(SAMPLES_DIR, file)))
      for (const f of fracs) {
        const cut = Math.floor(full.length * f)
        const slice = full.subarray(0, cut)
        try {
          const res = parseFile(slice, file)
          expect(res.kind === 'trades' || res.kind === 'equity' || res.kind === 'returns').toBe(true)
        } catch (err) {
          expect(err).toBeInstanceOf(ImportError)
        }
      }
    }
  })
})
