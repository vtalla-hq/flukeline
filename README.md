# Flukeline

Good strategy, or good luck? Drop in a backtest and see how likely it is that the profit was a fluke.

**Try it: [flukeline.vercel.app](https://flukeline.vercel.app)**

![A thousand random strategies as a sea of lines, with the luckiest one in orange](docs/home.png)

Everything runs in your browser. Files are never uploaded. No file handy? The front page has 12 made-up strategies you can open in one click.

## What it does

- Reads daily returns, equity curves and trade lists. It knows exports from TradingView, MetaTrader 4 and 5, QuantConnect, backtesting.py, vectorbt, backtrader, Interactive Brokers, Tradovate and NinjaTrader. Any plain CSV or Excel table works too, and you can fix how it was read.
- Asks how many versions you tried, whether costs are included, and whether you kept data back.
- Gives one verdict: looks real, could easily be luck, probably luck, or not enough data. The full maths is one click deeper.
- Checks costs, a few lucky days, each half of the record, track record length, and signs of bad data or look-ahead.
- With several versions in one file, it also runs the probability of backtest overfitting and Hansen's test.

It judges evidence. It doesn't give trading advice, and a good verdict doesn't mean a strategy will make money.

![A verdict: probably luck, with the result under the waterline](docs/verdict.png)

## How the verdict works

1. It measures how many standard errors the average result is above zero. One way allows for skew and fat tails, another for days that move together. It keeps the lower.
2. It compares two stories: you're looking at the luckiest of all the versions you tried, or one of them has a real edge.
3. It weighs those by how common real edges are. The starting guess is 1 in 10. That's a judgement, it's always shown, and you can change it.

"Looks real" means a 10% chance of luck or less. "Probably luck" means over 70%, or below what the best no-edge version would typically reach. The papers behind it are in [RESEARCH.md](RESEARCH.md). The luck model on top of them is my own and hasn't been peer reviewed.

## How accurate it is

All simulated, on strategies where the truth is known. Treat it as a best case. Rerun it with `npm run calibrate` (about 3 minutes).

**Strategies with no edge: how often it wrongly says "looks real"**

| No edge, 5 years | First try | Best of 20 | Best of 200 | Plain t > 2, best of 200 |
|---|---|---|---|---|
| Plain bell curve | 0.04% | 0 of 8,000 | 0 of 2,000 | 99% |
| Fat tails | 0.02% | 0 of 8,000 | 0 of 2,000 | 100% |
| Small wins, rare crashes | 0.03% | 0 of 8,000 | 0 of 2,000 | 100% |
| Each day leans on the last | 0.03% | 0.01% | 0 of 2,000 | 100% |
| Quiet and wild spells | 0.01% | 0.03% | 0 of 2,000 | 99% |
| Fat tails and wild spells | 0.01% | 0 of 8,000 | 0 of 2,000 | 99% |
| Long good and bad spells | 0.56% | 0.96% | 2% | 100% |

**Real edges, first try: how often it says "looks real"** (daily results, fat tails and wild spells)

| True Sharpe, first try | 1 year | 3 years | 5 years | 10 years |
|---|---|---|---|---|
| 0.5 | 0 of 4,000 | 0.15% | 0.50% | 3% |
| 1 | 0 of 4,000 | 2% | 9% | 36% |
| 2 | 0.17% | 34% | 75% | 98% |
| 3 | 2% | 84% | 98% | 100% |

**Real edges hidden among 100 versions**

| True Sharpe, 1 of 100 | 3 years | 5 years | 10 years |
|---|---|---|---|
| 1 | 0 of 1,500 | 0.27% | 3% |
| 2 | 0.87% | 17% | 82% |
| 3 | 22% | 78% | 99% |

**Trade lists, 100 trades a year, true Sharpe of 2**

| Sharpe 2, trades | 40 | 100 | 300 | 1000 |
|---|---|---|---|---|
| Fat tails | 0 of 4,000 | 0.10% | 25% | 98% |
| Small wins, rare crashes | 0 of 4,000 | 0.50% | 12% | 95% |

**Does the percentage mean what it says?** In 30,000 mixed searches where 1 in 10 ideas really worked, it said "looks real" 262 times and 31 of those were luck (12%). 28 of the 31 came from the market with long good and bad spells.

### Where it does badly

- **Long good and bad spells.** When a market drifts one way for weeks or months, luck looks like skill. That's by far its biggest source of wrong "looks real" verdicts.
- **Rarer edges than you assumed.** If only 2 in 100 ideas work and you leave the setting at 10, 37 of 86 "looks real" verdicts were luck.
- **Modest edges.** It misses most of them. A Sharpe of 1 over five years usually isn't enough to tell.
- **Look-ahead bugs.** It flags results that look too good, but a results file can't prove a peek.
- **Your count of versions.** It believes what you type.

## Not checked against real exports

The broker and platform formats were rebuilt from documentation and public examples, not from files exported by those platforms. The shakiest are TradingView's Excel layout, MetaTrader 5's Excel tester report and MetaTrader 4's tester page.

## Run it

```sh
npm install
npm run dev        # local site
npm test           # maths, importers and wording
npm run build      # typecheck and production build in dist/
npm run calibrate  # rerun the accuracy simulations
npm run samples    # rebuild the made-up samples
```

Vite, React, TypeScript, Motion and three.js. No backend. The maths is in `src/engine`, the importers in `src/import`. `tests/copy.test.ts` fails if a number on the page drifts from the simulations.
