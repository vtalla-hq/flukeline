import { cdf, EULER, quantile, zFromT } from './math'

export interface Moments { n: number; mean: number; sd: number; skew: number; kurt: number; sharpe: number }
/** `kurt` is plain kurtosis: 3 for a normal distribution. */
export function moments(x: ArrayLike<number>): Moments {
  const n = x.length
  let mean = 0
  for (let i = 0; i < n; i++) mean += x[i]! / n
  let m2 = 0, m3 = 0, m4 = 0
  for (let i = 0; i < n; i++) { const d = x[i]! - mean, d2 = d * d; m2 += d2; m3 += d2 * d; m4 += d2 * d2 }
  const v = m2 / n, sd = n > 1 ? Math.sqrt(m2 / (n - 1)) : 0
  const flat = !(sd > 1e-12 * Math.abs(mean)) || sd === 0
  return { n, mean, sd, skew: flat ? 0 : m3 / n / v ** 1.5, kurt: flat ? 3 : m4 / n / (v * v), sharpe: flat ? 0 : mean / sd }
}

type Shape = Pick<Moments, 'sharpe' | 'skew' | 'kurt'>
/** Bailey and Lopez de Prado (2012): how skew and fat tails widen the error on a per-period Sharpe. */
export const shapeFactor = ({ sharpe, skew, kurt }: Shape) => Math.max(0.05, 1 - skew * sharpe + (kurt - 1) / 4 * sharpe * sharpe)
export const psr = (m: Shape & { n: number }, benchmark = 0) => cdf((m.sharpe - benchmark) * Math.sqrt(m.n - 1) / Math.sqrt(shapeFactor(m)))
/** Minimum track record length, in periods. */
export const minTrackRecord = (m: Shape, benchmark = 0, confidence = 0.95) =>
  m.sharpe <= benchmark ? Infinity : 1 + shapeFactor(m) * (quantile(confidence) / (m.sharpe - benchmark)) ** 2

/** Expected best of n independent standard normals (Bailey and Lopez de Prado 2014, eq 1). Zero for a single try. */
export const expectedMax = (n: number) => (n <= 1 ? 0 : Math.max(0, -(1 - EULER) * quantile(1 / n) - EULER * quantile(1 / (n * Math.E))))
/** Deflated Sharpe ratio. `trialVar` is the variance of the per-period Sharpes across the versions tried. */
export const dsr = (m: Shape & { n: number }, trials: number, trialVar: number) => psr(m, Math.sqrt(trialVar) * expectedMax(trials))

/** Number of independent tries that would give the same expected best as `top` (in standard errors). */
export function triesFor(top: number): number {
  if (top <= 0) return 1
  let lo = 0, hi = 40
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (expectedMax(Math.exp(m)) < top) lo = m; else hi = m }
  return Math.exp(lo)
}

/** Long-run variance of the mean from cosine averages (Lazarus et al. 2018). */
export function longRun(x: ArrayLike<number>, mean: number): { variance: number; df: number } {
  const n = x.length, df = Math.max(4, Math.min(n - 2, 200, Math.round(0.4 * n ** (2 / 3))))
  let sum = 0
  for (let j = 1; j <= df; j++) {
    // cos(w(t + 1/2)) by recurrence, which is far quicker than calling cos for every point.
    const w = Math.PI * j / n, k = 2 * Math.cos(w)
    let prev = Math.cos(w / 2), cur = prev, s = 0
    for (let t = 0; t < n; t++) { s += (x[t]! - mean) * cur; const next = k * cur - prev; prev = cur; cur = next }
    sum += s * s * 2 / n
  }
  return { variance: sum / df, df }
}

export interface Evidence {
  /** Standard errors above zero, as an equally surprising normal z. */
  z: number
  /** The two versions `z` is the lower of. */
  zPlain: number; zLinked: number
  /** How much days that move together widen the error. 1 = not at all. */
  inflation: number
  /** Raw ratio and degrees of freedom behind `zLinked`. Neither moves when a constant is added to every result. */
  link: { ratio: number; df: number }
}
/**
 * Two ways to judge the same average: one treats periods as separate (skew-adjusted, Student t),
 * one allows for runs of related periods. We keep the less flattering one.
 */
export function evidence(x: ArrayLike<number>, m = moments(x)): Evidence {
  if (m.n < 3 || m.sharpe === 0) return { z: 0, zPlain: 0, zLinked: 0, inflation: 1, link: { ratio: 1, df: Math.max(1, m.n - 1) } }
  const lr = longRun(x, m.mean), link = { ratio: Math.max(1e-6, Math.sqrt(lr.variance) / m.sd), df: lr.df }
  return { ...strength(m, link), inflation: Math.max(1, link.ratio), link }
}
/** The same record with a different average: how many standard errors above zero would it be? Always rises with the Sharpe. */
export function strength(m: Shape & { n: number }, link: { ratio: number; df: number }): { z: number; zPlain: number; zLinked: number } {
  // Past 2 / skew the skew adjustment starts to punish higher profit, so it stops there.
  const s = m.skew > 0 ? Math.min(m.sharpe, 2 / m.skew) : m.sharpe
  const t = s * Math.sqrt(m.n - 1) / Math.sqrt(shapeFactor({ ...m, sharpe: s }))
  const plain = Math.min(Math.abs(t), Math.abs(m.sharpe) * Math.sqrt(m.n)) * Math.sign(t)
  const zPlain = zFromT(plain, m.n - 1), zLinked = zFromT(plain / link.ratio, link.df)
  return { z: Math.min(zPlain, zLinked), zPlain, zLinked }
}

export function autocorrelation(x: ArrayLike<number>, lag: number, m = moments(x)): number {
  let num = 0, den = 0
  for (let i = 0; i < m.n; i++) { den += (x[i]! - m.mean) ** 2; if (i >= lag) num += (x[i]! - m.mean) * (x[i - lag]! - m.mean) }
  return den ? num / den : 0
}
