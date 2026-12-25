export interface HtmlCell {
  text: string
  colspan: number
  hidden: boolean
  isHeader: boolean
}

export interface HtmlTable {
  rows: HtmlCell[][]
}

export interface HtmlDoc {
  title: string
  metas: Map<string, string>
  tables: HtmlTable[]
}

const NAMED_ENTITIES = new Map<string, string>([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', ' '],
  ['minus', '-'],
  ['ndash', '-'],
  ['mdash', '-'],
  ['euro', '€'],
  ['pound', '£'],
  ['yen', '¥'],
])

export function decodeHtmlEntities(s: string): string {
  if (!s.includes('&')) return s
  let out = ''
  let last = 0
  let idx = s.indexOf('&')
  while (idx !== -1) {
    const semi = s.indexOf(';', idx + 1)
    if (semi === -1 || semi - idx > 12) {
      idx = s.indexOf('&', idx + 1)
      continue
    }
    const entity = s.slice(idx + 1, semi)
    let replacement: string | null = null
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const cp = parseInt(entity.slice(2), 16)
      if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) replacement = String.fromCodePoint(cp)
    } else if (entity.startsWith('#')) {
      const cp = parseInt(entity.slice(1), 10)
      if (Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff) replacement = String.fromCodePoint(cp)
    } else {
      replacement = NAMED_ENTITIES.get(entity.toLowerCase()) ?? null
    }
    if (replacement !== null) {
      out += s.slice(last, idx) + replacement
      last = semi + 1
      idx = s.indexOf('&', last)
    } else {
      idx = s.indexOf('&', idx + 1)
    }
  }
  return last === 0 ? s : out + s.slice(last)
}

function getAttr(tagBody: string, attrName: string): string | null {
  const lower = tagBody.toLowerCase()
  const target = attrName.toLowerCase()
  let pos = 0
  while (pos < lower.length) {
    const idx = lower.indexOf(target, pos)
    if (idx === -1) return null
    const before = idx > 0 ? lower.charCodeAt(idx - 1) : 32
    const afterIdx = idx + target.length
    if (before <= 32 || before === 47) {
      let p = afterIdx
      while (p < lower.length && lower.charCodeAt(p) <= 32) p++
      if (lower.charCodeAt(p) === 61) {
        p++
        while (p < lower.length && lower.charCodeAt(p) <= 32) p++
        if (p >= lower.length) return ''
        const q = tagBody.charCodeAt(p)
        if (q === 34 || q === 39) {
          const end = tagBody.indexOf(tagBody[p]!, p + 1)
          return end === -1 ? tagBody.slice(p + 1) : tagBody.slice(p + 1, end)
        }
        let end = p
        while (end < tagBody.length && tagBody.charCodeAt(end) > 32) end++
        return tagBody.slice(p, end)
      }
    }
    pos = afterIdx
  }
  return null
}

function isCellHidden(attrs: string): boolean {
  const cls = getAttr(attrs, 'class')
  if (cls && /\bhidden\b/i.test(cls)) return true
  const style = getAttr(attrs, 'style')
  if (style && /display\s*:\s*none/i.test(style)) return true
  return false
}

