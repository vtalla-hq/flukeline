import type { Parsed } from '../import/types'
import { byYear, concentration, halves, sharpeRange, warnings, type Concentration, type Halves, type Warning } from './checks'
import { chanceOfLuck, DEFAULTS, logBayes, separateTries, zNeeded, type Assumptions, type Track } from './luck'
import { NO_EXTRAS, prepare, prepareVariants, type Options, type Sample } from './prepare'
import { rng } from './random'
import { pbo, spa, type Pbo, type Spa } from './selection'
import { dsr, evidence, expectedMax, minTrackRecord, moments, psr, strength, type Evidence, type Moments } from './stats'

export type Verdict = 'real' | 'maybe' | 'luck' | 'thin'
export const REAL_AT = 0.1, LUCK_AT = 0.7, MIN_COUNT = 30, STRONG = 2

export interface Settings extends Assumptions, Options {
  costsIncluded: 'yes' | 'no' | 'unsure'
  /** Share of the record, from the end, that was kept back and checked once. 0 when nothing was. */
  held: number
}
export const SETTINGS: Settings = { ...DEFAULTS, ...NO_EXTRAS, costsIncluded: 'unsure', held: 0 }

export interface Ruling { verdict: Verdict; chance: number; why: 'no-profit' | 'few' | 'short' | 'below-line' | 'odds' | 'clear' }
/** The whole decision rule. The simulations in scripts/calibrate.ts test exactly this function. */
export function rule(chosen: Track, held: Track | undefined, count: number, profitable: boolean, tries: number, a: Pick<Assumptions, 'prior' | 'edgeScale'>): Ruling {
  const chance = chanceOfLuck(chosen, tries, a.prior, a.edgeScale, held)
  const say = (verdict: Verdict, why: Ruling['why']): Ruling => ({ verdict, chance, why })
  if (!profitable) return say('luck', 'no-profit')
  if (count < MIN_COUNT) return say('thin', 'few')
  if (chance <= REAL_AT) return say('real', 'clear')
  if (tries > 1 && chosen.z < expectedMax(tries) && (!held || held.z < 1)) return say('luck', 'below-line')
  const years = chosen.years + (held?.years ?? 0)
  // Even a strong strategy would usually fail on a record this short, so failing says little.
  // Judged as a first try, so that trying more versions can never improve the verdict.
  if (zNeeded(years, 1, a.prior, a.edgeScale, REAL_AT) > STRONG * Math.sqrt(years)) return say('thin', 'short')
  return chance > LUCK_AT ? say('luck', 'odds') : say('maybe', 'odds')
}

/** `bar` is Infinity when a short record leans so much on a few big wins that no Sharpe would do. */
/** Yearly Sharpe that no-edge versions would typically reach, and the one this record would need to look real. */
function lines(m: Moments, ev: Evidence, years: number, tries: number, a: Pick<Assumptions, 'prior' | 'edgeScale'>, held?: Track) {
  let need = zNeeded(years, tries, a.prior, a.edgeScale, REAL_AT)
  if (held) { let lo = -10, hi = 40; for (let i = 0; i < 24; i++) { const z = (lo + hi) / 2; if (chanceOfLuck({ z, years }, tries, a.prior, a.edgeScale, held) <= REAL_AT) hi = z; else lo = z } need = hi }
  // Both go through the same sums as the verdict, so the picture can't disagree with it.
  const yearly = Math.sqrt(m.n / years), sharpeFor = (z: number) => {
    if (z <= 0) return 0
    const ok = (s: number) => strength({ ...m, sharpe: s / yearly }, ev.link).z >= z
    let lo = 0, hi = 4; while (hi < 500 && !ok(hi)) hi *= 2
    if (!ok(hi)) return Infinity
    for (let i = 0; i < 24; i++) { const s = (lo + hi) / 2; if (ok(s)) hi = s; else lo = s }
    return hi
  }
  const top = expectedMax(tries), line = sharpeFor(top)
  return { luckLine: Number.isFinite(line) ? line : top * ev.inflation / Math.sqrt(years), bar: sharpeFor(need) }
}

