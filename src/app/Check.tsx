import { useMemo } from 'react'
import { LineChart } from '../ui/charts'
import type { DateOrder, Kind, Mapping, Parsed } from '../import/types'
import { prepare, prepareVariants, type Every } from '../engine/prepare'
import { Questions } from './Questions'
import { answered, change, editParsed, remap, useStore, want } from './store'
import { count, day, gain, length, money } from './words'

const KINDS: Record<Kind | 'running', string> = { returns: 'Returns', equity: 'Account value', running: 'Running total return', trades: 'Trades' }
const EVERY: Record<Every, string> = { day: 'day', week: 'week', month: 'month', trade: 'trade' }

function Fix({ parsed: p }: { parsed: Parsed }) {
  const m = p.mapping, { settings } = useStore(), dated = p.kind === 'trades' ? p.trades.every(t => t.exit !== null) : p.points.every(x => x.t !== null)
  const put = (x: Partial<Mapping>) => void remap({ ...m!, ...x }), head = p.table?.headers ?? []
  const cols = head.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)
  return (
    <div className="fix">
      {m && <>
        <label className="field"><span>This file holds</span><select value={m.kind === 'equity' && m.unit !== 'money' ? 'running' : m.kind} onChange={e => { const v = e.target.value as Kind | 'running'; if (v === 'running') return put({ kind: 'equity', unit: 'fraction' }); const kind = v; put({ kind, unit: kind === 'returns' ? (m.unit === 'money' ? 'fraction' : m.unit) : 'money', variants: kind === 'trades' ? false : m.variants }) }}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        {head.length > 1 && !m.variants && <label className="field"><span>Numbers are in</span><select value={m.value} onChange={e => put({ value: Number(e.target.value) })}>{cols}</select></label>}
        {head.length > 1 && <label className="field"><span>Dates are in</span><select value={m.date ?? ''} onChange={e => put({ date: e.target.value === '' ? null : Number(e.target.value) })}><option value="">No dates</option>{cols}</select></label>}
        {!(m.kind === 'equity' && m.unit === 'money') && <label className="field"><span>Numbers are written as</span><select value={m.unit} onChange={e => put({ unit: e.target.value as Mapping['unit'] })}><option value="fraction">Fractions, 0.01 is 1%</option><option value="percent">Percent, 1 is 1%</option>{m.kind === 'trades' && <option value="money">Money</option>}</select></label>}
        {m.date !== null && <label className="field"><span>Dates read as</span><select value={m.dateOrder} onChange={e => put({ dateOrder: e.target.value as DateOrder })}><option value="ymd">Year, month, day</option><option value="mdy">Month, day, year</option><option value="dmy">Day, month, year</option></select></label>}
        {m.kind !== 'trades' && head.filter((_, i) => i !== m.date).length > 1 && <label className="field"><span>Columns are</span><select value={m.variants ? 'v' : 'o'} onChange={e => put({ variants: e.target.value === 'v' })}><option value="o">One strategy</option><option value="v">Several versions</option></select></label>}
      </>}
      {!dated && p.kind !== 'trades' && <label className="field"><span>Each row is one</span><select value={settings.every} onChange={e => change({ every: e.target.value as Every })}>{(['day', 'week', 'month'] as const).map(k => <option key={k} value={k}>{EVERY[k]}</option>)}</select></label>}
      {!dated && p.kind === 'trades' && <label className="field"><span>Trades a year</span><input type="number" inputMode="numeric" min={1} max={100000} defaultValue={settings.tradesPerYear} onChange={e => { const v = Number(e.target.value); if (v >= 1) change({ tradesPerYear: Math.min(100000, v) }) }} /></label>}
      {p.kind === 'trades' && p.trades[0]?.pnl !== null && <label className="field"><span>Starting balance</span><input type="number" inputMode="decimal" min={0} defaultValue={p.startingBalance ?? ''} placeholder="Not given" onChange={e => { const v = Number(e.target.value); editParsed({ startingBalance: v > 0 ? v : null }) }} /></label>}
    </div>
  )
}

