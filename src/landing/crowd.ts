import { normals, rng } from '../engine/random'

export const CROWD = 1000, DAYS = 252, POINTS = 85
/** Yearly spread of every made-up strategy: 15%, about the same as a stock index. */
const SPREAD = 0.15

export interface Crowd {
  /** Growth so far, `POINTS` per strategy, sorted from worst first year to best. */
  first: Float32Array
  /** The same strategies in the same order, on new data, starting again from zero. */
  second: Float32Array
  winner: { first: number; second: number; sharpe: number }
}
/** 1,000 strategies that trade at random. None has an edge, in either year. */
export function makeCrowd(seed: number): Crowd {
  const z = normals(rng(seed)), sd = SPREAD / Math.sqrt(DAYS)
  const year = () => {
    const path = new Float32Array(POINTS)
    let log = 0, sum = 0, sq = 0
    for (let d = 1; d <= DAYS; d++) {
      const r = sd * z(); log += Math.log1p(r); sum += r; sq += r * r
      // One point every three days.
      if (d % 3 === 0) path[d / 3] = Math.expm1(log)
    }
    const mean = sum / DAYS
    return { path, sharpe: mean / Math.sqrt(sq / DAYS - mean * mean) * Math.sqrt(DAYS) }
  }
  const all = Array.from({ length: CROWD }, () => ({ a: year(), b: year() })).sort((p, q) => p.a.path[POINTS - 1]! - q.a.path[POINTS - 1]!)
  const first = new Float32Array(CROWD * POINTS), second = new Float32Array(CROWD * POINTS)
  all.forEach((s, i) => { first.set(s.a.path, i * POINTS); second.set(s.b.path, i * POINTS) })
  const top = all[CROWD - 1]!
  return { first, second, winner: { first: top.a.path[POINTS - 1]!, second: top.b.path[POINTS - 1]!, sharpe: top.a.sharpe } }
}
