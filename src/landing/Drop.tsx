import { useRef, useState } from 'react'
import { go, open, openFile, useStore } from '../app/store'
import type { Settings } from '../engine/analyze'

const EXAMPLES: { file: string; name: string; about: string; settings: Partial<Settings> }[] = [
  { file: 'best-of-200.csv', name: 'Best of 200', about: 'The luckiest of 200 strategies with no edge', settings: { tried: 200, costsIncluded: 'yes' } },
  { file: 'steady-edge.csv', name: 'A real edge', about: 'Eight years, built with a true edge', settings: { tried: 5, costsIncluded: 'yes' } },
  { file: '34-trades-tradingview.csv', name: '34 trades', about: 'A short TradingView trade list', settings: { tried: 1, costsIncluded: 'unsure' } },
  { file: 'knows-the-future.csv', name: 'Knows the future', about: "Peeks at each day's close", settings: { tried: 3, costsIncluded: 'yes' } },
  { file: '24-versions.csv', name: '24 versions', about: 'One idea, 24 settings, no edge', settings: { tried: 24, costsIncluded: 'yes' } },
]
const FORMATS: [string, string][] = [
  ['TradingView', 'Strategy Tester, then List of trades, then Export. CSV or Excel.'],
  ['MetaTrader 4 and 5', 'Strategy tester report or account history, saved as HTML or Excel.'],
  ['QuantConnect', 'The backtest results JSON, or trades.csv.'],
  ['Python', 'Returns, equity or trades from backtesting.py, vectorbt, backtrader, quantstats or pandas.'],
  ['Brokers', 'Interactive Brokers, Tradovate and NinjaTrader files that list profit per trade. Files with only orders or fills can\'t be used.'],
  ['Several versions', 'One date column, then one column of returns per version. This unlocks two extra tests.'],
]

export function Drop() {
  const { busy, error } = useStore(), [over, setOver] = useState(false), [text, setText] = useState(''), input = useRef<HTMLInputElement>(null)
  const then = (ok: boolean) => { if (ok) go('#/check') }
  const file = (f: File | undefined) => { if (f) void openFile(f).then(then) }
  const example = async (e: (typeof EXAMPLES)[number]) => {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}examples/${e.file}`)
      if (!r.ok) throw new Error()
      then(await open({ name: e.file, bytes: new Uint8Array(await r.arrayBuffer()) }, { name: e.name, settings: e.settings }))
    } catch { void open({ name: e.file, text: '' }) }
  }
  return (
    <section className="sea drop" id="check" aria-labelledby="drop-title"
      onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false) }} onDrop={e => { e.preventDefault(); setOver(false); file(e.dataTransfer.files[0]) }} data-over={over || undefined}>
      <div className="wrap drop-grid">
        <div className="stack" style={{ '--gap': '20px' } as React.CSSProperties}>
          <h2 id="drop-title">Now check yours</h2>
          <p className="lead">Drop a file anywhere in this panel. Daily returns, an equity curve or a list of trades all work.</p>
          <input ref={input} id="file" type="file" className="sr" tabIndex={-1} aria-hidden="true" accept=".csv,.tsv,.txt,.xlsx,.html,.htm,.json" onChange={e => { file(e.target.files?.[0]); e.target.value = '' }} />
          <button className="btn solid" onClick={() => input.current?.click()} disabled={busy === 'reading'}>{busy === 'reading' ? 'Reading it' : 'Choose a file'}</button>
          <p className="small">Your file is read inside this browser tab. Nothing is uploaded, and it's gone when you close the page.</p>
          {error && <p role="alert" className="alert">{error}</p>}
        </div>
        <form className="stack" onSubmit={e => { e.preventDefault(); void open({ name: 'pasted', text }).then(then) }}>
          <label htmlFor="paste"><b>Or paste numbers</b></label>
          <textarea id="paste" rows={5} value={text} onChange={e => setText(e.target.value)} placeholder={'0.4%\n-1.1%\n0.9%'} spellCheck={false} />
          <button className="btn" disabled={!text.trim() || busy === 'reading'}>Use these</button>
        </form>
      </div>
      <div className="wrap examples">
        <h3>No file? Try a made-up one</h3>
        <ul>{EXAMPLES.map(e => <li key={e.file}><button onClick={() => void example(e)} disabled={busy === 'reading'}><b>{e.name}</b><span>{e.about}</span></button></li>)}</ul>
        <details><summary>Which files work, and where to find them</summary><dl>{FORMATS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></details>
      </div>
    </section>
  )
}
