import type { Settings, Verdict } from '../engine/analyze'

export interface Sample {
  file: string; name: string
  /** What a trader would say about it. */
  about: string
  /** How it was really made. Shown with the verdict. */
  truth: string
  settings: Partial<Settings>
  /** Checked in tests/samples.test.ts, so a sample can't quietly change its mind. */
  verdict: Verdict; why?: 'no-profit'
}
export const SAMPLES: Sample[] = [
  { file: 'best-of-200.csv', name: 'Moving average cross', about: 'The best of 200 settings, 4 years', truth: 'We made 200 strategies with no edge and kept the luckiest.', settings: { tried: 200, costsIncluded: 'yes' }, verdict: 'luck' },
  { file: 'steady-edge.csv', name: 'Pairs trade', about: '5 versions, 8 years', truth: 'This one has a real edge built in: a true yearly Sharpe of 2.', settings: { tried: 5, costsIncluded: 'yes' }, verdict: 'real' },
  { file: 'dip-buyer.csv', name: 'Dip buyer', about: '420 trades, 3 versions', truth: 'It has a small real edge, but not enough trades to prove it. This is where most honest backtests land.', settings: { tried: 3, costsIncluded: 'yes' }, verdict: 'maybe' },
  { file: '34-trades-tradingview.csv', name: 'Swing trades', about: '34 trades, TradingView format', truth: 'It wins 62% of the time by design, but 34 trades is too few for anyone to tell.', settings: { tried: 1, costsIncluded: 'unsure' }, verdict: 'thin' },
  { file: 'knows-the-future.csv', name: 'Candle predictor', about: '3 years, barely a bad month', truth: "It cheats. Each trade peeks at that day's close, the most common backtest bug.", settings: { tried: 3, costsIncluded: 'yes' }, verdict: 'real' },
  { file: 'grid-scalper.csv', name: 'Grid scalper', about: 'Wins 98% of its trades', truth: 'Lots of small wins, a few huge losses, and nothing on average. This run got lucky and missed some of the losses.', settings: { tried: 10, costsIncluded: 'yes' }, verdict: 'luck' },
  { file: 'crypto-momentum.csv', name: 'Crypto momentum', about: 'Huge gains, 15 versions', truth: 'Noise plus five giant days. Take those away and it loses money.', settings: { tried: 15, costsIncluded: 'yes' }, verdict: 'luck' },
  { file: 'opening-breakout.csv', name: 'Opening breakout', about: '1,500 trades, costs left out', truth: 'The pattern is real, but it makes about $4 a trade. Move the cost slider and watch it go.', settings: { tried: 2, costsIncluded: 'no' }, verdict: 'real' },
  { file: 'stopped-working.csv', name: 'Volatility breakout', about: 'Great until 2021, 6 versions', truth: 'It had a real edge for the first half. Then we switched it off.', settings: { tried: 6, costsIncluded: 'yes' }, verdict: 'maybe' },
  { file: 'kept-a-year-back.csv', name: 'Sector rotation', about: '20 versions, last quarter kept back', truth: 'It has a real edge, and the kept-back data helps show it.', settings: { tried: 20, costsIncluded: 'yes', held: 0.25 }, verdict: 'real' },
  { file: '24-versions.csv', name: 'Trend filter', about: '24 settings side by side', truth: 'All 24 settings are noise. With every version in one file, two extra checks appear.', settings: { tried: 24, costsIncluded: 'yes' }, verdict: 'luck' },
  { file: 'news-fader.csv', name: 'News fader', about: '260 trades, and it loses', truth: 'Built to lose a little on each trade.', settings: { tried: 1, costsIncluded: 'yes' }, verdict: 'luck', why: 'no-profit' },
]
