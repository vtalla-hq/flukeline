import type { ReactNode } from 'react'
import data from '../data/calibration.json'
import { WORLDS, type World } from '../engine/simulate'
import { count, percent } from '../app/words'
import { mixture } from '../data/cells'
import './method.css'

type Cell = { kind: string; per?: number; world?: World; edge?: number; years?: number; tried?: number; trades?: number; heldYears?: number; told?: boolean; versions?: number; rho?: number; runs: number; said: Record<'real' | 'maybe' | 'luck' | 'thin', number>; plain: number; pbo?: number }
const cells = data.cells as unknown as Cell[], find = (q: Partial<Cell>) => cells.find(c => Object.entries(q).every(([k, v]) => c[k as keyof Cell] === v))
const rate = (n: number, of: number) => (n === 0 ? `0 of ${count(of)}` : n / of < 0.01 ? percent(n / of, 2) : percent(n / of))
const real = (c: Cell | undefined) => (c ? rate(c.said.real, c.runs) : '')

const Table = ({ label, head, rows }: { label: string; head: string[]; rows: (string | number)[][] }) => (
  <div className="scroll" tabIndex={0} role="group" aria-label={label}><table className="num"><caption>{label}</caption><thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={String(r[0])}>{r.map((c, i) => (i ? <td key={i}>{c}</td> : <th key={i} scope="row">{c}</th>))}</tr>)}</tbody></table></div>
)
const A = ({ to, children }: { to: string; children: ReactNode }) => <a href={to} target="_blank" rel="noreferrer">{children}</a>

