import { ImportError } from './types'

export function isZipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
}

export function isOleBinary(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  )
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
}

function looksLikeUtf16(bytes: Uint8Array): 'utf-16le' | 'utf-16be' | null {
  const sampleLen = Math.min(bytes.length, 512)
  if (sampleLen < 8) return null
  let evenZero = 0
  let oddZero = 0
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) {
      if ((i & 1) === 0) evenZero++
      else oddZero++
    }
  }
  const half = sampleLen / 2
  if (oddZero > half * 0.35 && evenZero < half * 0.05) return 'utf-16le'
  if (evenZero > half * 0.35 && oddZero < half * 0.05) return 'utf-16be'
  return null
}

function hasHighBinaryRatio(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 4096)
  if (sampleLen === 0) return false
  let suspicious = 0
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i]!
    if (b === 0 || (b < 0x09) || (b > 0x0d && b < 0x20 && b !== 0x1b)) {
      suspicious++
    }
  }
  return suspicious / sampleLen > 0.05
}

export function decodeBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) {
    throw new ImportError('This file is empty. Drop a trade list, equity curve, or returns file to get started.')
  }
  if (isOleBinary(bytes)) {
    throw new ImportError('Older .xls files are not supported. Save the spreadsheet as .xlsx or .csv and try again.')
  }
  if (isPdfBytes(bytes)) {
    throw new ImportError('PDF files are not supported. Export a CSV, XLSX, HTML report, or JSON file instead.')
  }

  // UTF-16LE BOM
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return stripBom(new TextDecoder('utf-16le').decode(bytes.subarray(2)))
  }
  // UTF-16BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return stripBom(new TextDecoder('utf-16be').decode(bytes.subarray(2)))
  }
  // UTF-8 BOM
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return stripBom(decodeUtf8OrWin1252(bytes.subarray(3)))
  }

  const utf16 = looksLikeUtf16(bytes)
  if (utf16) {
    return stripBom(new TextDecoder(utf16).decode(bytes))
  }

  if (hasHighBinaryRatio(bytes)) {
    throw new ImportError('This file looks like binary data, not a text report or spreadsheet. Export as CSV or XLSX instead.')
  }

  return stripBom(decodeUtf8OrWin1252(bytes))
}

function decodeUtf8OrWin1252(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

export function stripBom(s: string): string {
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s
}
