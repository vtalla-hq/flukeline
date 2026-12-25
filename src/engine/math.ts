export const EULER = 0.5772156649015329

const LANCZOS = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]
export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x)
  const y = x - 1, t = y + 7.5
  let a = 0.99999999999980993
  LANCZOS.forEach((c, i) => { a += c / (y + i + 1) })
  return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a)
}

export const pdf = (z: number) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI)

/** log P(Z > z). Accurate far into the tail, where 1 - cdf(z) would round to zero. */
export function logUpper(z: number): number {
  if (z < 0) return Math.log1p(-Math.exp(logUpper(-z)))
  if (z < 3) {
    // Series for the cdf.
    let term = z, sum = z
    for (let k = 1; k < 80; k++) { term *= z * z / (2 * k + 1); sum += term; if (term < 1e-17 * sum) break }
    return Math.log(0.5 - pdf(z) * sum)
  }
  // Continued fraction for the Mills ratio.
  let f = z
  for (let k = 120; k >= 1; k--) f = z + k / f
  return -z * z / 2 - 0.5 * Math.log(2 * Math.PI) - Math.log(f)
}
export const upper = (z: number) => Math.exp(logUpper(z))
export const cdf = (z: number) => (z < 0 ? upper(-z) : 1 - upper(z))

/** The z whose upper-tail log probability is `lp`. */
export function zFromLogUpper(lp: number): number {
  if (lp >= 0) return -Infinity
  if (lp > Math.log(0.5)) return -zFromLogUpper(Math.log(-Math.expm1(lp)))
  let lo = 0, hi = 1
  while (logUpper(hi) > lp) { lo = hi; hi *= 2; if (hi > 1e4) return hi }
  for (let i = 0; i < 70; i++) { const m = (lo + hi) / 2; if (logUpper(m) > lp) lo = m; else hi = m }
  return (lo + hi) / 2
}
export const quantile = (p: number) => (p <= 0 ? -Infinity : p >= 1 ? Infinity : p < 0.5 ? -zFromLogUpper(Math.log(p)) : zFromLogUpper(Math.log1p(-p)))

function betaFraction(a: number, b: number, x: number): number {
  const tiny = 1e-300
  let c = 1, d = 1 - (a + b) * x / (a + 1)
  d = 1 / (Math.abs(d) < tiny ? tiny : d)
  let h = d
  for (let m = 1; m < 400; m++) {
    for (const an of [m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m)), -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))]) {
      d = 1 + an * d; d = 1 / (Math.abs(d) < tiny ? tiny : d)
      c = 1 + an / c; if (Math.abs(c) < tiny) c = tiny
      h *= d * c
      if (an < 0 && Math.abs(d * c - 1) < 1e-15) return h
    }
  }
  return h
}
/** log P(T > t) for Student's t. */
export function logUpperT(t: number, df: number): number {
  if (t < 0) return Math.log1p(-Math.exp(logUpperT(-t, df)))
  const x = df / (df + t * t), a = df / 2, b = 0.5
  const front = a * Math.log(x) + b * Math.log(t * t / (df + t * t) || 1e-300) + logGamma(a + b) - logGamma(a) - logGamma(b)
  if (t === 0) return Math.log(0.5)
  const li = x < (a + 1) / (a + b + 2)
    ? front + Math.log(betaFraction(a, b, x) / a)
    : Math.log1p(-Math.exp(front) * betaFraction(b, a, 1 - x) / b)
  return li + Math.log(0.5)
}
/** The normal z that is as surprising as this t. */
export const zFromT = (t: number, df: number) => (t < 0 ? -zFromLogUpper(logUpperT(-t, df)) : zFromLogUpper(logUpperT(t, df)))