export interface Analysis {
  verdict: Verdict; chance: number
  /** The chance without the kept-back data. Same as `chance` when there is none. */
  chanceAlone: number; why: Ruling['why']
  /** True when luck is ruled out but the result is too good to take at face value. */
  suspicious: boolean
  sample: Sample; moments: Moments; evidence: Evidence
  heldEvidence: (Evidence & { count: number; years: number; total: number }) | null
  /** Everything in yearly Sharpe units. */
  sharpe: number; sharpeRange: [number, number]; luckLine: number; bar: number
  tries: number
  /** Most versions tried for which the verdict would still be "looks real". 0 when it isn't even at one. */
  triesToFail: number
  /** Versions at which luck alone is expected to match this result. */
  triesToMatch: number
  /** Chance of luck if the versions were all different, and if they were small tweaks. */
  chanceRange: [number, number]
  yearsNeeded: number
  curve: { tried: number; chance: number; verdict: Verdict }[]
  priorCurve: { prior: number; chance: number }[]
  costs: { average: number; toZero: number; toLose: number | null; per: 'trade' | 'year' }
  concentration: Concentration; halves: Halves; years: { year: number; total: number; count: number }[]
  warnings: Warning[]
  maths: { psr: number; dsr: number | null; minTrack: number; bayes: number }
  variants: { names: string[]; sharpes: number[]; best: number; separate: number; pbo: Pbo | null; spa: Spa } | null
  settings: Settings
}

export const CURVE_AT = [1, 2, 3, 5, 7, 10, 15, 20, 30, 50, 70, 100, 150, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000]

function cut(s: Sample, from: number, to: number): Sample {
  const n = s.values.length, t = s.times, at = (i: number) => (i >= n ? 1 : t ? (t[i]! - t[0]!) / (t[n - 1]! - t[0]! || 1) : i / n)
  return { ...s, values: s.values.slice(from, to), times: t?.slice(from, to) ?? null, counts: s.counts.slice(from, to), years: Math.max(1 / 365.25, s.years * (at(to) - at(from))) }
}