export function Check() {
  const { parsed: p, settings, error, busy, example, source, nagged } = useStore(), missing = nagged && !answered()
  const view = useMemo(() => {
    if (!p) return null
    try {
      const v = prepareVariants(p, settings), s = v ? v.samples[0]! : prepare(p, { ...settings, costPerTrade: 0, costPerYear: 0, hurdle: 0 })
      let sum = 0, grow = 1
      const curve = s.unit === 'money' ? s.values.map(x => (sum += x)) : s.values.map(x => (grow *= 1 + x) - 1)
      return { s, curve, first: v?.names[0] }
    } catch (e) { return { problem: e instanceof Error ? e.message : 'This file could not be read.' } }
  }, [p, settings])
  if (!p || !view) return null
  const rows = p.kind === 'trades' ? p.trades.length : p.points.length || p.variants?.times.length || 0
  const s = view.s, format = (v: number) => (s?.unit === 'money' ? money(v, p.currency) : gain(v))
  return (
    <main className="wrap check">
      <section className="stack" style={{ '--gap': '18px' } as React.CSSProperties} aria-labelledby="read-title">
        <h1 id="read-title" className="h-mid">Here's what we read</h1>
        {example && <p className="flag">Made-up example: {example}</p>}
        <p className="lead">{p.label}{source && source.name !== 'pasted' && !example ? `, ${source.name}` : ''}. {p.variants ? `${count(p.variants.names.length)} versions, ${count(p.variants.times.length)} rows each` : `${count(rows)} ${p.kind === 'trades' ? 'closed trades' : p.kind === 'equity' ? 'account values' : rows === 1 ? 'return' : 'returns'}`}{s ? s.times ? `, ${day(s.times[0]!)} to ${day(s.times[s.times.length - 1]!)}.` : `, no dates. We're counting that as about ${length(s.years)}.` : '.'}</p>
        {s && view.curve && <div style={{ width: '100%' }}>
          {view.first && <p className="small quiet">Showing the first version, {view.first}.</p>}
          <LineChart values={view.curve} zero={0} label="Total profit over time" format={format} at={i => (s.times ? day(s.times[i]!) : `${p.kind === 'trades' ? 'Trade' : 'Row'} ${count(i + 1)}`)} /></div>}
        {(view.problem || error) && <p role="alert" className="alert">{error ?? view.problem}</p>}
        {[...p.notes, ...(s?.notes ?? [])].length > 0 && <ul className="notes">{[...p.notes, ...(s?.notes ?? [])].map(n => <li key={n}>{n}</li>)}</ul>}
        <details className="more" open={p.source === 'plain-table' && !example ? true : undefined}><summary>Not right? Fix how it was read</summary><Fix key={`${p.kind}${p.source}`} parsed={p} />
          {p.table && <div className="scroll" tabIndex={0} role="group" aria-label="First rows of the file"><table><thead><tr>{p.table.headers.map((h, i) => <th key={i}>{h || `Column ${i + 1}`}</th>)}</tr></thead><tbody>{p.table.rows.slice(0, 4).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="num">{c}</td>)}</tr>)}</tbody></table></div>}
        </details>
      </section>
      <section className="stack ask" aria-labelledby="ask-title" style={{ '--gap': '32px' } as React.CSSProperties}>
        <h2 id="ask-title">Three quick questions</h2>
        <Questions />
        <div className="row"><a className="btn solid" href="#/result" aria-disabled={!!view.problem || !!error || undefined} onClick={e => { if (view.problem || error || !want()) e.preventDefault() }}>{busy === 'checking' ? 'Checking' : 'See the verdict'}</a><a className="btn plain" href="#/start">Use a different file</a></div>
        {missing && <p role="alert" className="alert">Say how many versions you tried first, or press "No idea". It changes the answer more than anything else.</p>}
      </section>
    </main>
  )
}
