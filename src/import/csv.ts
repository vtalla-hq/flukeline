export function detectDelimiter(text: string): string {
  const candidates = [',', ';', '\t']
  const sampleLines: string[] = []
  let start = 0
  let inQuotes = false
  for (let i = 0; i < text.length && sampleLines.length < 25; i++) {
    const ch = text.charCodeAt(i)
    if (ch === 34) {
      inQuotes = !inQuotes
    } else if (!inQuotes && (ch === 10 || ch === 13)) {
      const line = text.slice(start, i).trim()
      if (line.length > 0) sampleLines.push(line)
      if (ch === 13 && text.charCodeAt(i + 1) === 10) i++
      start = i + 1
    }
  }
  if (sampleLines.length < 25 && start < text.length) {
    const line = text.slice(start).trim()
    if (line.length > 0) sampleLines.push(line)
  }
  if (sampleLines.length === 0) return ','

  let bestDelim = ','
  let bestScore = -1

  for (const delim of candidates) {
    const delimCode = delim.charCodeAt(0)
    const counts: number[] = []
    for (const line of sampleLines) {
      let c = 0
      let q = false
      for (let i = 0; i < line.length; i++) {
        const ch = line.charCodeAt(i)
        if (ch === 34) q = !q
        else if (!q && ch === delimCode) c++
      }
      counts.push(c)
    }

    const nonZero = counts.filter((c) => c > 0)
    if (nonZero.length === 0) continue

    // Mode of non-zero counts
    const freq = new Map<number, number>()
    let modeCount = 0
    let modeVal = 0
    for (const c of nonZero) {
      const f = (freq.get(c) ?? 0) + 1
      freq.set(c, f)
      if (f > modeCount || (f === modeCount && c > modeVal)) {
        modeCount = f
        modeVal = c
      }
    }

    const consistency = modeCount / sampleLines.length
    const score = consistency * 100 + Math.min(modeVal, 20) + (nonZero.length / sampleLines.length) * 10
    if (score > bestScore) {
      bestScore = score
      bestDelim = delim
    }
  }

  return bestDelim
}

export function parseCsv(text: string, delimiter?: string): string[][] {
  const delim = delimiter ?? detectDelimiter(text)
  const delimCode = delim.charCodeAt(0)
  const rows: string[][] = []
  const len = text.length
  let i = 0

  while (i < len) {
    // Skip leading empty lines cleanly
    const c = text.charCodeAt(i)
    if (c === 10 || c === 13) {
      i++
      continue
    }

    const row: string[] = []
    while (true) {
      if (i < len && text.charCodeAt(i) === 34) {
        // Quoted field
        i++
        let field = ''
        let segStart = i
        while (i < len) {
          if (text.charCodeAt(i) === 34) {
            if (i + 1 < len && text.charCodeAt(i + 1) === 34) {
              field += text.slice(segStart, i) + '"'
              i += 2
              segStart = i
            } else {
              field += text.slice(segStart, i)
              i++
              break
            }
          } else {
            i++
          }
        }
        // Skip any trailing chars before delimiter/EOL
        while (i < len) {
          const ch = text.charCodeAt(i)
          if (ch === delimCode || ch === 10 || ch === 13) break
          i++
        }
        row.push(field)
      } else {
        // Unquoted field: fast scan
        const fieldStart = i
        while (i < len) {
          const ch = text.charCodeAt(i)
          if (ch === delimCode || ch === 10 || ch === 13) break
          i++
        }
        row.push(text.slice(fieldStart, i))
      }

      if (i >= len) {
        rows.push(row)
        break
      }

      const ch = text.charCodeAt(i)
      if (ch === delimCode) {
        i++
        // If delimiter is right at EOF or EOL, push trailing empty cell
        if (i >= len) {
          row.push('')
          rows.push(row)
          break
        }
        const next = text.charCodeAt(i)
        if (next === 10 || next === 13) {
          row.push('')
          rows.push(row)
          i++
          if (next === 13 && i < len && text.charCodeAt(i) === 10) i++
          break
        }
      } else {
        // EOL
        rows.push(row)
        i++
        if (ch === 13 && i < len && text.charCodeAt(i) === 10) i++
        break
      }
    }
  }

  return rows
}
