import { unzipSync, strFromU8 } from 'fflate'
import { decodeHtmlEntities } from './html'
import { ImportError } from './types'

const MAX_UNZIPPED_BYTES = 200 * 1024 * 1024 // 200 MB
const MAX_ZIP_ENTRIES = 2000
const MAX_COL_INDEX = 1024

export interface XlsxSheet {
  name: string
  rows: string[][]
}

export interface XlsxWorkbook {
  sheets: XlsxSheet[]
}

function getXmlAttr(tag: string, name: string): string | null {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
  const m = re.exec(tag)
  if (!m) return null
  return decodeHtmlEntities(m[1] ?? m[2] ?? '')
}

function colRefToIndex(ref: string): number {
  let col = 0
  for (let i = 0; i < ref.length; i++) {
    const c = ref.charCodeAt(i)
    if (c >= 65 && c <= 90) {
      col = col * 26 + (c - 64)
    } else if (c >= 97 && c <= 122) {
      col = col * 26 + (c - 96)
    } else {
      break
    }
  }
  return col - 1
}

function formatExcelDate(serial: number, date1904: boolean): string {
  const baseMs = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)
  const ms = Math.round(baseMs + serial * 86400000)
  const d = new Date(ms)
  const yyyy = String(d.getUTCFullYear()).padStart(4, '0')
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  const hh = d.getUTCHours()
  const mi = d.getUTCMinutes()
  const ss = d.getUTCSeconds()
  if (hh === 0 && mi === 0 && ss === 0) return `${yyyy}-${mm}-${dd}`
  return `${yyyy}-${mm}-${dd} ${String(hh).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = []
  let pos = 0
  while (pos < xml.length) {
    const siStart = xml.indexOf('<si', pos)
    if (siStart === -1) break
    const siEnd = xml.indexOf('</si>', siStart)
    if (siEnd === -1) break
    const body = xml.slice(siStart, siEnd)
    let text = ''
    let tPos = 0
    while (tPos < body.length) {
      const tStart = body.indexOf('<t', tPos)
      if (tStart === -1) break
      const after = body.charCodeAt(tStart + 2)
      if (after !== 62 && after !== 32 && after !== 47) {
        tPos = tStart + 2
        continue
      }
      const gt = body.indexOf('>', tStart)
      if (gt === -1) break
      if (body.charCodeAt(gt - 1) === 47) {
        tPos = gt + 1
        continue
      }
      const tClose = body.indexOf('</t>', gt + 1)
      if (tClose === -1) break
      text += decodeHtmlEntities(body.slice(gt + 1, tClose))
      tPos = tClose + 4
    }
    out.push(text)
    pos = siEnd + 5
  }
  return out
}

const BUILTIN_DATE_FMTS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47])

function isDateFormatCode(code: string): boolean {
  // Strip quoted strings and bracket tags like [Red] or [$USD]
  const clean = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '')
  return /[ymdhs]/i.test(clean) && !/[#0?]/.test(clean.replace(/s\.0+/gi, ''))
}

function parseDateStyleIndices(stylesXml: string): Set<number> {
  const customDateFmts = new Set<number>()
  let p = 0
  while (p < stylesXml.length) {
    const idx = stylesXml.indexOf('<numFmt ', p)
    if (idx === -1) break
    const end = stylesXml.indexOf('>', idx)
    if (end === -1) break
    const tag = stylesXml.slice(idx, end + 1)
    const idStr = getXmlAttr(tag, 'numFmtId')
    const code = getXmlAttr(tag, 'formatCode')
    if (idStr && code && isDateFormatCode(code)) {
      customDateFmts.add(Number(idStr))
    }
    p = end + 1
  }

  const dateStyles = new Set<number>()
  const xfsStart = stylesXml.indexOf('<cellXfs')
  if (xfsStart === -1) return dateStyles
  const xfsEnd = stylesXml.indexOf('</cellXfs>', xfsStart)
  if (xfsEnd === -1) return dateStyles
  const xfsBody = stylesXml.slice(xfsStart, xfsEnd)

  let xfIdx = 0
  let xp = 0
  while (xp < xfsBody.length) {
    const idx = xfsBody.indexOf('<xf', xp)
    if (idx === -1) break
    const after = xfsBody.charCodeAt(idx + 3)
    if (after !== 32 && after !== 62 && after !== 47) {
      xp = idx + 3
      continue
    }
    const end = xfsBody.indexOf('>', idx)
    if (end === -1) break
    const tag = xfsBody.slice(idx, end + 1)
    const numFmtId = Number(getXmlAttr(tag, 'numFmtId') ?? '0')
    if (BUILTIN_DATE_FMTS.has(numFmtId) || customDateFmts.has(numFmtId)) {
      dateStyles.add(xfIdx)
    }
    xfIdx++
    xp = end + 1
  }

  return dateStyles
}

function extractInlineText(cellBody: string): string {
  let text = ''
  let pos = 0
  while (pos < cellBody.length) {
    const tStart = cellBody.indexOf('<t', pos)
    if (tStart === -1) break
    const after = cellBody.charCodeAt(tStart + 2)
    if (after !== 62 && after !== 32 && after !== 47) {
      pos = tStart + 2
      continue
    }
    const gt = cellBody.indexOf('>', tStart)
    if (gt === -1) break
    if (cellBody.charCodeAt(gt - 1) === 47) {
      pos = gt + 1
      continue
    }
    const close = cellBody.indexOf('</t>', gt + 1)
    if (close === -1) break
    text += decodeHtmlEntities(cellBody.slice(gt + 1, close))
    pos = close + 4
  }
  return text
}

function parseSheetXml(
  xml: string,
  sharedStrings: readonly string[],
  dateStyles: ReadonlySet<number>,
  date1904: boolean,
): string[][] {
  const rows: string[][] = []
  const dataStart = xml.indexOf('<sheetData')
  if (dataStart === -1) return rows
  const dataEnd = xml.indexOf('</sheetData>', dataStart)
  const slice = dataEnd === -1 ? xml.slice(dataStart) : xml.slice(dataStart, dataEnd)

  let pos = 0
  while (pos < slice.length) {
    const rStart = slice.indexOf('<row', pos)
    if (rStart === -1) break
    const rGt = slice.indexOf('>', rStart)
    if (rGt === -1) break
    if (slice.charCodeAt(rGt - 1) === 47) {
      pos = rGt + 1
      continue
    }
    const rEnd = slice.indexOf('</row>', rGt + 1)
    if (rEnd === -1) break

    const rowBody = slice.slice(rGt + 1, rEnd)
    const row: string[] = []
    let nextCol = 0
    let cp = 0

    while (cp < rowBody.length) {
      const cStart = rowBody.indexOf('<c', cp)
      if (cStart === -1) break
      const afterC = rowBody.charCodeAt(cStart + 2)
      if (afterC !== 32 && afterC !== 62 && afterC !== 47) {
        cp = cStart + 2
        continue
      }
      const cGt = rowBody.indexOf('>', cStart)
      if (cGt === -1) break
      const openTag = rowBody.slice(cStart, cGt + 1)
      const selfClosing = rowBody.charCodeAt(cGt - 1) === 47

      let cellBody = ''
      if (selfClosing) {
        cp = cGt + 1
      } else {
        const cEnd = rowBody.indexOf('</c>', cGt + 1)
        if (cEnd === -1) break
        cellBody = rowBody.slice(cGt + 1, cEnd)
        cp = cEnd + 4
      }

      const ref = getXmlAttr(openTag, 'r')
      const colIdx = ref ? colRefToIndex(ref) : nextCol
      if (colIdx < 0 || colIdx > MAX_COL_INDEX) continue
      nextCol = colIdx + 1

      let val = ''
      if (cellBody) {
        const t = getXmlAttr(openTag, 't') ?? 'n'
        if (t === 'inlineStr') {
          val = extractInlineText(cellBody)
        } else {
          const vStart = cellBody.indexOf('<v>')
          const vEnd = vStart === -1 ? -1 : cellBody.indexOf('</v>', vStart + 3)
          const rawV = vStart !== -1 && vEnd !== -1 ? cellBody.slice(vStart + 3, vEnd) : ''
          if (t === 's') {
            const idx = Number(rawV)
            val = Number.isInteger(idx) && idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx]! : ''
          } else if (t === 'b') {
            val = rawV === '1' ? 'TRUE' : 'FALSE'
          } else if (t === 'str' || t === 'e') {
            val = decodeHtmlEntities(rawV)
          } else {
            const styleAttr = getXmlAttr(openTag, 's')
            const styleIdx = styleAttr ? Number(styleAttr) : -1
            if (rawV && dateStyles.has(styleIdx)) {
              const num = Number(rawV)
              val = Number.isFinite(num) ? formatExcelDate(num, date1904) : rawV
            } else {
              val = rawV
            }
          }
        }
      }

      while (row.length < colIdx) row.push('')
      row[colIdx] = val
    }

    rows.push(row)
    pos = rEnd + 6
  }

  return rows
}

function normalizeZipPath(target: string): string {
  let t = target.replace(/\\/g, '/')
  if (t.startsWith('/')) t = t.slice(1)
  else if (!t.startsWith('xl/')) t = 'xl/' + t
  return t
}

export function parseXlsx(bytes: Uint8Array): XlsxWorkbook {
  let totalDeclared = 0
  let entryCount = 0
  let rawFiles: Record<string, Uint8Array>

  try {
    rawFiles = unzipSync(bytes, {
      filter(file) {
        entryCount++
        if (entryCount > MAX_ZIP_ENTRIES) {
          throw new ImportError('This spreadsheet has too many internal entries to open safely.')
        }
        const orig = file.originalSize ?? 0
        if (orig < 0 || orig > MAX_UNZIPPED_BYTES || totalDeclared + orig > MAX_UNZIPPED_BYTES) {
          throw new ImportError('This spreadsheet is too large to unpack safely (over 200 MB). Try exporting it as a CSV instead.')
        }
        totalDeclared += orig
        // Only unpack XML and rels files needed to read sheets
        const lower = file.name.toLowerCase()
        return lower.endsWith('.xml') || lower.endsWith('.rels')
      },
    })
  } catch (err) {
    if (err instanceof ImportError) throw err
    throw new ImportError("Couldn't open this Excel file. Try saving it again as .xlsx or .csv.")
  }

  const files = new Map<string, Uint8Array>()
  let actualTotal = 0
  for (const key of Object.keys(rawFiles)) {
    const buf = rawFiles[key]
    if (!buf) continue
    actualTotal += buf.byteLength
    if (actualTotal > MAX_UNZIPPED_BYTES) {
      throw new ImportError('This spreadsheet is too large to unpack safely (over 200 MB). Try exporting it as a CSV instead.')
    }
    files.set(key.toLowerCase(), buf)
  }

  const wbBuf = files.get('xl/workbook.xml')
  if (!wbBuf) {
    throw new ImportError("This ZIP file doesn't look like an Excel .xlsx spreadsheet.")
  }
  const wbXml = strFromU8(wbBuf)
  const date1904 = /date1904\s*=\s*"(?:1|true)"/i.test(wbXml)

  const relsMap = new Map<string, string>()
  const relsBuf = files.get('xl/_rels/workbook.xml.rels')
  if (relsBuf) {
    const relsXml = strFromU8(relsBuf)
    let p = 0
    while (p < relsXml.length) {
      const idx = relsXml.indexOf('<Relationship', p)
      if (idx === -1) break
      const end = relsXml.indexOf('>', idx)
      if (end === -1) break
      const tag = relsXml.slice(idx, end + 1)
      const id = getXmlAttr(tag, 'Id')
      const target = getXmlAttr(tag, 'Target')
      if (id && target) relsMap.set(id, normalizeZipPath(target))
      p = end + 1
    }
  }

  const ssBuf = files.get('xl/sharedstrings.xml')
  const sharedStrings = ssBuf ? parseSharedStrings(strFromU8(ssBuf)) : []

  const stylesBuf = files.get('xl/styles.xml')
  const dateStyles = stylesBuf ? parseDateStyleIndices(strFromU8(stylesBuf)) : new Set<number>()

  const sheets: XlsxSheet[] = []
  let sp = 0
  while (sp < wbXml.length) {
    const idx = wbXml.indexOf('<sheet ', sp)
    if (idx === -1) break
    const end = wbXml.indexOf('>', idx)
    if (end === -1) break
    const tag = wbXml.slice(idx, end + 1)
    const name = getXmlAttr(tag, 'name') ?? `Sheet${sheets.length + 1}`
    const rId = getXmlAttr(tag, 'r:id') ?? getXmlAttr(tag, 'id')
    const target = rId ? relsMap.get(rId) : undefined
    if (target) {
      const sheetBuf = files.get(target.toLowerCase())
      if (sheetBuf) {
        const rows = parseSheetXml(strFromU8(sheetBuf), sharedStrings, dateStyles, date1904)
        sheets.push({ name, rows })
      }
    }
    sp = end + 1
  }

  if (sheets.length === 0) {
    throw new ImportError("Couldn't find any worksheets in this Excel file.")
  }

  return { sheets }
}
