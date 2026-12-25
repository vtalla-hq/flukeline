# Research

Done before any app code. This page holds the decisions. The full notes, with page numbers and quotes, are in:

- [research/methods.md](research/methods.md): the original papers, exact formulas, when each breaks
- [research/worked-examples.json](research/worked-examples.json): 182 printed examples from those papers. The ones for formulas we use are unit tests
- [research/formats.md](research/formats.md): real export formats and where each header was checked
- [research/users-competitors.md](research/users-competitors.md): forum threads and other tools

## Methods

| Method | Question it answers | Needs | Breaks when | Used? |
|---|---|---|---|---|
| [Probabilistic Sharpe ratio](https://www.davidhbailey.com/dhbpapers/sharpe-frontier.pdf) (2012) | How surprising is this Sharpe for a record this long and this lopsided? | One series | Days are related to each other; many versions were tried | Yes, for the standard error |
| Minimum track record length (same paper) | How long until this Sharpe is convincing? | One series | Same | Yes, in the maths. The page uses our own version, which also counts tries |
| [Deflated Sharpe ratio](https://www.davidhbailey.com/dhbpapers/deflated-sharpe.pdf) (2014) | Does it beat what the best of N worthless versions would typically show? | One series, N, spread of Sharpes across tries | N is a guess. The spread is unknown with one series | Yes: its "expected best of N" is our luck line. The ratio itself sits in the maths |
| [PBO by CSCV](https://www.davidhbailey.com/dhbpapers/backtest-prob.pdf) | How often does the pick that looked best end up below average elsewhere? | Returns of **every** version | Discarded versions are missing; all versions share one edge | Only when several versions are uploaded |
| [White's Reality Check](https://www.ssc.wisc.edu/~bhansen/718/White2000.pdf) (2000) | Could the best of these be luck? | Every version | Junk versions water it down | No. SPA fixes its main fault |
| [Hansen's SPA](https://cdr.lib.unc.edu/downloads/zp38wf793) (2005) | Same | Every version | Discarded versions are missing | Only when several versions are uploaded |
| [Harvey and Liu haircuts](https://people.duke.edu/~charvey/Research/Published_Papers/P120_Backtesting.PDF) (2015) | What Sharpe is left after allowing for N tests? | N, or every p-value | Needs other people's p-values for the better versions | No. Same idea as the luck line, harder to explain |
| [Harvey, Liu and Zhu](https://people.duke.edu/~charvey/Research/Published_Papers/P118_and_the_cross.PDF) (2016) | What bar should a published factor clear? | | It's about academic research as a whole | As background for the starting assumption |
| [Stationary block bootstrap](https://www.math.ucsd.edu/~politis/SBblock-revER.pdf), with the [2009 correction](https://bashtage.github.io/kevinsheppard.com/files/teaching/mfe/advanced-econometrics/Pattonpolitiswhite.pdf) | What range of results fits this record? | One series | Events that never happened in the sample | Yes, for ranges and SPA |
| [Lo](https://traders.studentorg.berkeley.edu/papers/The-Statistics-of-Sharpe-Ratios.pdf) (2002) and [cosine long-run variance](https://discovery.ucl.ac.uk/id/eprint/10160486/1/har_JBES_v8.pdf) (2018) | How much do related days widen the error? | One series | Stale prices | Yes, the second standard error |

## The wording trap

A p-value, a probabilistic Sharpe or a Deflated Sharpe is the chance of a result this good *if there were no edge*. It is not the chance there's no edge. Two of the papers above slip on this in their own text.

Example: a yearly Sharpe of 1.0 over 5 years has a probabilistic Sharpe of 98.7%. If 1 in 10 ideas works, the chance it's luck is still about 58% on the first try and 99% after 100 different tries.

To say "chance it's luck" you need a starting assumption. Ours is on screen beside the number and can be changed:

- **1 in 10 ideas like this has a real edge.** This is a judgement, not a measurement. Studies of published stock factors allow more. Studies of day traders allow [far less](https://faculty.haas.berkeley.edu/odean/papers/Day%20Traders/Day%20Trading%20Skill%20110523.pdf): under 1% are predictably profitable. The closest population, [888 Quantopian algorithms](https://c.mql5.com/forextsd/forum/208/All%20that%20Glitters%20Is%20Not%20Gold%20-%20Comparing%20Backtest%20and%20Out-of-Sample%20Performance%20on%20a%20Large%20Cohort%20o.pdf), had backtest Sharpes that barely predicted later ones (R² 0.02).
- **Real edges are usually small.** A half-bell-curve on the yearly Sharpe with a middle value of 0.67. That is generous: Harvey, Liu and Zhu put the average real factor at 0.44. A stricter setting halves it.
- **If the idea works, one version of it carries the edge.** This is the cautious choice, and it matters most. With 100 versions and a z of 3, it gives 97% luck. If all versions share the edge and move together, 55%. So people can say their versions were small tweaks, which lowers the number of separate tries.

## The decision

1. Work out how many standard errors the average is above zero, two ways: adjusted for skew and fat tails, and adjusted for related days. Keep the lower one.
2. Turn that, the length of the record and the number of separate tries into a chance of luck. Held-out data that was looked at once is pooled in, because both stretches share one true edge.
3. In this order: **probably luck** if it loses money; **not enough data** below 30 results; **looks real** at 10% or less; **probably luck** below the luck line; **not enough data** when even a strong strategy (Sharpe 2) would usually fail on a record this short as a first try, which is just under three years; **probably luck** over 70%; otherwise **could easily be luck**. More tries can never improve the verdict.

`npm run calibrate` tests exactly this rule. The results are in the README and on the method page.

## Input limits

One series can't give a probability of backtest overfitting or a Reality Check. Both need the returns of every version. The site offers them only when several versions are uploaded side by side.

No results file can show look-ahead, survivorship or bad fills. The site lists warning signs and says that's all they are.

## What traders have and struggle with

- They [don't know how many versions they tried](https://quant.stackexchange.com/questions/85879/deflated-sharpe-ratio-when-the-number-of-trials-is-unknown-bound-it-estimate-a). So the page shows where the verdict flips as that number rises.
- They [tune on held-out data](https://quant.stackexchange.com/questions/50806/backtest-overfitting-in-sample-vs-out-of-sample) and still call it held out. So we ask whether they looked once.
- They [judge on a few dozen trades](https://www.mql5.com/en/forum/523289), and trades opened together count as many. So trades closed on one day are counted together.
- They [can't read academic output](https://quant.stackexchange.com/questions/75833/pbo-algorithm-the-probability-of-backtest-overfitting-paper). So there's one plain verdict, with the maths a click away.
- They [won't hand trading data to someone else's code](https://www.elitetrader.com/et/threads/best-python-framework-for-ib.336925/). So everything runs in the browser.
- What they have: mostly [TradingView's list of trades](https://www.tradingview.com/support/solutions/43000613680-how-to-export-strategy-data/), MetaTrader reports, broker CSVs, and return series from Python.

Reddit blocked direct reading, so Reddit findings come from search snippets only.

## Other tools

- [overfit-gauntlet](https://pypi.org/project/overfit-gauntlet/), [deflated-sharpe](https://pypi.org/project/deflated-sharpe/) and [falsify-quant](https://pypi.org/project/falsify-quant/): Python packages. They need code, and at least one mixes yearly and daily Sharpes in a way that flips its own example.
- [pbo](https://cran.r-project.org/package=pbo) for R: PBO only, and needs every version.
- [Berkeley Lab's demo](https://datagrid.lbl.gov/backtest/): shows overfitting on made-up data. It was offline when we checked.
- Hosted calculators take either trades with no allowance for tries, or returns with no trades. None we found shows a starting assumption.

**What we do better:** trades and returns in one place, nothing uploaded, a stated assumption instead of a mislabelled p-value, the answer for an unknown number of tries, and published error rates.

**What they do better:** falsify-quant can catch look-ahead because it runs the strategy. StrategyQuant and Build Alpha re-test rules on other markets and nearby settings. A results file can't do either.
