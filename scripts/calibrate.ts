/**
 * Measures how often the verdict is wrong, on made-up strategies where the truth is known.
 * `npm run calibrate` runs every cell in parallel and rewrites src/data/calibration.json.
 */
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { rule, type Verdict } from '../src/engine/analyze'
import { DEFAULTS, separateTries } from '../src/engine/luck'
import { normals, rng, type Rng } from '../src/engine/random'
import { pbo, spa } from '../src/engine/selection'
import { noise, track, WORLDS, type World } from '../src/engine/simulate'
import { evidence, moments } from '../src/engine/stats'

type Job =
  | { kind: 'daily'; world: World; edge: number; years: number; tried: number; runs: number; days?: number }
  | { kind: 'slow'; per: number; edge: number; years: number; runs: number }
  | { kind: 'similar'; edge: number; years: number; tried: number; runs: number; told: boolean }
  | { kind: 'trades'; world: World; edge: number; trades: number; runs: number }
  | { kind: 'held'; edge: number; years: number; heldYears: number; tried: number; runs: number }
  | { kind: 'mix'; share: number; runs: number }
  | { kind: 'upload'; edge: number; years: number; versions: number; rho: number; runs: number }

const worlds = Object.keys(WORLDS) as World[]
const jobs: Job[] = [
  ...worlds.flatMap(world => [[1, 40000], [20, 8000], [200, world === 'regime' ? 6000 : 2000]].map(([tried, runs]) => ({ kind: 'daily' as const, world, edge: 0, years: 5, tried: tried!, runs: runs! }))),
  ...[1, 3, 10].flatMap(years => [[1, 40000], [200, 2000]].map(([tried, runs]) => ({ kind: 'daily' as const, world: 'rough' as const, edge: 0, years, tried: tried!, runs: runs! }))),
  { kind: 'daily', world: 'rough', edge: 0, years: 0.25, tried: 1, runs: 40000, days: 63 },
  ...[0.5, 1, 2, 3].flatMap(edge => [1, 3, 5, 10].map(years => ({ kind: 'daily' as const, world: 'rough' as const, edge, years, tried: 1, runs: 4000 }))),
  ...[1, 2, 3].flatMap(edge => [3, 5, 10].map(years => ({ kind: 'daily' as const, world: 'rough' as const, edge, years, tried: 100, runs: 1500 }))),
  ...worlds.map(world => ({ kind: 'daily' as const, world, edge: 2, years: 5, tried: 1, runs: 4000 })),
  ...[52, 12].flatMap(per => [5, 10].flatMap(years => [[0, 40000], [2, 4000]].map(([edge, runs]) => ({ kind: 'slow' as const, per, edge: edge!, years, runs: runs! })))),
  ...[0, 2].flatMap(edge => [false, true].map(told => ({ kind: 'similar' as const, edge, years: 5, tried: 100, runs: 3000, told }))),
  ...(['fat', 'crash'] as const).flatMap(world => [40, 100, 300, 1000].flatMap(trades => [[0, 40000], [2, 4000]].map(([edge, runs]) => ({ kind: 'trades' as const, world, edge: edge!, trades, runs: runs! })))),
  ...[0, 1, 2].map(edge => ({ kind: 'held' as const, edge, years: 5, heldYears: 2, tried: 100, runs: 2000 })),
  ...[0.1, 0.02].flatMap(share => Array.from({ length: 6 }, () => ({ kind: 'mix' as const, share, runs: 5000 }))),
  ...[0, 2].flatMap(edge => [0, 0.8].map(rho => ({ kind: 'upload' as const, edge, years: 3, versions: 20, rho, runs: 400 }))),
]

const count = () => ({ real: 0, maybe: 0, luck: 0, thin: 0 }) as Record<Verdict, number>
/** Best of `tried` by plain Sharpe, the way people pick. Version 0 carries the edge, if there is one. */
function pick(make: (i: number) => Float64Array, tried: number) {
  let best = make(0), top = moments(best), which = 0
  for (let i = 1; i < tried; i++) { const x = make(i), m = moments(x); if (m.sharpe > top.sharpe) { best = x; top = m; which = i } }
  return { x: best, m: top, which }
}
const judge = (x: Float64Array, m: ReturnType<typeof moments>, years: number, tries: number, held?: { z: number; years: number }) => {
  const e = evidence(x, m)
  return { ...rule({ z: e.z, years }, held, x.length, m.mean > 0, tries, DEFAULTS), z: e.z }
}