export function analyze(parsed: Parsed, settings: Settings = SETTINGS): Analysis {
  const set = prepareVariants(parsed, settings)
  const all = set ? set.samples : [prepare(parsed, settings)]
  const total = all[0]!.values.length, heldCount = settings.held > 0 ? Math.min(total - 3, Math.max(3, Math.round(total * settings.held))) : 0, split = total - heldCount
  const chosenOf = (s: Sample) => (heldCount ? cut(s, 0, split) : s)

  let best = 0, variants: Analysis['variants'] = null, perVersion = 1
  if (set) {
    const parts = all.map(chosenOf), ms = parts.map(s => moments(s.values)), zs = parts.map((s, i) => (ms[i]!.sharpe ? evidence(s.values, ms[i]!).z : -Infinity))
    // A version that never trades says nothing, so it can't be the best one.
    best = Math.max(0, zs.indexOf(Math.max(...zs)))
    const columns = parts.map(s => Float64Array.from(s.values)), work = columns.length * split
    const test = spa(columns, rng(7), Math.max(200, Math.min(1000, Math.round(4e8 / work))))
    // An estimate, so it can land just above the number of columns.
    const separate = Math.min(columns.length, test.separate)
    const blocks = split >= 160 ? 16 : split >= 80 ? 10 : 0
    variants = { names: set.names, sharpes: ms.map(m => m.sharpe * Math.sqrt(split / parts[0]!.years)), best, separate, spa: test, pbo: blocks && columns.length >= 10 ? pbo(columns, blocks) : null }
    perVersion = separate / columns.length
  }
  const sample = all[best]!, chosen = chosenOf(sample), m = moments(chosen.values), whole = heldCount ? moments(sample.values) : m
  if (!(whole.sd > 1e-9 * Math.abs(whole.mean))) throw new Error('Every result is the same, so there is nothing to test. Check that the right column was picked.')
  const ev = evidence(chosen.values, m), track: Track = { z: ev.z, years: chosen.years }
  let heldEvidence: Analysis['heldEvidence'] = null, heldTrack: Track | undefined
  if (heldCount) {
    const h = cut(sample, split, total), hm = moments(h.values), he = evidence(h.values, hm)
    heldEvidence = { ...he, count: h.values.length, years: h.years, total: hm.mean * hm.n }; heldTrack = { z: he.z, years: h.years }
  }
  const triesAt = (tried: number, similar = settings.similar) => (variants ? Math.max(1, perVersion * tried) : separateTries(tried, similar))
  const tried = Math.max(settings.tried, variants?.names.length ?? 1), tries = triesAt(tried)
  const judge = (n: number) => rule(track, heldTrack, total, whole.mean > 0, n, settings)
  const ruling = judge(tries)

  const yearly = Math.sqrt(chosen.values.length / chosen.years)
  /** Largest number of versions tried for which `ok` holds, given that it holds at one. */
  const matching = (ok: (tried: number) => boolean) => { let lo = 0, hi = 30; for (let i = 0; i < 40; i++) { const x = (lo + hi) / 2; if (ok(Math.exp(x))) lo = x; else hi = x } return Math.floor(Math.exp(lo) + 1e-6) }
  let triesToFail = 0
  if (judge(triesAt(1)).verdict === 'real') triesToFail = matching(n => judge(triesAt(n)).verdict === 'real')

  // Same yearly Sharpe, longer record.
  let yearsNeeded = Infinity
  const overall = heldTrack ? { z: (ev.z * Math.sqrt(track.years) + heldTrack.z * Math.sqrt(heldTrack.years)) / Math.sqrt(track.years + heldTrack.years), years: track.years + heldTrack.years } : track
  const enough = (y: number) => chanceOfLuck({ z: overall.z * Math.sqrt(y / overall.years), years: y }, tries, settings.prior, settings.edgeScale) <= REAL_AT
  if (overall.z > 0) for (let y = 0.25; y <= 200; y *= 1.03) if (enough(y)) { let lo = y / 1.03, hi = y; for (let i = 0; i < 12; i++) { const x = (lo + hi) / 2; if (enough(x)) hi = x; else lo = x } yearsNeeded = hi; break }
  // Never less than it takes to collect enough results to judge at all.
  yearsNeeded = Math.max(yearsNeeded, MIN_COUNT * sample.years / total)
  if (ruling.verdict === 'real') yearsNeeded = Math.min(yearsNeeded, overall.years)

  const items = sample.trades ?? sample.values, average = items.reduce((a, b) => a + b, 0) / items.length
  const per = sample.trades ? 'trade' as const : 'year' as const, toZero = Math.max(0, per === 'trade' ? average : average * items.length / sample.years)
  let toLose: number | null = null
  if (ruling.verdict === 'real') {
    const still = (cost: number) => {
      const o = per === 'trade' ? { ...settings, costPerTrade: settings.costPerTrade + cost } : { ...settings, costPerYear: settings.costPerYear + cost }
      const s = set ? prepareVariants(parsed, o)!.samples[best]! : prepare(parsed, o), a = chosenOf(s), h = heldCount ? cut(s, split, total) : null
      return rule({ z: evidence(a.values).z, years: a.years }, h ? { z: evidence(h.values).z, years: h.years } : undefined, total, moments(s.values).mean > 0, tries, settings).verdict === 'real'
    }
    let lo = 0, hi = toZero; for (let i = 0; i < 14; i++) { const x = (lo + hi) / 2; if (still(x)) lo = x; else hi = x } toLose = lo
  }

  const sharpe = m.sharpe * yearly, range = sharpeRange(chosen), warn = warnings(sample, whole, range[0])
  return {
    ...ruling, chanceAlone: chanceOfLuck(track, tries, settings.prior, settings.edgeScale), suspicious: ruling.verdict === 'real' && warn.some(w => w.serious),
    sample, moments: m, evidence: ev, heldEvidence,
    sharpe, sharpeRange: range, ...lines(m, ev, chosen.years, tries, settings, heldTrack),
    tries, triesToFail, triesToMatch: matching(n => expectedMax(triesAt(n)) < ev.z),
    chanceRange: [judge(triesAt(tried, true)).chance, judge(triesAt(tried, false)).chance],
    yearsNeeded,
    curve: CURVE_AT.map(tried => { const r = judge(triesAt(tried)); return { tried, chance: r.chance, verdict: r.verdict } }),
    priorCurve: [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5].map(prior => ({ prior, chance: chanceOfLuck(track, tries, prior, settings.edgeScale, heldTrack) })),
    costs: { average, toZero, toLose, per },
    concentration: concentration(sample), halves: halves(sample), years: byYear(sample), warnings: warn,
    maths: { psr: psr(m), dsr: tries > 1 ? dsr(m, tries, 1 / m.n) : null, minTrack: minTrackRecord(m), bayes: Math.exp(Math.min(700, logBayes(ev.z, chosen.years, settings.edgeScale))) },
    variants, settings,
  }
}

/** Quick re-run of the decision for new assumptions, light enough for a slider. */
export function rejudge(a: Analysis, s: Pick<Settings, 'tried' | 'similar' | 'prior' | 'edgeScale'>): Ruling & { tries: number; luckLine: number; bar: number; chanceAlone: number } {
  const tries = a.variants ? Math.max(1, a.variants.separate / a.variants.names.length * Math.max(s.tried, a.variants.names.length)) : separateTries(s.tried, s.similar)
  const years = a.sample.years - (a.heldEvidence?.years ?? 0)
  const held = a.heldEvidence ? { z: a.heldEvidence.z, years: a.heldEvidence.years } : undefined
  const profit = a.sample.values.reduce((x, y) => x + y, 0) > 0
  return { ...rule({ z: a.evidence.z, years }, held, a.sample.values.length, profit, tries, s), tries, chanceAlone: chanceOfLuck({ z: a.evidence.z, years }, tries, s.prior, s.edgeScale), ...lines(a.moments, a.evidence, years, tries, s, held) }
}
