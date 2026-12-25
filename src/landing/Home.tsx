import { useEffect, useMemo, useState } from 'react'
import { count, percent } from '../app/words'
import { ACCURACY } from '../data/accuracy'
import { Crowd3D } from '../three/Crowd3D'
import { CROWD, makeCrowd } from './crowd'
import { Drop } from './Drop'
import { Samples } from './Samples'
import './home.css'

const signed = (x: number) => `${x >= 0 ? '+' : ''}${percent(x)}`

/** Scrolls to a part of this page and moves the keyboard there too. The address stays as it is, since # is used for pages. */
const jump = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault()
  document.getElementById(id)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  document.querySelector<HTMLElement>(`#${id} button`)?.focus({ preventScroll: true })
}

function Demo() {
  const [seed, setSeed] = useState(4), [moment, setMoment] = useState<'grow' | 'best' | 'new'>('grow'), [shown, setShown] = useState<'grow' | 'best' | 'new' | null>(null)
  const [past, setPast] = useState<{ first: number; second: number }[]>([])
  const crowd = useMemo(() => makeCrowd(seed), [seed]), { first, second } = crowd.winner
  // The best one lifts out by itself once the lines are drawn. Everything after that waits for a click.
  useEffect(() => { if (moment === 'grow' && shown === 'grow') setMoment('best') }, [moment, shown])
  const reveal = () => { setMoment('new'); setPast(p => [...p, crowd.winner]) }
  const again = () => { setShown(null); setMoment('grow'); setSeed(s => s + 1) }
  const mean = (k: 'first' | 'second') => past.reduce((a, b) => a + b[k], 0) / past.length
  return (
    <section className="hero" aria-labelledby="title">
      <div className="hero-sea"><Crowd3D crowd={crowd} moment={moment} onShown={setShown} /></div>
      <div className="wrap hero-text">
        <h1 id="title">Good strategy, <br />or good luck?</h1>
        <p className="lead">Drop in your backtest and find out how likely it is that the profit was a fluke.</p>
        <div className="hero-go"><a className="btn solid" href="#check" onClick={jump('check')}>Check my backtest</a><a className="btn" href="#samples" onClick={jump('samples')}>See samples</a></div>
      </div>
      <div className="wrap hero-demo">
        <div aria-live="polite" className="hero-say">
          {moment === 'grow' ? <p><b>{count(CROWD)} strategies that trade at random.</b> None of them has an edge.</p>
            : moment === 'best' ? <p><b>The best one made {signed(first)} in a year.</b> It looks brilliant. It's a coin flip.</p>
            : shown !== 'new' ? <p><b>Same strategy, next year.</b></p>
            : <p><b>Next year it made {signed(second)}.</b> {second < 0.05 ? 'The magic was never there.' : 'Lucky twice. It happens, so run it again.'}{past.length > 1 && ` Over ${past.length} runs, winners averaged ${signed(mean('first'))}, then ${signed(mean('second'))}.`}</p>}
        </div>
        {moment === 'new' ? <button className="btn" onClick={again}>Make another {count(CROWD)}</button> : <button className="btn" onClick={reveal} disabled={moment !== 'best'}>Show it new data</button>}
        <p className="small quiet hero-note">Simulated. Each line is one made-up strategy. The worst first years are at the front, the best at the back.</p>
      </div>
    </section>
  )
}

export const Home = () => (
  <main>
    <Demo />
    <Samples />
    <Drop />
    <section className="wrap proof" aria-labelledby="proof-title">
      <h2 id="proof-title">We tested it on <span style={{ whiteSpace: 'nowrap' }}>made-up</span> strategies, where we knew the answer</h2>
      <dl>
        <div><dt>{percent(ACCURACY.plainFooled)}</dt><dd>of the time, the best of 200 worthless strategies passes the usual significance test. Flukeline was fooled 1 time in {count(ACCURACY.bestOfRuns / ACCURACY.oursFooled)}, always by the same kind of market: long good and bad spells.</dd></div>
        <div><dt>{percent(ACCURACY.caughtStrong)}</dt><dd>of strong real edges (Sharpe 2) are recognised with five years of data, if it was the first thing you tried.</dd></div>
        <div><dt>{percent(ACCURACY.caughtModest)}</dt><dd>of modest real edges (Sharpe 1) are. Being hard to fool means missing a lot, so "could easily be luck" doesn't mean it was.</dd></div>
      </dl>
      <a className="btn" href="#/method">See all the results</a>
    </section>
  </main>
)