function run(job: Job, seed: number) {
  const r: Rng = rng(seed), z = normals(r), said = count()
  let plain = 0, wrongPick = 0
  const base = () => ({ said, plain })
  if (job.kind === 'daily') {
    const n = job.days ?? Math.round(job.years * 252)
    for (let k = 0; k < job.runs; k++) {
      const p = pick(i => track(job.world, n, i ? 0 : job.edge, r, z), job.tried), v = judge(p.x, p.m, job.years, job.tried)
      said[v.verdict]++
      if (p.m.sharpe * Math.sqrt(n) > 1.96) plain++
      if (job.edge && p.which && v.verdict === 'real') wrongPick++
    }
    return { ...base(), wrongPick }
  }
  if (job.kind === 'slow') {
    // Weekly or monthly results instead of daily ones.
    const n = job.per * job.years
    for (let k = 0; k < job.runs; k++) {
      const x = noise('fat', n, r, z).map(v => v + job.edge / Math.sqrt(job.per)), m = moments(x)
      said[judge(x, m, job.years, 1).verdict]++
      if (m.sharpe * Math.sqrt(n) > 1.96) plain++
    }
    return base()
  }
  if (job.kind === 'similar') {
    const n = job.years * 252, rho = 0.8
    for (let k = 0; k < job.runs; k++) {
      const shared = noise('rough', n, r, z)
      const p = pick(() => { const own = noise('fat', n, r, z); return own.map((x, t) => Math.sqrt(1 - rho) * x + Math.sqrt(rho) * shared[t]! + job.edge / Math.sqrt(252)) }, job.tried)
      said[judge(p.x, p.m, job.years, separateTries(job.tried, job.told)).verdict]++
      if (p.m.sharpe * Math.sqrt(n) > 1.96) plain++
    }
    return base()
  }
  if (job.kind === 'trades') {
    const years = job.trades / 100
    for (let k = 0; k < job.runs; k++) {
      const x = noise(job.world, job.trades, r, z).map(v => v + job.edge / 10), m = moments(x)
      said[judge(x, m, years, 1).verdict]++
      if (m.sharpe * Math.sqrt(job.trades) > 1.96) plain++
    }
    return base()
  }
  if (job.kind === 'held') {
    const n = job.years * 252, h = job.heldYears * 252
    for (let k = 0; k < job.runs; k++) {
      const p = pick(i => track('rough', n, i ? 0 : job.edge, r, z), job.tried), later = track('rough', h, p.which ? 0 : job.edge, r, z)
      said[judge(p.x, p.m, job.years, job.tried, { z: evidence(later).z, years: job.heldYears }).verdict]++
    }
    return base()
  }
  if (job.kind === 'mix') {
    // Bins of the stated chance of luck, and how often it really was luck.
    const bins = Array.from({ length: 10 }, () => ({ n: 0, luck: 0, stated: 0 })), real = { n: 0, luck: 0, spells: 0 }
    for (let k = 0; k < job.runs; k++) {
      const years = [1, 2, 3, 5, 8, 10][Math.floor(r() * 6)]!, tried = [1, 1, 3, 10, 30, 100][Math.floor(r() * 6)]!, world = worlds[Math.floor(r() * worlds.length)]!
      const edge = r() < job.share ? Math.abs(z()) : 0
      const p = pick(i => track(world, years * 252, i ? 0 : edge, r, z), tried), v = judge(p.x, p.m, years, tried), isLuck = !edge || p.which > 0
      said[v.verdict]++
      const b = bins[Math.min(9, Math.floor(v.chance * 10))]!
      b.n++; b.stated += v.chance; if (isLuck) b.luck++
      if (v.verdict === 'real') { real.n++; if (isLuck) { real.luck++; if (world === 'regime') real.spells++ } }
    }
    return { ...base(), bins, real }
  }
  const n = job.years * 252, pbos: number[] = []
  let spaHits = 0
  for (let k = 0; k < job.runs; k++) {
    const shared = noise('rough', n, r, z)
    const cols = Array.from({ length: job.versions }, (_, i) => noise('fat', n, r, z).map((x, t) => Math.sqrt(1 - job.rho) * x + Math.sqrt(job.rho) * shared[t]! + (job.rho || !i ? job.edge / Math.sqrt(252) : 0)))
    const s = spa(cols, r, 300), zs = cols.map(c => evidence(c).z), b = zs.indexOf(Math.max(...zs))
    said[judge(cols[b]!, moments(cols[b]!), job.years, s.separate).verdict]++
    if (s.p < 0.05) spaHits++
    pbos.push(pbo(cols, 8).pbo)
  }
  return { ...base(), spaHits, pbo: pbos.reduce((a, b) => a + b, 0) / pbos.length }
}

const at = process.argv.indexOf('--cell')
if (at > 0) { const i = Number(process.argv[at + 1]); console.log('@@' + JSON.stringify(run(jobs[i]!, 1000 + i * 7919))) } else {
  // `npm run calibrate -- --only mix` redoes one kind and keeps the rest.
  const only = process.argv[process.argv.indexOf('--only') + 1], some = process.argv.includes('--only')
  const out: unknown[] = some ? JSON.parse(readFileSync('src/data/calibration.json', 'utf8')).cells : [], todo = jobs.map((_, i) => i).filter(i => !some || jobs[i]!.kind === only)
  // Slowest first, so the last core doesn't end up waiting on one long job.
  const cost = (j: Job) => j.runs * ('tried' in j ? j.tried : j.kind === 'mix' ? 24 : j.kind === 'upload' ? 400 : 1) * ('years' in j ? j.years : j.kind === 'trades' ? j.trades / 252 : 5)
  todo.sort((a, b) => cost(jobs[b]!) - cost(jobs[a]!))
  const started = Date.now()
  const lane = async () => {
    for (let i = todo.shift(); i !== undefined; i = todo.shift()) {
      const cell = i
      const text = await new Promise<string>((ok, no) => {
        const p = spawn(process.execPath, [process.argv[1]!, '--cell', String(cell)], { stdio: ['ignore', 'pipe', 'inherit'] })
        let s = ''; p.stdout.on('data', d => { s += d }); p.on('close', c => (c ? no(new Error(`cell ${cell} failed`)) : ok(s)))
      })
      out[cell] = { ...jobs[cell], ...JSON.parse(text.split('@@')[1]!) }
      console.log(`${out.filter(Boolean).length}/${jobs.length}`, JSON.stringify(out[cell]).slice(0, 260))
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 3) }, lane))
  writeFileSync('src/data/calibration.json', JSON.stringify({ cells: out }, null, 1) + '\n')
  console.log(`Done in ${Math.round((Date.now() - started) / 1000)}s`)
}
