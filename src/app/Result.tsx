import { domAnimation, LazyMotion, MotionConfig } from 'motion/react'
import * as m from 'motion/react-m'
import { lazy, Suspense, useEffect, useState } from 'react'
import { LUCK_AT, MIN_COUNT, REAL_AT, STRONG, type Analysis } from '../engine/analyze'
import type { Status } from '../engine/checks'
import { TWEAK_CORRELATION } from '../engine/luck'
import { Tide } from '../three/Tide'
import { Bars, FlipChart, LineChart, Note } from '../ui/charts'
import { Pick, TriesSlider } from './Questions'
import { SAMPLES } from '../data/samples'
import { change, openSample, refresh, useStore } from './store'
import { chanceText, count, day, headline, length, money, nextSteps, percent, gain, reasons, searching, sharpe, summary, takenOff } from './words'

const Share = lazy(() => import('./Share').then(m => ({ default: m.Share })))
const STATUS: Record<Status, string> = { good: 'Fine', careful: 'Careful', bad: 'Problem', info: 'Note' }

function Row({ status, title, say, children, more }: { status: Status; title: string; say: string; children?: React.ReactNode; more?: string }) {
  return <li className="check-row"><div className="check-say"><p className="status" data-s={status}><Mark s={status} />{STATUS[status]}</p><h3>{title}</h3><p>{say}</p></div>{children && (more ? <details className="more"><summary>{more}</summary>{children}</details> : <div className="check-show">{children}</div>)}</li>
}
/** A different shape for each status, so it never rests on colour. */
const Mark = ({ s }: { s: Status }) => <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{s === 'good' ? <path d="M2 8.500l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.500" /> : s === 'bad' ? <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2.500" /> : s === 'careful' ? <path d="M8 1.500L15 14H1Z" fill="none" stroke="currentColor" strokeWidth="2" /> : <circle cx="8" cy="8" r="5.500" fill="none" stroke="currentColor" strokeWidth="2" />}</svg>

function Costs({ a, currency }: { a: Analysis; currency: string | null }) {
  const { settings } = useStore(), trade = a.costs.per === 'trade', cash = trade && a.sample.tradeUnit === 'money'
  const show = (x: number) => (cash ? money(x, currency) : percent(x, 2)), [start] = useState(a.costs.toZero || 0)
  const now = trade ? settings.costPerTrade : settings.costPerYear, max = (start + now) || 1, each = trade ? 'a trade' : 'a year'
  const status: Status = a.costs.toZero <= 0 ? 'bad' : settings.costsIncluded === 'yes' ? 'good' : 'careful'
  return (
    <Row status={status} title="Would it survive higher costs?"
      say={a.costs.toZero <= 0 ? 'There is no profit left to pay costs with.' : `Another ${show(a.costs.toZero)} ${each} would wipe out the profit.${a.costs.toLose !== null ? ` Another ${show(a.costs.toLose)} would be enough to lose the "looks real".` : ''}${settings.costsIncluded === 'yes' ? '' : ' Compare that with your commission, spread and slippage.'}`}>
      <label className="field"><span>Take off an extra <span className="num">{show(now)}</span> {each}</span>
        <input type="range" min={0} max={100} value={Math.round(now / max * 100)} aria-valuetext={`${show(now)} ${each}`} onChange={e => { const v = Number(e.target.value) / 100 * max; change(trade ? { costPerTrade: v } : { costPerYear: v }) }} /></label>
      <Note>The whole verdict updates as you move this.</Note>
    </Row>
  )
}

function Checks({ a, currency }: { a: Analysis; currency: string | null }) {
  const c = a.concentration, h = a.halves, sum = (x: number) => (a.sample.unit === 'money' ? money(x, currency) : `${x >= 0 ? '+' : ''}${percent(x, 1)}`)
  const best = c.toErase === 1 ? `single best ${c.what.slice(0, -1)}` : `best ${count(c.toErase)} ${c.what}`, thinRecord = a.maths.minTrack
  return (
    <ul className="checks">
      <Costs a={a} currency={currency} />
      {c.toErase > 0 && <Row status={c.status} title={`Does it hang on a few ${c.what}?`} say={`The ${best} out of ${count(c.count)} add${c.toErase === 1 ? 's' : ''} up to the whole profit. ${c.status === 'info' ? 'The average profit is small next to the swings, so a few results will always make up most of it.' : c.status === 'good' ? `That's about normal for a strategy like this, where ${count(c.usualToErase)} would be typical.` : `An evenly spread strategy with the same average would need about ${count(c.usualToErase)}.`}`}>
        <Bars label="Results it takes to make the whole profit" format={v => `${count(v)}`} rows={[{ name: 'Yours', value: c.toErase, one: true }, { name: 'Evenly spread', value: c.usualToErase }]} />
      </Row>}
      <Row status={h.status} title="Does it hold up in each half?" say={h.first.mean <= 0 && h.second.mean <= 0 ? 'Both halves lost money.' : h.status === 'bad' ? 'It made money in the first half and lost it in the second. That is a common sign of a rule fitted to old data.' : h.first.mean <= 0 ? 'The first half lost money. All of the profit is recent.' : h.second.mean <= 0 ? 'The second half lost money, though not by more than ordinary luck would explain.' : h.status === 'careful' ? 'Both halves made money, but one did far better than the other.' : 'Both halves made money, and the gap between them is ordinary.'}>
        <Bars label="Yearly Sharpe in each half" format={sharpe} rows={[{ name: `First half${h.first.to ? `, to ${new Date(h.first.to).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short' })}` : ''}`, value: h.first.sharpe, one: true }, { name: 'Second half', value: h.second.sharpe, one: true }]} />
        <Note>Yearly Sharpe in each half.</Note>
        {a.years.length > 2 && <details className="more"><summary>See every year</summary><Bars label="Total result by year" format={sum} rows={a.years.map(y => ({ name: String(y.year), value: y.total, one: true }))} /></details>}
      </Row>
      <Row status={a.verdict === 'real' ? 'good' : 'info'} title="How long would be long enough?" say={a.why === 'no-profit' ? "No length of record would help a strategy that isn't making money." : a.verdict === 'real' ? `You have ${length(a.sample.years)}. At this pace, about ${length(a.yearsNeeded)} would have been enough.` : `You have ${length(a.sample.years)}. If it kept going exactly like this, it would need about ${a.yearsNeeded > 60 ? 'more than a lifetime' : length(a.yearsNeeded)}.`}>
        <Note>{Number.isFinite(thinRecord) ? `Ignoring how many versions you tried, the textbook minimum is ${count(Math.ceil(thinRecord))} ${a.sample.trades ? a.sample.dated ? 'days with trades' : 'trades' : a.sample.every === 'day' ? 'days' : `${a.sample.every}s`}.` : ''}{a.sample.dated ? '' : ' There are no dates in the file, so lengths are estimates.'}</Note>
      </Row>
      {a.warnings.length ? a.warnings.map(w => <Row key={w.id} status={w.serious ? 'bad' : 'careful'} title={w.title} say={w.detail} />)
        : <Row status="good" title="Any signs of bad data or look-ahead?" say="Nothing stands out: no strange jumps, repeats, gaps or impossibly smooth stretches. That isn't proof. A results file can't show whether a rule peeked at the future." />}
      {a.variants && <Versions a={a} />}
    </ul>
  )
}

function Versions({ a }: { a: Analysis }) {
  const v = a.variants!, order = v.sharpes.map((s, i) => ({ s, i })).sort((x, y) => y.s - x.s), shown = order.length > 7 ? [...order.slice(0, 5), order[order.length - 1]!] : order
  return <>
    {v.pbo && <Row status={v.pbo.pbo > 0.4 ? 'bad' : v.pbo.pbo > 0.2 ? 'careful' : 'good'} title="Does picking the best version work?" say={`We split the record ${count(v.pbo.splits)} ways. In ${percent(v.pbo.pbo)} of them, the version that looked best on one half was no better than the middle of the pack on the other.`}><Note>This is the probability of backtest overfitting. Near 50% means picking the winner tells you nothing about which version is best. It can also be high when every version is equally good.</Note></Row>}
    <Row status={v.spa.p < 0.05 ? 'good' : v.spa.p < 0.2 ? 'careful' : 'bad'} title="Does the best version beat all that searching?" say={`If none of your ${count(v.names.length)} versions had an edge, the best would still look this good ${chanceText(v.spa.p)} of the time.`}>
      <Bars label="Yearly Sharpe of the best versions and the worst" format={sharpe} rows={shown.map(x => ({ name: v.names[x.i]!, value: x.s, one: x.i === v.best }))} />
      <Note>Yearly Sharpe{order.length > 7 ? ', top five and the worst' : ''}. {v.separate < v.names.length * 0.75 ? 'They move together, so they' : 'They mostly move on their own, so they'} count as about {count(v.separate)} separate tries.</Note>
    </Row>
  </>
}

function Maths({ a }: { a: Analysis }) {
  const m = a.moments, f = (x: number, d = 3) => (Number.isFinite(x) ? Math.abs(x) >= 1e5 ? x.toExponential(2) : x.toLocaleString('en-US', { maximumFractionDigits: d }).replace('-', '−') : 'none'), rows: [string, string, string][] = [
    ['Results judged', count(m.n), a.heldEvidence ? `Plus ${count(a.heldEvidence.count)} kept back` : ''],
    ['Average and spread per result', `${f(m.mean, 6)} and ${f(m.sd, 6)}`, a.sample.unit === 'money' ? 'In account money' : 'As fractions'],
    ['Skew and kurtosis', `${f(m.skew, 2)} and ${f(m.kurt, 2)}`, 'A bell curve has 0 and 3'],
    ['Yearly Sharpe', f(a.sharpe, 2), `90% range ${sharpe(a.sharpeRange[0])} to ${sharpe(a.sharpeRange[1])}, block bootstrap`],
    ['Standard errors above zero, adjusted for skew', f(a.evidence.zPlain, 2), ''],
    ['The same, allowing for related days', f(a.evidence.zLinked, 2), `Error widened ${f(a.evidence.inflation, 2)} times`],
    ['Used for the verdict', f(a.evidence.z, 2), 'The lower of the two'],
    ...(a.heldEvidence ? [['Kept-back data', f(a.heldEvidence.z, 2), 'Pooled with the rest, since both share one true edge'] as [string, string, string]] : []),
    ['Separate tries counted', f(a.tries, 1), a.settings.similar && !a.variants ? `Small tweaks, assumed ${TWEAK_CORRELATION} correlated` : a.variants ? 'Measured from your versions' : 'Each version counted as a different idea'],
    ['Luck line', f(a.luckLine, 2), 'Expected best yearly Sharpe from that many tries with no edge'],
    ['Bayes factor', f(a.maths.bayes, 2), 'How much likelier this result is with a real edge than without, on one try'],
    ['Probabilistic Sharpe ratio', f(a.maths.psr, 4), 'Not the chance your edge is real'],
    ['Deflated Sharpe ratio', a.maths.dsr === null ? 'Needs more than one version' : f(a.maths.dsr, 4), a.maths.dsr === null ? '' : 'Spread of tries assumed to be pure sampling noise. Not the chance your edge is real'],
    ['Minimum track record at 95%', Number.isFinite(a.maths.minTrack) ? `${count(Math.ceil(a.maths.minTrack))} results` : 'none', 'For one try'],
  ]
  return <details className="more maths"><summary>The full maths</summary>
    <div className="scroll" tabIndex={0} role="group" aria-label="All the numbers"><table><thead><tr><th>Number</th><th>Value</th><th>Note</th></tr></thead><tbody>{rows.map(([k, v, n]) => <tr key={k}><td>{k}{n && <span className="note-in quiet">{n}</span>}</td><td className="num">{v}</td><td className="quiet">{n}</td></tr>)}</tbody></table></div>
    <p>It says "looks real" at {percent(REAL_AT)} or less, "probably luck" above {percent(LUCK_AT)} or below the luck line, and "not enough data" under {MIN_COUNT} results or when even a Sharpe of {STRONG} would usually fail. <a href="#/method">How each number is worked out</a></p></details>
}

export function Result() {
  const store = useStore(), { analysis: a, parsed, settings, error, busy, example, guessedTries } = store, [sharing, setSharing] = useState(false)
  useEffect(() => { if (!a && !busy && !error) void refresh() }, [a, busy, error])
  if (!a) return <main className="wrap stack" style={{ paddingBlock: 64, minHeight: '70vh' }}>{error ? <><h1 className="h-mid">We couldn't check this one</h1><p role="alert" className="alert">{error}</p><a className="btn" href="#/check">Go back and fix it</a></> : <p className="lead" role="status">Checking {count(parsed?.trades.length || parsed?.points.length || 0)} results</p>}</main>
  const s = a.sample, all = s.values.reduce<number[]>((o, x) => { const last = o[o.length - 1] ?? 0; o.push(s.unit === 'money' ? last + x : (1 + last) * (1 + x) - 1); return o }, [])
  const total = (v: number) => (s.unit === 'money' ? money(v, parsed?.currency ?? null) : gain(v)), off = takenOff(a, parsed?.currency ?? null)
  const [similar, different] = a.chanceRange, at = SAMPLES.findIndex(x => x.name === example), sample = SAMPLES[at], next = SAMPLES[(at + 1) % SAMPLES.length]
  return (
    <main className="result" aria-busy={busy === 'checking'}>
      <section className="verdict">
        <div className="wrap verdict-grid">
          <div className="stack verdict-say" style={{ '--gap': '22px' } as React.CSSProperties}>
            {example && <p className="flag">Made-up sample: {example}</p>}
            <div aria-live="polite" aria-atomic="true" className="stack" style={{ '--gap': '18px' } as React.CSSProperties}><LazyMotion features={domAnimation} strict><MotionConfig reducedMotion="user"><h1><m.span key={headline(a)} initial={{ opacity: 0, y: 36 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .5, ease: [.2, .8, .2, 1] }}>{headline(a)}</m.span></h1></MotionConfig></LazyMotion><p className="lead">{summary(a, store)}</p></div>
            <ul className="reasons">{reasons(a, store).map(r => <li key={r}>{r}</li>)}</ul>
            {sample && <div className="truth"><p><b>How we made it.</b> {sample.truth}</p><button className="btn" disabled={busy === 'reading'} onClick={() => void openSample(next!)}>Next sample: {next!.name}</button></div>}
          </div>
          <Tide line={a.luckLine} mine={a.sharpe} bar={a.bar} tried={settings.tried} />
          <div className="verdict-tries"><TriesSlider label={guessedTries ? 'Versions tried (our guess)' : 'Versions tried'} /><p className="small">Be honest here. Each version you try is another chance for luck, so the water rises.</p></div>
        </div>
      </section>

      <section className="wrap two" aria-labelledby="next-title">
        <h2 id="next-title">What to do next</h2>
        <ol className="next">{nextSteps(a, store).map(x => <li key={x.title}><h3>{x.title}</h3><p>{x.detail}</p></li>)}</ol>
      </section>

      <section className="wrap two" aria-labelledby="flip-title">
        <div className="stack"><h2 id="flip-title">What if you tried more than you remember?</h2>
          <p>{searching(a)}</p></div>
        <FlipChart points={a.curve} now={{ tried: Math.min(10000, settings.tried), chance: a.chance }} label={`Chance of luck rises from ${chanceText(a.curve[0]!.chance)} at one version to ${chanceText(a.curve[a.curve.length - 1]!.chance)} at 10,000. At ${count(settings.tried)} it is ${chanceText(a.chance)}.`} />
      </section>

      <section className="wrap two assume" aria-labelledby="assume-title">
        <div className="stack"><h2 id="assume-title">The assumption behind the number</h2><p>Nobody can say how likely luck is without first guessing how many ideas work. Our starting guess is 1 in 10. It's a judgement, so change it if you disagree.</p></div>
        <div className="stack" style={{ '--gap': '26px' } as React.CSSProperties}>
          <fieldset className="stack"><legend>Out of 100 ideas like this, how many have a real edge?</legend>
            <Pick name="prior" value={String(settings.prior)} onPick={v => change({ prior: Number(v) })} options={[['0.01', '1'], ['0.05', '5'], ['0.1', '10'], ['0.2', '20'], ['0.5', '50']]} /></fieldset>
          {!a.variants && settings.tried > 1 && <fieldset className="stack"><legend>How different were your versions?</legend>
            <Pick name="similar" value={settings.similar ? 's' : 'd'} onPick={v => change({ similar: v === 's' })} options={[['d', 'Different ideas'], ['s', 'Small tweaks of one idea']]} /><p className="small quiet">{chanceText(similar) === chanceText(different) ? `It makes no difference here: the chance of luck is ${chanceText(similar)} either way.` : `The chance of luck is ${chanceText(similar)} if they were small tweaks and ${chanceText(different)} if they were all different.`}</p></fieldset>}
          <fieldset className="stack"><legend>How big are real edges, usually?</legend>
            <Pick name="scale" value={String(settings.edgeScale)} onPick={v => change({ edgeScale: Number(v) })} options={[['1', 'Sharpe around 0.7'], ['0.5', 'Smaller, around 0.3']]} /></fieldset>
          {s.unit === 'fraction' && <label className="field hurdle"><span className="legend">What would just holding have made a year?</span><span className="with-unit"><input type="number" inputMode="decimal" step="0.5" defaultValue={settings.hurdle ? settings.hurdle * 100 : ''} placeholder="0" onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v)) change({ hurdle: Math.max(-1, Math.min(5, v / 100)) }) }} /> %</span><span className="small quiet">We take this off before judging, so the market's own rise doesn't count as your edge.</span></label>}
        </div>
      </section>

      <section className="wrap" aria-labelledby="checks-title">
        <h2 id="checks-title">Checks</h2>
        <Checks a={a} currency={parsed?.currency ?? null} />
      </section>

      <section className="wrap stack" aria-labelledby="record-title" style={{ '--gap': '18px' } as React.CSSProperties}>
        <div className="stack" style={{ '--gap': '8px' } as React.CSSProperties}><h2 id="record-title">The record itself</h2>{off && <p>Shown after taking off {off}.</p>}</div>
        <LineChart values={all} zero={0} height={240} format={total} at={i => (s.times ? day(s.times[i]!) : `${s.trades ? 'Trade' : 'Row'} ${count(i + 1)}`)} label="Total profit over time" mark={a.heldEvidence ? { index: s.values.length - a.heldEvidence.count, text: 'Kept back' } : undefined} />
        <Maths a={a} />
      </section>

      <section className="wrap row end"><button className="btn solid" onClick={() => setSharing(true)}>Make a result card</button><a className="btn" href="#/check">Change my answers</a><a className="btn plain" href="#/start">Check another</a></section>
      {sharing && <Suspense><Share a={a} onClose={() => setSharing(false)} /></Suspense>}
    </main>
  )
}
