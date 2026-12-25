import type { Analysis } from '../engine/analyze'
import type { State } from './store'

export const count = (n: number) => Math.round(n).toLocaleString('en-US')
export const percent = (x: number, digits = 0) => `${(x * 100).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`.replace('-', '−')
export const chanceText = (p: number) => (p < 0.01 ? 'less than 1%' : p > 0.99 ? 'more than 99%' : `${Math.round(p * 100)}%`)
/** Growth with a sign. A misread file can grow by absurd amounts, so it stops counting. */
export const gain = (x: number) => (x > 1e4 ? 'over +1,000,000%' : `${x >= 0 ? '+' : ''}${percent(x, Math.abs(x) < 0.1 ? 1 : 0)}`)
export const sharpe = (x: number) => (Math.abs(x) < 0.05 ? '0.0' : x.toFixed(1)).replace('-', '−')
export const day = (t: number) => new Date(t).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' })
export function length(years: number): string {
  if (years < 0.16) return `${Math.max(1, Math.round(years * 365.25))} days`
  if (years < 1.9) return `${Math.max(2, Math.round(years * 12))} months`
  return `${years < 10 ? Number(years.toFixed(1)) : Math.round(years)} years`
}
export function money(x: number, currency: string | null): string {
  const digits = Math.abs(x) >= 1000 ? 0 : 2
  try { if (currency) return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: digits, minimumFractionDigits: digits }).format(x).replace('-', '−') } catch { /* Not a real currency code. */ }
  return x.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits }).replace('-', '−')
}
export const versions = (n: number) => (n === 1 ? '1 version' : `${count(n)} versions`)
export const oneIn = (prior: number) => (prior >= 0.095 ? `${Math.round(prior * 10)} in 10` : `${Math.round(prior * 100)} in 100`)

type Look = Pick<State, 'guessedTries' | 'peeked' | 'settings'>

/** What the visitor asked us to take off before judging, such as "10% a year for holding". Empty when nothing was. */
export function takenOff(a: Analysis, currency: string | null = null): string {
  const s = a.settings, out: string[] = [], rate = (x: number) => percent(x, x * 100 % 1 ? 1 : 0)
  if (s.hurdle && a.sample.unit === 'fraction') out.push(`${rate(s.hurdle)} a year for holding`)
  if (s.costPerYear && !a.sample.trades) out.push(`${percent(s.costPerYear, 1)} a year in extra costs`)
  if (s.costPerTrade && a.sample.trades) out.push(`${a.sample.tradeUnit === 'money' ? money(s.costPerTrade, currency) : percent(s.costPerTrade, 2)} a trade in extra costs`)
  return out.join(' and ')
}

export function headline(a: Analysis): string {
  if (a.why === 'no-profit') return 'No profit to explain'
  if (a.verdict === 'real') return a.suspicious ? 'Looks real. Suspiciously so' : a.settings.costsIncluded === 'no' ? 'Looks real, before costs' : 'Looks real'
  return { maybe: 'Could easily be luck', luck: 'Probably luck', thin: 'Not enough data' }[a.verdict]
}
/** The assumption always travels with the number. */
export const summary = (a: Analysis, s: Look): string => a.why === 'no-profit' ? 'This record has no profit, so there is nothing to test for luck.' :
  `If ${oneIn(s.settings.prior)} ideas like this ${s.settings.prior < 0.15 && s.settings.prior >= 0.095 ? 'has' : 'have'} a real edge and you tried ${versions(s.settings.tried)}${s.guessedTries ? ' (our guess)' : ''}, the chance this one is luck is ${chanceText(a.chance)}.`