export function Method() {
  const mix = mixture(cells as never, 0.1), harsh = mixture(cells as never, 0.02)
  return (
    <main className="wrap method">
      <header className="stack"><h1>How it works, and where it fails</h1><p className="lead">Flukeline asks one thing: is this result better than what luck would have handed you, given how hard you searched?</p></header>

      <section><h2>The idea</h2><div>
        <p>Flip enough coins and one of them comes up heads ten times in a row. Test enough strategies and one of them looks brilliant. The more you try, the better the luckiest one looks. We call that height the luck line, and it's the water on the verdict page.</p>
        <p>First we work out how many standard errors your average result is above zero. We do it two ways, one that allows for lopsided and fat-tailed results and one that allows for days that move together, and keep the lower answer.</p>
        <p>Then we compare two stories. In one, none of your versions has an edge and you're looking at the luckiest. In the other, one of them has a real edge. How well each story fits your result, and how common real edges are to begin with, gives the chance of luck.</p>
      </div></section>

      <section><h2>The part that is a judgement</h2><div>
        <p>A p-value isn't the chance your result is luck. Neither is a Deflated Sharpe. They say how often luck alone would do this well. To turn that into a chance of luck, you have to guess how many ideas work in the first place.</p>
        <p>We start at 1 in 10. That's a judgement, not a measurement. Studies of published stock market findings would allow more. Studies of day traders would allow far less. You can change it on the verdict page, and it always appears next to the number.</p>
        <p>We also assume that if an idea works, one of its versions carries the edge, and that real edges are modest, with a typical yearly Sharpe around 0.7. The first is cautious. The second is generous.</p>
      </div></section>

      <section><h2>What each verdict means</h2><div>
        <dl className="means"><div><dt>Looks real</dt><dd>The chance of luck is 10% or less.</dd></div><div><dt>Could easily be luck</dt><dd>Between 10% and 70%. The evidence is mixed.</dd></div><div><dt>Probably luck</dt><dd>Over 70%. Also anything below the luck line, unless it did well on data you kept back.</dd></div><div><dt>Not enough data</dt><dd>Fewer than 30 results, or a record so short that even a strong strategy (Sharpe 2) would usually fail.</dd></div><div><dt>No profit to explain</dt><dd>It loses money, so there's nothing to test.</dd></div></dl>
        <p>They're checked in this order: no profit, under 30 results, looks real, below the luck line, too short, then the percentage. So a short record can say "not enough data" next to a high chance of luck.</p>
      </div></section>

      <section><h2>How often it's wrong</h2><div>
        <p>We ran it on made-up strategies where we knew the truth. All of this is simulated, so treat it as a best case. Unless it says otherwise, these are daily results.</p>
        <Table label="Strategies with no edge, five years: how often it says looks real" head={['Kind of market', 'First try', 'Best of 20', 'Best of 200', 'Usual t > 2 test, best of 200']} rows={(Object.keys(WORLDS) as World[]).map(w => [WORLDS[w], ...[1, 20, 200].map(tried => real(find({ kind: 'daily', world: w, edge: 0, years: 5, tried }))), (c => (c ? rate(c.plain, c.runs) : ''))(find({ kind: 'daily', world: w, edge: 0, years: 5, tried: 200 }))])} />
        <Table label="Real edges on a first try: how often it says looks real" head={['True yearly Sharpe', '1 year', '3 years', '5 years', '10 years']} rows={[0.5, 1, 2, 3].map(edge => [edge, ...[1, 3, 5, 10].map(years => real(find({ kind: 'daily', world: 'rough', edge, years, tried: 1 })))])} />
        <Table label="Weekly and monthly results, first try: how often it says looks real" head={['Results', 'No edge, 5 years', 'Sharpe 2, 5 years', 'No edge, 10 years', 'Sharpe 2, 10 years']} rows={([[52, 'Weekly'], [12, 'Monthly']] as const).map(([per, name]) => [name, ...[[0, 5], [2, 5], [0, 10], [2, 10]].map(([edge, years]) => real(find({ kind: 'slow', per, edge, years })))])} />
        <Table label="Real edges hidden among 100 versions: how often it says looks real" head={['True yearly Sharpe', '3 years', '5 years', '10 years']} rows={[1, 2, 3].map(edge => [edge, ...[3, 5, 10].map(years => real(find({ kind: 'daily', world: 'rough', edge, years, tried: 100 })))])} />
        <Table label="Trade lists, 100 trades a year, true yearly Sharpe of 2: how often it says looks real" head={['Kind of trades', '40', '100', '300', '1,000']} rows={(['fat', 'crash'] as const).map(w => [WORLDS[w], ...[40, 100, 300, 1000].map(trades => real(find({ kind: 'trades', world: w, edge: 2, trades })))])} />
        <h3>Does the percentage mean what it says?</h3>
        <p>We made {count(mix.runs)} searches where 1 in 10 ideas really worked, with 1 to 100 versions each. When it said "looks real", it was luck {count(mix.luck)} time{mix.luck === 1 ? '' : 's'} out of {count(mix.real)}. {count(mix.spells)} of those mistakes came from the market with long good and bad spells.</p>
        <Table label="Stated chance of luck against how often it was luck" head={['It said', 'It was luck', 'Cases']} rows={mix.bins.map(b => [percent(b.stated), percent(b.actual), count(b.n)])} />
        <p>If only 2 in 100 ideas worked and you left the setting at 10, it would be far too kind. {count(harsh.luck)} of {count(harsh.real)} "looks real" verdicts were luck, and results given about {percent(harsh.middle.stated)} were luck {percent(harsh.middle.actual)} of the time. If you think your odds are worse than 1 in 10, change the setting.</p>
      </div></section>

      <section><h2>Where it does badly</h2><div>
        <ul className="bad">
          <li><b>It misses modest edges.</b> A true Sharpe of 1 over five years is recognised only {real(find({ kind: 'daily', world: 'rough', edge: 1, years: 5, tried: 1 }))} of the time, and called "probably luck" {rate(find({ kind: 'daily', world: 'rough', edge: 1, years: 5, tried: 1 })!.said.luck, 4000)} of the time.</li>
          <li><b>Long good and bad spells fool it.</b> When a market drifts one way for weeks or months, luck looks like skill. With no edge at all, those strategies got "looks real" {real(find({ kind: 'daily', world: 'regime', edge: 0, years: 5, tried: 1 }))} of the time on a first try, and {real(find({ kind: 'daily', world: 'regime', edge: 0, years: 5, tried: 200 }))} as the best of 200.</li>
          <li><b>It can't see mistakes.</b> A rule that peeks at future prices gives a huge, steady profit that isn't luck. We flag results that look too good, but a results file can't prove a peek.</li>
          <li><b>It believes your count.</b> Say 1 when you tried 500 and it will be fooled. So will you.</li>
          <li><b>It judges the past.</b> Real edges fade. A good verdict says nothing about next year.</li>
          <li><b>It tests against zero.</b> A strategy that simply owned a rising market will look good unless you enter what holding would have made.</li>
          <li><b>Without dates, length is a guess.</b> Add dates if you can.</li>
        </ul>
      </div></section>

      <section><h2>Extra tests for several versions</h2><div>
        <p>One set of returns can't tell you whether your search was overfitted. That needs the results of every version. If you upload them side by side, we add two tests: how often the best version on one half is no better than the middle of the pack on the other (the probability of backtest overfitting), and Hansen's test of whether the best one beats the whole search.</p>
      </div></section>

      <section><h2>Sources</h2><div>
        <ul className="sources">
          <li><A to="https://www.davidhbailey.com/dhbpapers/sharpe-frontier.pdf">Bailey and López de Prado, 2012</A>. Skew-adjusted Sharpe and minimum track record.</li>
          <li><A to="https://www.davidhbailey.com/dhbpapers/deflated-sharpe.pdf">Bailey and López de Prado, 2014</A>. Deflated Sharpe and the expected best of many tries.</li>
          <li><A to="https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf">Bailey, Borwein, López de Prado and Zhu</A>. Probability of backtest overfitting.</li>
          <li><A to="https://cdr.lib.unc.edu/downloads/zp38wf793">Hansen, 2005</A>. The test for superior predictive ability.</li>
          <li><A to="https://discovery.ucl.ac.uk/id/eprint/10160486/1/har_JBES_v8.pdf">Lazarus, Lewis, Stock and Watson, 2018</A>. Errors when days are related.</li>
          <li><A to="https://bashtage.github.io/kevinsheppard.com/files/teaching/mfe/advanced-econometrics/Pattonpolitiswhite.pdf">Patton, Politis and White, 2009</A>. Block length for the bootstrap.</li>
          <li><A to="https://people.duke.edu/~charvey/Research/Published_Papers/P118_and_the_cross.PDF">Harvey, Liu and Zhu, 2016</A>. How many published findings hold up, and how big real ones are.</li>
          <li><A to="https://faculty.haas.berkeley.edu/odean/papers/Day%20Traders/Day%20Trading%20Skill%20110523.pdf">Barber, Lee, Liu and Odean, 2011 draft</A>. How few day traders keep making money.</li>
        </ul>
        <p>The luck model on top of these is ours. It hasn't been peer reviewed.</p>
      </div></section>
    </main>
  )
}