export function parseHtmlTables(html: string): HtmlDoc {
  const metas = new Map<string, string>()
  const tables: HtmlTable[] = []
  let title = ''

  // Flat stack of active tables (handles nested tables iteratively, never recursively)
  const tableStack: HtmlTable[] = []
  let curRow: HtmlCell[] | null = null
  let curCell: HtmlCell | null = null
  let curText = ''
  let inTitle = false
  let titleText = ''

  const len = html.length
  let i = 0

  while (i < len) {
    const lt = html.indexOf('<', i)
    if (lt === -1) {
      const tail = html.slice(i)
      if (curCell) curText += tail
      else if (inTitle) titleText += tail
      break
    }

    if (lt > i) {
      const chunk = html.slice(i, lt)
      if (curCell) curText += chunk
      else if (inTitle) titleText += chunk
    }

    // Comment <!-- ... -->
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4)
      i = end === -1 ? len : end + 3
      continue
    }

    // Find end of tag '>' respecting quotes
    let gt = lt + 1
    let quote = 0
    while (gt < len) {
      const ch = html.charCodeAt(gt)
      if (quote !== 0) {
        if (ch === quote) quote = 0
      } else if (ch === 34 || ch === 39) {
        quote = ch
      } else if (ch === 62) {
        break
      }
      gt++
    }
    if (gt >= len) break

    const rawTag = html.slice(lt + 1, gt).trim()
    i = gt + 1
    if (!rawTag || rawTag.startsWith('!') || rawTag.startsWith('?')) continue

    const isClose = rawTag.startsWith('/')
    const body = isClose ? rawTag.slice(1).trim() : rawTag
    let sp = 0
    while (sp < body.length && body.charCodeAt(sp) > 32 && body.charCodeAt(sp) !== 47) sp++
    const tag = body.slice(0, sp).toLowerCase()
    const attrs = body.slice(sp)

    // Skip <script> and <style> blocks
    if (!isClose && (tag === 'script' || tag === 'style')) {
      const closeTag = `</${tag}`
      const endIdx = html.toLowerCase().indexOf(closeTag, i)
      if (endIdx === -1) {
        i = len
      } else {
        const endGt = html.indexOf('>', endIdx)
        i = endGt === -1 ? len : endGt + 1
      }
      continue
    }

    if (tag === 'title') {
      if (!isClose) {
        inTitle = true
        titleText = ''
      } else if (inTitle) {
        title = decodeHtmlEntities(titleText).replace(/\s+/g, ' ').trim()
        inTitle = false
      }
      continue
    }

    if (!isClose && tag === 'meta') {
      const name = getAttr(attrs, 'name')
      const content = getAttr(attrs, 'content')
      if (name && content !== null) {
        metas.set(name.toLowerCase(), decodeHtmlEntities(content))
      }
      continue
    }

    if (tag === 'table') {
      if (!isClose) {
        const tbl: HtmlTable = { rows: [] }
        tables.push(tbl)
        tableStack.push(tbl)
      } else if (tableStack.length > 0) {
        if (curCell && curRow) {
          curCell.text = decodeHtmlEntities(curText).replace(/\s+/g, ' ').trim()
          curRow.push(curCell)
          curCell = null
          curText = ''
        }
        if (curRow) {
          tableStack[tableStack.length - 1]!.rows.push(curRow)
          curRow = null
        }
        tableStack.pop()
      }
      continue
    }

    if (tag === 'tr') {
      if (!isClose) {
        if (curCell && curRow) {
          curCell.text = decodeHtmlEntities(curText).replace(/\s+/g, ' ').trim()
          curRow.push(curCell)
          curCell = null
          curText = ''
        }
        if (curRow && tableStack.length > 0) {
          tableStack[tableStack.length - 1]!.rows.push(curRow)
        }
        curRow = []
      } else {
        if (curCell && curRow) {
          curCell.text = decodeHtmlEntities(curText).replace(/\s+/g, ' ').trim()
          curRow.push(curCell)
          curCell = null
          curText = ''
        }
        if (curRow && tableStack.length > 0) {
          tableStack[tableStack.length - 1]!.rows.push(curRow)
          curRow = null
        }
      }
      continue
    }

    if (tag === 'td' || tag === 'th') {
      if (!isClose) {
        if (!curRow) curRow = []
        if (curCell) {
          curCell.text = decodeHtmlEntities(curText).replace(/\s+/g, ' ').trim()
          curRow.push(curCell)
        }
        const rawColspan = getAttr(attrs, 'colspan')
        const parsedSpan = rawColspan ? parseInt(rawColspan, 10) : 1
        const colspan = Number.isFinite(parsedSpan) && parsedSpan >= 1 && parsedSpan <= 64 ? parsedSpan : 1
        curCell = {
          text: '',
          colspan,
          hidden: isCellHidden(attrs),
          isHeader: tag === 'th',
        }
        curText = ''
      } else if (curCell && curRow) {
        curCell.text = decodeHtmlEntities(curText).replace(/\s+/g, ' ').trim()
        curRow.push(curCell)
        curCell = null
        curText = ''
      }
      continue
    }

    if (!isClose && tag === 'br' && curCell) {
      curText += ' '
    }
  }

  // Flush unclosed row/cell
  if (curCell && curRow) {
    curCell.text = decodeHtmlEntities(curText).replace(/\s+/g, ' ').trim()
    curRow.push(curCell)
  }
  if (curRow && tableStack.length > 0) {
    tableStack[tableStack.length - 1]!.rows.push(curRow)
  }

  return { title, metas, tables }
}

export function visibleRowCells(row: HtmlCell[], expandColspan = false): string[] {
  const out: string[] = []
  for (const cell of row) {
    if (cell.hidden) continue
    out.push(cell.text)
    if (expandColspan && cell.colspan > 1) {
      for (let k = 1; k < cell.colspan; k++) out.push('')
    }
  }
  return out
}