export function reasons(a: Analysis, s: Look): string[] {
  const out: string[] = [], n = a.sample.values.length, tried = s.settings.tried
  if (a.why === 'no-profit') { const off = takenOff(a); return [off ? `After taking off ${off}, there is no profit left.` : `Its yearly Sharpe is ${sharpe(a.sharpe)}. On average, each result lost money or broke even.`] }
  if (a.variants) out.push(`We're judging "${a.variants.names[a.variants.best]}", the best of the ${count(a.variants.names.length)} columns in your file.`)
  if (a.why === 'few') out.push(`There ${n === 1 ? 'is' : 'are'} only ${count(n)} ${!a.sample.trades ? n === 1 ? 'result' : 'results' : a.sample.dated ? 'separate days with trades' : 'trades'} here. We don't call it either way below 30.`)
  const line = tried > 1 ? `The best of ${versions(tried)} with no edge at all would typically show a yearly Sharpe of ${sharpe(a.luckLine)}. Yours is ${sharpe(a.sharpe)}.` : `Your yearly Sharpe is ${sharpe(a.sharpe)} over ${length(a.sample.years - (a.heldEvidence?.years ?? 0))}. ${Number.isFinite(a.bar) ? `On a single try, it needs about ${sharpe(a.bar)} to look real.` : 'So much rests on a few big wins that no Sharpe would be enough over a record this short.'}`
  out.push(line)
  if (a.why === 'short') out.push(`A record this short can't settle it. Even a strong strategy, with a Sharpe of 2, would usually fail this test after ${length(a.sample.years)}.`)
  if (tried > 1 && a.why !== 'few') out.push(a.triesToFail >= 10000 ? 'It would still look real after 10,000 versions.' : a.triesToFail > 0 ? a.verdict === 'real' ? `It keeps looking real up to about ${versions(a.triesToFail)} tried.` : `It would only look real if you had tried ${a.triesToFail === 1 ? 'just this one' : `${count(a.triesToFail)} versions or fewer`}.` : "It wouldn't look real even if this was your first try.")
  if (a.heldEvidence) out.push(held(a))
  if (s.peeked) out.push('Data you kept tuning against is no longer fresh, so it gets no extra credit.')
  return out.slice(0, 4)
}

function held(a: Analysis): string {
  const h = a.heldEvidence!, before = chanceText(a.chanceAlone), after = chanceText(a.chance), moved = `the chance of luck from ${before} to ${after}`
  if (h.total === 0) return 'Nothing happened in the data you kept back, so it tells us nothing.'
  if (h.total < 0) return `It lost money on the data you kept back.${before === after ? '' : ` That moves ${moved}.`}`
  if (before === after) return `It made money on the data you kept back, but that barely changes the chance of luck.`
  return a.chance < a.chanceAlone ? `It also made money on the data you kept back. That moves ${moved}.` : `It made less on the data you kept back than a real edge should. That moves ${moved}.`
}

export function nextSteps(a: Analysis, s: Look): { title: string; detail: string }[] {
  const out: { title: string; detail: string }[] = [], add = (title: string, detail: string) => out.push({ title, detail })
  const have = a.sample.years, more = a.yearsNeeded - have
  if (a.suspicious) add('Hunt for a mistake first', 'Check that every signal only uses prices known at that moment, and that fills happen after the signal, not on the same bar.')
  if (s.settings.costsIncluded !== 'yes' && a.why !== 'no-profit') add('Put costs in', 'Add commission, spread and slippage to the backtest, or use the cost box below.')
  if (a.why === 'no-profit' && takenOff(a)) add('Check what you took off', 'It made money before that. If that number is right, the strategy added nothing over this record.')
  else if (a.why === 'no-profit') add('Move on, or change the idea', 'If you change it and test again, count that as another version.')
  else if (a.verdict !== 'real') {
    if (more > 0 && a.yearsNeeded <= 15) add(`Get about ${length(more)} more data`, 'That is how long it would take to look real if it kept performing exactly like this. Results usually fade, so treat it as a minimum.')
    else if (more > 0) add("Don't wait for more data", 'At this pace it would take over 15 years to tell. A different market or a longer history is a better test.')
  }
  if (!a.heldEvidence && a.why !== 'no-profit') add('Test it once on data it has never seen', 'Freeze the rules, run it on a new period or market, and look one time. Then come back and tell us which part was kept back.')
  if (a.concentration.status === 'bad') add(`Look up the best ${a.concentration.toErase === 1 ? a.concentration.what.slice(0, -1) : `${a.concentration.toErase} ${a.concentration.what}`}`, 'Ask whether you would really have got those prices, and whether they could happen again.')
  if (s.settings.hurdle === 0 && a.sample.unit === 'fraction' && a.why !== 'no-profit') add('Compare it with just holding', 'If the market went up and you were mostly long, some of this is the market, not you. Add that yearly return below to test against it.')
  return out.slice(0, 4)
}

/** The two sentences beside the tries chart. */
export function searching(a: Analysis): string {
  const n = a.triesToMatch, about = n >= 1000 ? Number(n.toPrecision(2)) : Math.round(n)
  if (a.triesToFail >= 1e6) return 'It would still look real after a million versions.'
  const first = a.triesToFail > 1 ? `It looks real up to about ${versions(a.triesToFail)}.` : a.triesToFail === 1 ? 'It only looks real if this was your first try.' : "It doesn't reach \"looks real\" at any number of tries."
  if (a.evidence.z <= 0 || a.why === 'no-profit') return first
  return `${first} ${n >= 1e6 ? 'Luck alone would need over a million tries to match it.' : about < 2 ? 'Luck alone could match it in a try or two.' : `Luck alone would be expected to match it after about ${count(about)} tries.`}`
}
