import { normals, type Rng } from './random'

/** Kinds of made-up market behaviour. Every one is scaled to mean 0 and spread 1 before an edge is added. */
export type World = 'calm' | 'fat' | 'crash' | 'linked' | 'cluster' | 'rough' | 'regime'
export const WORLDS: Record<World, string> = {
  calm: 'Plain bell curve', fat: 'Fat tails', crash: 'Small wins, rare crashes', linked: 'Each day leans on the last (0.2)', cluster: 'Quiet and wild spells', rough: 'Fat tails and wild spells together', regime: 'Long good and bad spells',
}

export function noise(world: World, n: number, r: Rng, z = normals(r)): Float64Array {
  const out = new Float64Array(n)
  // Student t with 4 degrees of freedom, scaled to spread 1.
// A chi-square with 4 degrees of freedom is -2 ln(u1 u2), so this needs one log.
  const t4 = () => z() / Math.sqrt(-Math.log((1 - r()) * (1 - r())) / 2) / Math.SQRT2
  if (world === 'calm') for (let i = 0; i < n; i++) out[i] = z()
  else if (world === 'fat') for (let i = 0; i < n; i++) out[i] = t4()
  else if (world === 'crash') {
    // 2% of days fall by 6 units on average; the rest drift up to make up for it.
    const p = 0.02, drop = 6, m = -p * drop, sd = Math.sqrt(1 - p + p * 4 + p * (1 - p) * drop * drop)
    for (let i = 0; i < n; i++) out[i] = ((r() < p ? -drop + 2 * z() : z()) - m) / sd
  } else if (world === 'linked') {
    const a = 0.2; let x = z()
    for (let i = 0; i < n; i++) { out[i] = x; x = a * x + Math.sqrt(1 - a * a) * z() }
  } else if (world === 'regime') {
    // Calm spells that drift up and stressed ones that drift down, lasting about 100 and 33 days. Averages to zero.
    const sd = Math.sqrt(0.75 * (0.7 ** 2 + 0.08 ** 2) + 0.25 * (1.5 ** 2 + 0.24 ** 2)); let bad = r() < 0.25
    for (let i = 0; i < n; i++) { out[i] = (bad ? -0.24 + 1.5 * z() : 0.08 + 0.7 * z()) / sd; if (r() < (bad ? 0.03 : 0.01)) bad = !bad }
  } else {
    // GARCH(1,1). Each path is rescaled to spread 1, so a stated Sharpe is the one the path really has.
    const a = 0.09, b = 0.9, shock = world === 'rough' ? t4 : z; let v = 1
    for (let i = -200; i < n; i++) { const e = Math.sqrt(v) * shock(); if (i >= 0) out[i] = e; v = Math.min(60, 1 - a - b + a * e * e + b * v) }
    let sq = 0; for (const x of out) sq += x * x
    const sd = Math.sqrt(sq / n); for (let i = 0; i < n; i++) out[i]! /= sd
  }
  return out
}

/** Daily returns with a true yearly Sharpe of `edge`. */
export function track(world: World, n: number, edge: number, r: Rng, z?: Rng): Float64Array {
  const x = noise(world, n, r, z), m = edge / Math.sqrt(252)
  for (let i = 0; i < n; i++) x[i]! += m
  return x
}
