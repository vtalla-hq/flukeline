import { Component, lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { pageOf, useHash, type Page } from './app/router'
import { clearError, lost, useStore } from './app/store'
import { Home } from './landing/Home'
import { Logo } from './ui/Logo'

const Check = lazy(() => import('./app/Check').then(m => ({ default: m.Check })))
const Result = lazy(() => import('./app/Result').then(m => ({ default: m.Result })))
const Method = lazy(() => import('./landing/Method').then(m => ({ default: m.Method })))

const TITLES: Record<Page, string> = { home: 'Flukeline: was your backtest just luck?', check: 'What we read - Flukeline', result: 'Verdict - Flukeline', method: 'How it works - Flukeline', missing: 'Not found - Flukeline' }

class Crash extends Component<{ children: ReactNode }, { broke: boolean }> {
  override state = { broke: false }
  static getDerivedStateFromError() { return { broke: true } }
  override render() {
    return this.state.broke
      ? <main className="wrap stack" style={{ paddingBlock: 96 }}><h1>That broke.</h1><p className="lead">Your file never left this browser, so there's nothing to recover. Reload and try again.</p><button className="btn solid" onClick={() => { location.hash = '#/'; location.reload() }}>Reload</button></main>
      : this.props.children
  }
}
const flipTheme = () => {
  const root = document.documentElement, dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  root.dataset.theme = dark ? 'light' : 'dark'
  try { localStorage.setItem('flukeline-theme', root.dataset.theme) } catch { /* Private mode: the choice just won't stick. */ }
  dispatchEvent(new Event('themechange'))
}

export function App() {
  const hash = useHash(), page = pageOf(hash), { parsed, asked } = useStore(), main = useRef<HTMLDivElement>(null), first = useRef(true)
  // Results live in memory only, so a reload on those pages starts over. A verdict nobody asked for goes to its questions first.
  const shown: Page = (page === 'check' || page === 'result') && !parsed ? 'home' : page === 'result' && !asked ? 'check' : page
  useEffect(() => {
    if ((page === 'check' || page === 'result') && !parsed) { lost(); location.replace('#/start') } else if (page === 'result' && !asked) location.replace('#/check')
  }, [page, parsed, asked])
  useEffect(() => { if (shown === 'home') return clearError }, [shown])
  useEffect(() => { if (hash === '#/start' && shown === 'home') { const t = setTimeout(() => { document.getElementById('check')?.scrollIntoView(); document.querySelector<HTMLElement>('#check .btn')?.focus({ preventScroll: true }) }); return () => clearTimeout(t) } }, [hash, shown])
  useEffect(() => {
    document.title = TITLES[shown]
    if (first.current) { first.current = false; return }
    scrollTo(0, 0); main.current?.focus({ preventScroll: true })
  }, [shown])
  return (
    <Crash>
      <a className="skip" href="#main" onClick={e => { e.preventDefault(); main.current?.focus() }}>Skip to content</a>
      <header className="top wrap">
        <a className="brand" href="#/"><Logo />Flukeline</a>
        <nav aria-label="Site"><a href="#/method" aria-current={shown === 'method' ? 'page' : undefined}>How it works</a><button onClick={flipTheme} aria-label="Switch between light and dark" title="Light or dark"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 3.5a8.5 8.5 0 0 1 0 17Z" fill="currentColor" /></svg></button></nav>
      </header>
      <div id="main" ref={main} tabIndex={-1} style={{ outline: 'none' }}>
        <Suspense fallback={<main className="wrap" style={{ minHeight: '70vh' }}><p className="quiet" style={{ paddingBlock: 40 }}>Loading</p></main>}>
          {shown === 'home' ? <Home /> : shown === 'check' ? <Check /> : shown === 'result' ? <Result /> : shown === 'method' ? <Method /> : <main className="wrap stack" style={{ paddingBlock: 96 }}><h1>Nothing here.</h1><a className="btn" href="#/">Go to the start</a></main>}
        </Suspense>
      </div>
      <footer className="wrap foot"><p>Flukeline judges evidence. It doesn't give trading advice, and a good verdict doesn't mean a strategy will make money.</p><a href="#/method">How it works, and where it fails</a></footer>
    </Crash>
  )
}
