interface Mix { kind: string; share?: number; runs: number; bins?: { n: number; luck: number; stated: number }[]; real?: { n: number; luck: number; spells: number } }
/** Adds up the mixed-population runs: how often the stated chance of luck came true. */
export function mixture(cells: Mix[], share: number) {
  const bins = Array.from({ length: 10 }, () => ({ n: 0, luck: 0, stated: 0 })); let runs = 0, real = 0, luck = 0, spells = 0
  for (const c of cells) if (c.kind === 'mix' && c.share === share) {
    runs += c.runs; real += c.real!.n; luck += c.real!.luck; spells += c.real!.spells
    c.bins!.forEach((b, i) => { bins[i]!.n += b.n; bins[i]!.luck += b.luck; bins[i]!.stated += b.stated })
  }
  const sum = (from: number, to: number) => { const b = bins.slice(from, to).reduce((x, y) => ({ n: x.n + y.n, luck: x.luck + y.luck, stated: x.stated + y.stated }), { n: 0, luck: 0, stated: 0 }); return { n: b.n, stated: b.n ? b.stated / b.n : 0, actual: b.n ? b.luck / b.n : 0 } }
  return { runs, real, luck, spells, middle: sum(1, 7), bins: ([[0, 1], [1, 4], [4, 7], [7, 9], [9, 10]] as const).map(([a, b]) => sum(a, b)) }
}
