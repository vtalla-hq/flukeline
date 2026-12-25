import { cdf, logUpper, pdf } from './math'
import { expectedMax, triesFor } from './stats'

export interface Assumptions {
  /** Share of ideas like this that have a real edge. */
  prior: number
  /** Versions tried. */
  tried: number
  /** True when the versions were small tweaks of one idea, so their results move together. */
  similar: boolean
  /** Typical size of a real edge: the scale of a half-normal on the yearly Sharpe. */
  edgeScale: number
}
export const DEFAULTS: Assumptions = { prior: 0.1, tried: 1, similar: false, edgeScale: 1 }

/** Assumed correlation between small tweaks of one idea. */
export const TWEAK_CORRELATION = 0.5
/** Versions that move together give luck fewer separate chances. Matches the expected best, not the crude average rule. */
export const separateTries = (tried: number, similar: boolean) =>
  similar && tried > 1 ? Math.min(tried, triesFor(Math.sqrt(1 - TWEAK_CORRELATION) * expectedMax(tried))) : Math.max(1, tried)

/** log of (chance of this z if there is a real edge) / (chance if there is none). */
export function logBayes(z: number, years: number, edgeScale: number): number {
  const t2 = edgeScale * edgeScale * years, s = Math.sqrt(1 + t2)
  return Math.log(2 / s) + z * z * t2 / (2 * (1 + t2)) + logUpper(-z * Math.sqrt(t2) / s)
}
/** Chance that a version with a real edge still scores below z. */
function belowIfReal(z: number, years: number, edgeScale: number): number {
  const t = edgeScale * Math.sqrt(years), steps = 200, h = 8 / steps
  let sum = 0
  for (let i = 0; i <= steps; i++) sum += (i === 0 || i === steps ? 1 : i % 2 ? 4 : 2) * cdf(z - t * i * h) * 2 * pdf(i * h)
  return sum * h / 3
}

export interface Track { z: number; years: number }
/**
 * Chance that the chosen version has no edge, given that it was the best of `tries`.
 * Assumes that when the idea is real, exactly one version carries the edge. RESEARCH.md has the derivation.
 * `held` is data nobody looked at while choosing. Both stretches share one true edge, so they are pooled.
 */
export function chanceOfLuck(track: Track, tries: number, prior: number, edgeScale: number, held?: Track): number {
  const { z, years } = track, n = Math.max(1, tries)
  const all = held ? years + held.years : years
  const pooled = held ? (z * Math.sqrt(years) + held.z * Math.sqrt(held.years)) / Math.sqrt(all) : z
  const below = cdf(z)
  const none = (1 - prior) * n * below + (n > 1 ? prior * (n - 1) * belowIfReal(z, years, edgeScale) : 0)
  const real = prior * below * Math.exp(Math.min(700, logBayes(pooled, all, edgeScale)))
  return none + real > 0 ? none / (none + real) : 1
}

const solved = new Map<string, number>()
/** Smallest z that brings the chance of luck down to `target`. Remembered, because the answer only depends on the inputs. */
export function zNeeded(years: number, tries: number, prior: number, edgeScale: number, target: number): number {
  const key = [years, tries, prior, edgeScale, target].join()
  const known = solved.get(key)
  if (known !== undefined) return known
  if (solved.size > 500) solved.clear()
  let lo = -2, hi = 40
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (chanceOfLuck({ z: m, years }, tries, prior, edgeScale) > target) lo = m; else hi = m }
  solved.set(key, hi)
  return hi
}
