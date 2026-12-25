import type { Rng } from './random'
import { moments, triesFor } from './stats'

/** Politis and White (2004) with the 2009 correction: average block length for the stationary bootstrap. */
export function blockLength(x: ArrayLike<number>): number {
  const n = x.length, { mean } = moments(x)
  const R: number[] = []
  const cov = (k: number) => R[k] ??= (() => { let s = 0; for (let i = k; i < n; i++) s += (x[i]! - mean) * (x[i - k]! - mean); return s / n })()
  if (!(cov(0) > 0)) return 1
  const K = Math.max(5, Math.ceil(Math.sqrt(Math.log10(n)))), limit = 2 * Math.sqrt(Math.log10(n) / n), maxLag = Math.min(n - 1, Math.ceil(Math.sqrt(n)) + K)
  let m = 1
  while (m + K < maxLag) { let quiet = true; for (let k = 1; k <= K; k++) if (Math.abs(cov(m + k) / cov(0)) >= limit) { quiet = false; break } if (quiet) break; m++ }
  const M = Math.min(2 * m, maxLag)
  let G = 0, g = cov(0)
  for (let k = 1; k <= M; k++) { const t = k / M, w = t <= 0.5 ? 1 : 2 * (1 - t); G += 2 * w * k * cov(k); g += 2 * w * cov(k) }
  const b = (G * G / (g * g)) ** (1 / 3) * n ** (1 / 3)
  return Math.min(Math.max(1, b || 1), 3 * Math.sqrt(n), n / 3)
}

/** Fills `out` with indices for one stationary bootstrap sample. */
export function resample(out: Int32Array, block: number, r: Rng): void {
  const n = out.length, jump = 1 / block
  let i = Math.floor(r() * n)
  for (let t = 0; t < n; t++) { out[t] = i; i = r() < jump ? Math.floor(r() * n) : i + 1 === n ? 0 : i + 1 }
}

/** Every way to choose half of `s` blocks, as bit masks. */
function halves(s: number): number[] {
  const out: number[] = []
  for (let m = 0; m < 1 << s; m++) { let c = 0; for (let b = m; b; b &= b - 1) c++; if (c === s / 2) out.push(m) }
  return out
}
export interface Pbo { pbo: number; splits: number; blocks: number; logits: number[] }
/** Probability of backtest overfitting by combinatorially symmetric cross-validation (Bailey et al.). */
export function pbo(columns: ArrayLike<number>[], blocks = 16): Pbo {
  const n = columns[0]!.length, k = columns.length, logits: number[] = []
  const edge = Array.from({ length: blocks + 1 }, (_, b) => Math.floor(b * n / blocks))
  const sum = new Float64Array(k * blocks), sq = new Float64Array(k * blocks)
  columns.forEach((c, j) => { for (let b = 0; b < blocks; b++) for (let t = edge[b]!; t < edge[b + 1]!; t++) { sum[j * blocks + b]! += c[t]!; sq[j * blocks + b]! += c[t]! * c[t]! } })
  const inn = new Float64Array(k), out = new Float64Array(k), sharpe = (s: number, q: number, m: number) => { const v = q / m - (s / m) ** 2; return v > 1e-18 ? s / m / Math.sqrt(v) : 0 }
  const masks = halves(blocks)
  for (const mask of masks) {
    let nIn = 0, best = 0
    for (let b = 0; b < blocks; b++) if (mask >> b & 1) nIn += edge[b + 1]! - edge[b]!
    for (let j = 0; j < k; j++) {
      let si = 0, qi = 0, so = 0, qo = 0
      for (let b = 0; b < blocks; b++) { const s = sum[j * blocks + b]!, q = sq[j * blocks + b]!; if (mask >> b & 1) { si += s; qi += q } else { so += s; qo += q } }
      inn[j] = sharpe(si, qi, nIn); out[j] = sharpe(so, qo, n - nIn)
      if (inn[j]! > inn[best]!) best = j
    }
    let below = 0, ties = 0
    for (let j = 0; j < k; j++) { if (out[j]! < out[best]!) below++; else if (j !== best && out[j] === out[best]) ties++ }
    const w = (below + ties / 2 + 1) / (k + 1)
    logits.push(Math.log(w / (1 - w)))
  }
  return { pbo: logits.filter(l => l <= 0).length / logits.length, splits: masks.length, blocks, logits }
}

export interface Spa { p: number; lower: number; upper: number; separate: number; block: number; draws: number }
/** Hansen's SPA test, plus how many separate tries this set of versions is worth. */
export function spa(columns: ArrayLike<number>[], r: Rng, draws = 1000): Spa {
  const n = columns[0]!.length, ms = columns.map(c => moments(c))
  const keep = columns.map((_, k) => k).filter(k => ms[k]!.sharpe !== 0)
  if (!keep.length) return { p: 1, lower: 1, upper: 1, separate: 1, block: 1, draws: 0 }
  const order = [...keep].sort((a, b) => ms[b]!.sharpe - ms[a]!.sharpe)
  const block = Math.max(1, ...order.slice(0, 5).map(k => blockLength(columns[k]!)))
  const q = 1 / block, root = Math.sqrt(n)
  const omega = keep.map(k => {
    const c = columns[k]!, mean = ms[k]!.mean, cap = Math.min(n - 1, Math.ceil(block * 8))
    let v = 0
    for (let i = 0; i <= cap; i++) {
      let g = 0
      for (let t = i; t < n; t++) g += (c[t]! - mean) * (c[t - i]! - mean)
      const w = i === 0 ? 1 : 2 * ((n - i) / n * (1 - q) ** i + i / n * (1 - q) ** (n - i))
      v += w * g / n
    }
    return Math.sqrt(Math.max(v, 1e-4 * ms[k]!.sd ** 2))
  })
  const stat = keep.map((k, i) => root * ms[k]!.mean / omega[i]!), top = Math.max(0, ...stat), bar = -Math.sqrt(2 * Math.log(Math.log(Math.max(n, 3))))
  const idx = new Int32Array(n), count = new Float64Array(n)
  let pl = 0, pc = 0, pu = 0, sum = 0
  for (let d = 0; d < draws; d++) {
    resample(idx, block, r)
    count.fill(0); for (let t = 0; t < n; t++) count[idx[t]!]!++
    let l = 0, c = 0, u = 0, raw = -Infinity
    keep.forEach((k, i) => {
      const col = columns[k]!
      let s = 0
      for (let t = 0; t < n; t++) s += count[t]! * col[t]!
      const z = root * (s / n - ms[k]!.mean) / omega[i]!
      raw = Math.max(raw, z); u = Math.max(u, z)
      c = Math.max(c, stat[i]! >= bar ? z : z + stat[i]!)
      l = Math.max(l, z + Math.min(0, stat[i]!))
    })
    if (l > top) pl++; if (c > top) pc++; if (u > top) pu++
    sum += raw
  }
  return { p: pc / draws, lower: pl / draws, upper: pu / draws, separate: Math.min(keep.length, Math.max(1, triesFor(sum / draws))), block, draws }
}
