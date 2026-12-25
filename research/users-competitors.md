# User & Competitor Research: Browser-Only Backtest Luck / Overfitting Checker

*Research date: December 24, 2026. Scope: user workflows & skepticism (Part A), open-source and hosted competitors (Part B), and visual/explanatory design references (Part C).*

---

## Part A: Users — How Traders Judge Backtests, What They Have, and What They Distrust

### Synthesis: Key Patterns Across Communities

- **Core struggle:** Traders know a smooth backtest curve is easy to manufacture, yet they lack a fast, trustworthy way to quantify *"how likely is this just luck?"* Once a strategy shows strong headline numbers (win rate, profit factor, raw Sharpe, equity multiple), they struggle to separate genuine edge from small-sample luck, regime concentration, correlated entries, and unlogged parameter searches.
- **Exact language they use:** *"good enough to go live?"*, *"fear that I'm fooling myself"*, *"is this EA overfit or good to go?"*, *"curve-fitted"*, *"printing money in the backtest"*, *"judged on a few dozen trades"*, *"independent bets, not trades"*, *"count how many versions you tried"*, *"sanity test"*.
- **Typical trade counts:**
  - **Naive / early retail backtests:** 16–50 trades (often a "few dozen" trades with 70%+ win rates, where removing 1–2 big winners or one month flips the result).
  - **Community rule-of-thumb floor:** 100–300 trades across multiple years and regimes (including at least one quiet/range-bound year).
  - **Quant / statistical significance reality:** 400–900+ independent trades for modest per-trade edges ($t > 2$ to $t > 3$ under Harvey's multiple-testing bar).
  - **Hidden trap at high $N$:** Intraday bots with 1,000+ trades compressed into a few weeks or clustered around the same price spike, which behave like far fewer independent observations.
- **Files they actually have:**
  - **TradingView:** Strategy Tester → *List of Trades* CSV (paid plans; exported separately from *Performance Summary*), or full Strategy Report XLSX.
  - **MetaTrader 4 / 5:** Strategy Tester HTML/XML/CSV reports and closed trade histories.
  - **Desktop retail platforms (NinjaTrader, TradeStation, MultiCharts):** Closed trade P&L CSV exports (one row per trade with net P&L in account currency).
  - **Python / QuantConnect / custom engines:** 1-D periodic return CSVs (daily/hourly/bar returns) or trade logs exported from pandas/LEAN.
  - **Broker statements / journals:** Raw fill/trade CSVs (IBKR, Tradovate, crypto exchange fills).
- **What they distrust in tools:**
  1. **Uploading strategy logic or proprietary trade/return data to third-party servers** (fear of IP leakage, front-running, or unvetted remote code).
  2. **Black-box verdicts and un-auditable math** (explicit preference for transparent/open-source formulas they can check).
  3. **Headline metric flattery & single-metric confirmation** (if a backtest looks good on Sharpe, naive t-stat and p-value will flatter it too).
  4. **Tools that ignore real execution friction** (spread, commission, slippage, intra-bar fill ambiguity in TradingView/simulated MT5 ticks).
  5. **P-hacking via hidden re-runs** (tweaking parameters on OOS/walk-forward PnL curves until the score turns green).

---

### Concrete Findings (15 Real Threads & Sources)

> *Verification key:* **[Full page read]** = fetched full thread/API body directly. **[Search snippet only]** = site blocked direct automated fetch (e.g., Reddit HTTP 403); link and topic verified via search results, no unverified body text quoted.

1. **Unknown trial count $N$ is the #1 blocker to using Deflated Sharpe** — *Quant StackExchange* **[Full page read]**
   - Link: https://quant.stackexchange.com/questions/85879/deflated-sharpe-ratio-when-the-number-of-trials-is-unknown-bound-it-estimate-a
   - Quote: *"Only part of that search was logged, so I know a lower bound on the number of trials"* (17 words)
   - Takeaway: Even informed quants do not know their exact $N$ and have correlated variants; the top answer notes DSR *"asks you to feed in the number of trials as if it were known."* Showing a break-even $N$ curve or sensitivity band solves a real pain point.

2. **Traders mistake iterative walk-forward / OOS tweaking for true out-of-sample proof** — *Quant StackExchange* **[Full page read]**
   - Link: https://quant.stackexchange.com/questions/50806/backtest-overfitting-in-sample-vs-out-of-sample
   - Quote: *"the problem is that you adjust your model based on the PnL curve."* (13 words)
   - Takeaway: Users need clear warnings that re-testing after tweaking turns "out-of-sample" data into contaminated validation data.

3. **1,000 trades over a few weeks fools traders into assuming statistical significance** — *Quant StackExchange* **[Full page read]**
   - Link: https://quant.stackexchange.com/questions/69384/can-a-losing-algo-strategy-be-good-if-it-was-winning-for-1000-trades
   - Quote: *"runs for 1000 trades and makes a 10% profit (over a few weeks of candles)"* (15 words)
   - Takeaway: Raw trade count without time-span, autocorrelation, and start-date stability checks gives false confidence.

4. **Single-metric tests all flatter the same overfit backtest** — *Quant StackExchange* **[Full page read]**
   - Link: https://quant.stackexchange.com/questions/10666/backtesting-period
   - Quote: *"if anything looks good on one parameter, e.g. Sharpe ratio, it will look good on t-stat, p-value"* (17 words)
   - Takeaway: Asking *"what timeframe/trade size leads to a statistically significant result"* (~250 trades/yr), veterans warn that showing naive Sharpe + t-stat + p-value together is redundant unless you penalize multiple testing and inspect regime/sub-period stability.

5. **Academic overfitting outputs (`p_bo`, `slope`, `ar^2`, `p_loss`) confuse even quant-literate users** — *Quant StackExchange* **[Full page read]**
   - Link: https://quant.stackexchange.com/questions/75833/pbo-algorithm-the-probability-of-backtest-overfitting-paper
   - Quote: *"I would like to know if I am interpreting the calculation result correctly."* (13 words)
   - Takeaway: Raw statistical outputs without plain-English directionality and visual explanation cause users to second-guess whether `1.0` is good or catastrophic.

6. **Retail backtests judged on a few dozen trades; clustered trades inflate $N$** — *MQL5 Forum* **[Full page read]**
   - Link: https://www.mql5.com/en/forum/523289
   - Quote (OP): *"I keep seeing gold strategies judged on a few dozen trades, and the results swing a lot"* (17 words)
   - Quote (Reply): *"Count independent bets, not trades: ten positions opened on the same gold spike are closer to one observation"* (18 words)
   - Takeaway: Traders explicitly recognize that outlier winners and clustered entries overstate effective sample size — and approximate independent bets by counting active trading days or using block bootstrap.

7. **Headline backtest metrics fail live; traders want stability & friction stress tests** — *MQL5 Forum* **[Full page read]**
   - Link: https://www.mql5.com/en/forum/524331
   - Quote: *"the headline metrics (net profit, win rate, even profit factor) are usually the least reliable indicators"* (16 words)
   - Takeaway: Experienced EA builders distrust net profit, win rate, and profit factor; they look for regime stability, multi-year sample size, and survival under added spread/slippage.

8. **Retail EA developers struggle to tell whether a multi-year split is overfit** — *MQL5 Forum* **[Full page read]**
   - Link: https://www.mql5.com/en/forum/488484
   - Quote: *"Hello, I'm not sure about this EA being overfit or not. How do you go about evaluating overfitting?"* (18 words)
   - Takeaway: Even when traders split 4 years of MT5 data year-by-year, they still don't know how to grade overfitting—and replies immediately flag missing spread/slippage checks on thin per-trade edges (7.42 EUR diff between avg win and avg loss).

9. **Impressive backtest equity curves trigger fear of self-deception before going live** — *QuantConnect Forum* **[Full page read]**
   - Link: https://www.quantconnect.com/forum/discussion/15725/when-is-a-strategy-quot-good-enough-quot-to-go-live/
   - Quote: *"The equity result ($10,000 → $138,641.62) looks promising but I fear that I'm fooling myself somehow."* (16 words)
   - Takeaway: The exact emotional moment a user arrives at our tool: a great-looking curve paired with anxiety that they missed a hidden flaw or got lucky.

10. **Users want PSR/DSR as a fast "sanity test" and trust auditable/open implementations** — *QuantConnect Forum* **[Full page read]**
    - Link: https://www.quantconnect.com/forum/discussion/6483/probabilistic-sharpe-ratio/
    - Quote: *"I also find it comforting that Lean is opensource, so I can check the implementation and their test cases."* (19 words)
    - Takeaway: Showing exact formulas, transparent Bayesian priors, and open-source/inspectable client-side code directly earns quant trust.

11. **Strong distrust of passing trading/financial data through third-party software** — *Elite Trader* **[Full page read]**
    - Link: https://www.elitetrader.com/et/threads/best-python-framework-for-ib.336925/
    - Quote: *"don't trust code that you expect to pass order/financial information through that is owned by someone else."* (17 words)
    - Takeaway: Zero-upload, browser-only execution ("nothing leaves your tab", verifiable in DevTools Network tab) directly addresses deep trader paranoia about leaking proprietary performance/trade logs.

12. **Filter-stacking creates "overfit city" without beginners realizing why** — *Elite Trader* **[Full page read]**
    - Link: https://www.elitetrader.com/et/threads/how-many-of-you-need-to-learn-coding-to-work-with-data.367709/page-7
    - Quote: *"You tweak enough filters and it looks like you're printing money in the backtest, but it's nonsense"* (17 words)
    - Takeaway: Many retail traders genuinely do not grasp why testing combinations of moving averages, VWAP, and market-cap filters manufactures fake alpha — interactive visuals of the multiple-testing null directly teach this intuition.

13. **Backtesting misused as a search engine rather than a falsification check** — *Elite Trader* **[Full page read]**
    - Link: https://www.elitetrader.com/et/threads/a-real-edge-hardly-requires-any-testing.339841/page-8
    - Quote: *"backtesting is not a research tool. Backtesting is a sanity check on a strategy."* (14 words)
    - Takeaway: Aligns with framing our product explicitly as a **prosecutor / sanity check**, not an optimizer.

14. **TradingView "List of Trades" CSV is the dominant retail export artifact, with separate tab exports** — *TradingView Support* **[Full page read]** (corroborated by *r/TradingView* `1rzwamf` & *r/algotrading* `hr4ukp`, **[Search snippet only]**)
    - Link: https://www.tradingview.com/support/solutions/43000613680-how-to-export-strategy-data/
    - Snippet-only corroboration: https://www.reddit.com/r/TradingView/comments/1rzwamf/tradingview_strategy_csv_export_what_exactly_is/
    - Quote (TradingView docs): *"you can use the export feature to download it as a CSV file."* (13 words)
    - Takeaway: TradingView exports *List of Trades* separately from *Performance Summary* (on paid plans) or full XLSX reports; auto-parsing TradingView's exact CSV column layout (including paired Entry/Exit rows!) is a massive real-world UX win.

15. **Live trade scarcity pushes traders toward Bayesian updating; small-sample 70% win-rate backtests fail** — *Reddit `r/algotrading` & `r/Daytrading`* **[Search snippet only — Reddit blocked direct HTTP fetch with 403]**
    - Links:
      - https://www.reddit.com/r/algotrading/comments/1tax1bz/how_many_live_trades_does_it_actually_take_before/ (`[search snippet only]`)
      - https://www.reddit.com/r/Daytrading/comments/1uzbeq4/my_backtest_data_was_saying_70_win_rate_and_16k/ (`[search snippet only]`)
      - https://www.reddit.com/r/Daytrading/comments/1tqzdvf/3_tests_that_catch_an_overfit_backtest_in_the/ (`[search snippet only]`)
      - https://www.reddit.com/r/algotrading/comments/1xz9z7t/how_i_stopped_fooling_myself_with_backtests_and/ (`[search snippet only]`)
    - Quote (verbatim thread title from URL/search): *"My backtest data was saying 70% win rate"* (8 words, from title slug / search summary; body not directly readable due to 403).
    - Takeaway: Retail traders experience sharp whiplash between 20–50-trade backtests (or 3–4 live trades/week) and statistical power, making Bayesian "chance it's luck" updating with an explicit prior especially resonant.

---

## Part B: Competitors — Code, Pages, Math, Privacy, and Gaps

All open-source packages below were inspected directly from PyPI metadata and raw GitHub source files; hosted tools were inspected directly from their live web pages and HTML/JS.

### 1. Open-Source Packages & Academic Demos

#### `overfit-gauntlet` (PyPI v0.1.0, MIT)
- **Link:** https://github.com/TenseUp/overfit-gauntlet (PyPI: https://pypi.org/project/overfit-gauntlet/)
- **What it does:** Python library + CLI (`gauntlet run`, `gauntlet lint`) that acts as a "prosecution" against a 1-D return series (PSR, DSR, stationary block-bootstrap Sharpe CI, sign-permutation p-value, bootstrap-vs-zero p-value, expanding walk-forward OOS, purged & embargoed k-fold CV, optional fee-stress test, Benjamini-Hochberg FDR) plus a static AST lookahead linter for Python backtest code. Outputs `VALIDATED`, `WEAK`, or `NOT_VALIDATED`.
- **Input needed:** 1-D numeric column of periodic returns (CSV via CLI or `numpy` array in Python), optional `costs` column, `ann` (default 252), `n_trials` (default 1), optional `var_sr_trials`.
- **Price:** Free (MIT open-source).
- **Data leaves browser?** No — local Python CLI/library (no web UI).
- **What it gets wrong or leaves out (verified in `stats.py`, `validate.py`, `cli.py`):**
  - `walk_forward_oos` and `purged_kfold_cv` (`validate.py`) just slice an *already-generated* 1-D return series into folds and compute Sharpe per slice—there is no actual model refitting, so it measures temporal consistency rather than true refit OOS generalization.
  - CLI (`cli.py`) only parses a single raw numeric column (`float(cell)`); it does **not** parse trade lists, timestamps, currency symbols, or TradingView/MT5 CSVs.
  - No Bayesian posterior ("chance it's luck"), no visual plots/browser UI, no sensitivity sweep over unknown `n_trials`.
  - Good catch in its code: explicitly avoids the `V = 1.0` per-period DSR variance footgun by defaulting to `v = 1/(n-1)`.

#### `deflated-sharpe` (PyPI v0.1.0, Apache-2.0)
- **Link:** https://github.com/mnemox-ai/deflated-sharpe (PyPI: https://pypi.org/project/deflated-sharpe/)
- **What it does:** Zero-dependency Python package offering `deflated_sharpe_ratio()`, `min_backtest_length()`, `benjamini_hochberg()`, and a live `RegimeDecayDetector` (Bayesian win-rate decay + 1.5x MDD breach + Mahalanobis OOD check).
- **Input needed:** Summary scalars only (`observed_sr`, `num_trials`, `num_obs`, `skewness`, `kurtosis`); for live decay, `StrategyBaseline` + per-trade `TradeResult` and 3-tuple market features.
- **Price:** Free (Apache-2.0 open-source).
- **Data leaves browser?** No — local Python library (no web UI).
- **What it gets wrong or leaves out (verified in `src/deflated_sharpe/gates.py`):**
  - **Severe scale bug in `gates.py`:** The docstring and README Quick Start tell users to pass an **annualized** Sharpe (`observed_sr=2.0, num_trials=1000, num_obs=252`), yet line 485 computes `sr_max = e_z_max * sqrt(1/(num_obs - 1))` and line 490 computes `se_sr` on a **per-period (non-annualized)** scale without de-annualizing `observed_sr`! For their own Quick Start example (`SR=2.0`, `M=1000`, `T=252`), `gates.py` outputs `z = +16.49` (`p ≈ 0.0000`, "strong alpha"), whereas properly converting `2.0 / sqrt(252) = 0.126` yields **`z = -1.12` (`p = 0.869`, pure noise)** — the exact opposite verdict.
  - Returns `(z_score, 1 - Phi(z))` and labels the z-score `dsr`, whereas Bailey & López de Prado (2014) define DSR as the probability $\Phi(z) \in [0, 1]$.
  - Does not ingest returns or trade CSVs, has no bootstrap/permutation test, and has no UI.

#### `falsify-quant` (PyPI v0.1.4, AGPL-3.0)
- **Link:** https://github.com/falsify-quant/falsify (PyPI: https://pypi.org/project/falsify-quant/)
- **What it does:** Adversarial Python CLI + local single-file browser GUI (`falsify-quant-gui`) that runs 6 "prosecution" checks on a strategy + parameter grid: causality/lookahead (fatal gate), cost breakeven, DSR deflation, CSCV/PBO, price/return permutation test, and regime concentration. Combines non-fatal scores via a **weighted geometric mean** (0–100) into bands (`SURVIVED`, `PLAUSIBLE`, `UNPROVEN`, `LIKELY OVERFIT`, `NO EDGE FOUND`, `BROKEN`), plus tamper-evident verdict attestations (`--attest`) and a stateful trial counter in the GUI so re-runs increment $N$.
- **Input needed:** An executable Python strategy file defining `strategy(bars, ...)` and a `GRID` dict, plus OHLCV price history (`--symbol` or `--csv prices.csv`). Optional SQLite `trader.db` live-bot telemetry adapter (`adapters.py`).
- **Price:** Free (AGPL-3.0 open-source).
- **Data leaves browser?** Runs locally via Python/localhost server (unless fetching `--symbol` market prices online).
- **What it gets wrong or leaves out (verified in `cli.py`, `prosecute.py`, `score.py`, `adapters.py`):**
  - **Cannot analyze an existing backtest return series or trade CSV** (e.g., from TradingView, MT5, NinjaTrader, or discretionary journals) — you must rewrite your strategy in Python conforming to its `Bars -> target weights` API.
  - Arbitrary heuristic squashing (`_squash(x, midpoint)`) and ad-hoc geometric weights (`1.3`, `1.2`, `0.8`) produce an opaque 0–100 score rather than a calibrated Bayesian probability of luck.
  - Requires local Python installation (`pip install`).

#### R `pbo` Package (CRAN v1.3.5, MIT)
- **Link:** https://cran.r-project.org/package=pbo (Source: https://github.com/mrbcuda/pbo)
- **What it does:** Computes Bailey et al.'s Probability of Backtest Overfitting (PBO) via Combinatorially Symmetric Cross-Validation (CSCV), plus IS-vs-OOS performance degradation, probability of OOS loss, stochastic dominance, and `lattice` plots.
- **Input needed:** A full $T \times N$ matrix/data.frame `m` of periodic returns for **all $N$ candidate trials**, even number of partitions $S$ evenly dividing $T$, and an R performance function `f` (e.g., `Omega` or `SharpeRatio`).
- **Price:** Free (MIT open-source).
- **Data leaves browser?** No — local R package (no web UI).
- **What it gets wrong or leaves out (verified in `R/pbo.R`):**
  - **Requires the full $T \times N$ returns matrix of every failed trial**, which almost no retail or TradingView/MT5 user has saved.
  - Line 446 computes `omega_bar_c <- os_rank / length(r_bar)` rather than `os_rank / (length(r_bar) + 1)`, so whenever the IS winner is also the OOS winner (`omega_bar_c == 1`), `logit = log(1/0) = Inf` and is hacked to `inf_sub = 6`.
  - No check that `t %% s == 0`; no DSR, no bootstrap CI, no trade-level input, no Bayesian probability, R-only workflow.

#### LBNL Backtest Overfitting Demonstration Tool (`datagrid.lbl.gov/backtest`)
- **Link:** `http://datagrid.lbl.gov/backtest` *(currently unreachable — DNS resolution fails as of Dec 2026)*; documented in Bailey, Ger, López de Prado, Sim & Wu's LBNL paper: https://sdm.lbl.gov/oapapers/ssrn-id2507040-bailey.pdf
- **What it does:** An educational web demo ("SEBO — Simple Example of Backtest Overfitting") hosted by LBNL's Scientific Data Management Group. Generated synthetic Gaussian random-walk prices, split them 50/50 into IS/OOS, exhaustively searched entry day-of-month (22 choices) × holding period × stop loss to maximize IS Sharpe, and plotted the IS vs. OOS collapse side-by-side.
- **Input needed:** 5 form parameters only (max holding period, max stop loss %, backtest length in days, Gaussian std dev, PRNG seed).
- **Price:** Free (academic demo).
- **Data leaves browser?** Yes — server-side Python program accepted form inputs and rendered result graphs (though no real user strategy data was ever accepted).
- **What it gets wrong or leaves out:**
  - **Dead/offline** (`datagrid.lbl.gov` fails DNS lookup).
  - Never accepted a trader's own returns or trade CSV; purely a synthetic random-walk toy demonstration.

---

### 2. Hosted Web Calculators & Commercial Robustness Platforms

#### Thuztra Backtest Checker & DSR Calculator *(Closest Direct Competitor)*
- **Links:** https://thuztra.com/backtest-checker | https://thuztra.com/deflated-sharpe-ratio | https://thuztra.com/pricing
- **What it does:** Free browser-only web tool (*"Is your backtest luck?"*) running 4 checks on periodic returns: PSR, MinTRL, centered block-bootstrap Monte Carlo (5,000 resamples), and DSR (assuming per-period trial variance $1/(T-1)$). Companion desktop app runs up to 9 curve-fit checks on user-supplied OHLCV CSV/Parquet files.
- **Input needed:** Pasted or uploaded CSV of **periodic returns only** (`Daily 252`, `Weekly 52`, `Monthly 12`, minimum 30 observations — explicitly not prices and not trade lists) + integer `N` (versions tried).
- **Price:** Web checker is Free (no signup). Desktop app: Free for 10 backtests/month; Paid membership $40/month, $100/quarter, or $320/year.
- **Data leaves browser?** Claims strictly client-side (*"Runs in this browser tab. Your returns and your file are not sent, stored or added to the page address"*); no server-posting `<form action>` in HTML. *(Next.js JS bundles not audited line-by-line.)*
- **What it gets wrong or leaves out:**
  - **No trade-list / platform CSV support** (cannot drop in a TradingView *List of Trades* CSV, MT4/MT5 export, or NinjaTrader trade list).
  - **No Bayesian "chance it's luck" probability** with visible prior — outputs 4 separate frequentist numbers ("There is no combined score"), leaving users to misinterpret PSR/DSR/p-value as posterior probability of skill.
  - Demands a single guessed integer `N` without an interactive break-even $N$ curve or trial-correlation control.
  - No trade-level concentration test (removing top 1–3 trades), no drawdown-sequence Monte Carlo, no regime-split check, and minimal explanatory visual storytelling.

#### Daru Finance — Deflated Sharpe Ratio Calculator
- **Link:** https://daru.finance/projects/deflated-sharpe
- **What it does:** Interactive browser DSR/PSR/MinTRL/MinBTL calculator with presets (Bailey & LdP 2014 paper examples), a "Paste data" tab alongside "Summary statistics", and a companion open-source Python package.
- **Input needed:** Summary scalars (annualized Sharpe, years, frequency, distinct trials, trial Sharpe variance, skewness, raw kurtosis, confidence) or pasted return data.
- **Price:** Free (no signup).
- **Data leaves browser?** Client-side Next.js calculator (no server-posting `<form action>` in HTML; JS chunks not audited line-by-line).
- **What it gets wrong or leaves out:**
  - Focused narrowly on DSR/PSR/MinBTL — no block bootstrap, no trade-list CSV parser, no Bayesian luck posterior, no equity/drawdown simulation.
  - Assumes users know or can estimate annualized variance of trial Sharpes (a parameter almost no retail trader tracks).

#### AuditZK — Free Deflated Sharpe Calculator
- **Link:** https://www.auditzk.com/tools/deflated-sharpe-ratio
- **What it does:** Clean browser DSR calculator that adds a **"How similar are your strategies?" ($\bar{\rho}$)** slider to compute effective independent trials $N_{\text{eff}} = N(1 - \bar{\rho}) + \bar{\rho}$, plus Z-score, threshold $SR_0$, and pass/fail at 95%. Lead-gen funnel into AuditZK's paid TEE (AMD SEV-SNP) cryptographic live track-record verification platform.
- **Input needed:** 6 manually typed summary scalars (annualized Sharpe, frequency Daily/Monthly, trading days, number of strategies, average correlation $\bar{\rho}$, skewness, kurtosis).
- **Price:** Calculator is Free (no signup); core TEE audit platform is commercial.
- **Data leaves browser?** Client-side Next.js calculator (no `<form>` POST; JS chunks not audited line-by-line).
- **What it gets wrong or leaves out:**
  - **Cannot upload or paste returns or trades at all** — user must manually calculate Sharpe, skewness, and kurtosis elsewhere.
  - Only supports Daily or Monthly frequencies; no bootstrap, no Bayesian posterior, no visual null distribution.

#### InsiderFinance / TotalFinance — Deflated Sharpe Ratio Calculator
- **Link:** https://www.insiderfinance.io/tools/deflated-sharpe-ratio-calculator
- **What it does:** Free browser calculator powered by `@insiderfinance/totalfinance` computing DSR, PSR, annualized Sharpe bar, observations needed for 95%, and a sensitivity table across $N \in \{1, 10, 50, 100, 500, 1000\}$.
- **Input needed:** 7 manually typed summary scalars (Sharpe, annualized/per-observation toggle, periods/year, observations, skewness, raw kurtosis, trials, trial variance).
- **Price:** Free (no signup; lead-gen for InsiderFinance options-flow SaaS).
- **Data leaves browser?** Client-side Next.js calculator (no `<form>` POST; embeds third-party ad/analytics pixels like Reddit/Twitter; JS chunks not audited line-by-line).
- **What it gets wrong or leaves out:**
  - **Summary scalars only** — no CSV drop, no paste returns, no trade-level analysis, no bootstrap/Monte Carlo, no Bayesian posterior.

#### Build Alpha — Free Online Monte Carlo Simulator & Desktop Suite
- **Links:** https://www.buildalpha.com/tools/monte-carlo-simulator/ | https://www.buildalpha.com/licensing/
- **What it does:**
  - *Free web tool:* Browser-only Monte Carlo simulator (reshuffling or resampling with replacement, up to 10,000 runs) outputting equity fan curves, drawdown percentiles, and ruin/drawdown breach odds.
  - *Desktop software:* Point-and-click strategy generator + robustness suite (Monte Carlo, Variance Testing, Vs. Random, Noise Test, walk-forward, code export to Pine Script / MT4 / MT5 / NinjaTrader / TradeStation / Python).
- **Input needed:** Web tool accepts **CSV upload** (auto-detecting profit column for NinjaTrader, TradeStation, MultiCharts, MetaTrader, Build Alpha), pasted trade P&L list, or Win Rate / Avg Win / Avg Loss scalars.
- **Price:** Web Monte Carlo tool is Free (no signup); Build Alpha desktop software is **$1,497 one-time lifetime license** (no free trial/demo).
- **Data leaves browser?** Web tool is **verified client-side** (inspected inline JS: uses `FileReader` + `window.BAT.parseCSV` locally with zero `fetch`/AJAX upload of trade data; states *"Your file is read in your browser and never uploaded"*). Desktop app runs locally.
- **What it gets wrong or leaves out (web tool):**
  - **Zero overfitting / multiple-testing math:** No DSR, no PSR, no trial-count penalty, no Bayesian "chance it's luck", no block bootstrap for autocorrelated returns.
  - Reshuffling/resampling trades with replacement assumes i.i.d. trades and tests *path/sequence risk*, NOT whether the strategy's mean edge is statistically distinguishable from luck after $N$ trials.
  - Does not explicitly target TradingView's paired Entry/Exit CSV format.

#### StrategyQuant X & QuantAnalyzer (Desktop)
- **Links:** https://strategyquant.com/pricing/ | https://strategyquant.com/quantanalyzer/ | https://strategyquant.com/quantanalyzer/pricing/
- **What it does:**
  - *StrategyQuant X:* Genetic strategy generator + advanced robustness suite (Monte Carlo trade/parameter/data perturbation, walk-forward matrix, multi-market checks).
  - *QuantAnalyzer:* Windows desktop backtest & live-statement analyzer (extensive metrics, What-If filters, Money Management simulator, Monte Carlo, Equity Control, Portfolio Master correlation builder).
- **Input needed:** Imported backtest/live trade reports (MT4/MT5, TradeStation, NinjaTrader, cTrader, Myfxbook, CSV) for QuantAnalyzer; market data + building blocks for SQ X.
- **Price:**
  - *StrategyQuant X:* Lifetime one-time **$1,290** (Starter, *without* advanced robustness tests), **$1,490** (Professional), **$2,900** (Ultimate, includes QuantAnalyzer Pro + lifetime data); 12-month installment plans available.
  - *QuantAnalyzer:* Free tier (capped at 30% of trades for Money Management & Equity Control, 4 strategies in Portfolio Master, 50 trades in Compare) or **Pro ($29/month** or lifetime license).
- **Data leaves browser?** Desktop Windows/Java software (local execution, requires install/license).
- **What it gets wrong or leaves out:**
  - Expensive ($1,290–$2,900 for SQ X) or Windows-only desktop install with heavy UI friction.
  - Focuses on Monte Carlo / What-If / portfolio optimization rather than modern multiple-testing statistics (DSR, effective $N$, Bayesian probability of luck).

#### TradeZella & BullishBrush — Free Online Monte Carlo Simulators
- **Links:** https://www.tradezella.com/tools/monte-carlo-simulator | https://bullishbrush.com/tools/monte-carlo-simulator/
- **What it does:** Simple browser-based equity-curve simulators projecting future equity fans, max drawdown, and risk of ruin from parametric win/loss assumptions.
- **Input needed:** Summary scalars ONLY (starting capital, win rate %, risk %, reward:risk or avg win/loss in R, trade count, ruin threshold, sim count). Neither accepts a CSV or actual trade/return series.
- **Price:** Free (lead-gen for TradeZella paid journal / BullishBrush Pro).
- **Data leaves browser?** No — pure client-side JS (`Math.random()`).
- **What it gets wrong or leaves out:**
  - **Toy models for backtest auditing:** They assume the trader's entered win rate and R:R are the *true* parameters (ignoring estimation error, skew/fat tails, autocorrelation, and multiple testing). They cannot answer *"is my backtest luck?"*

#### Portfolio Visualizer — Monte Carlo Simulation
- **Link:** https://www.portfoliovisualizer.com/monte-carlo-simulation
- **What it does:** Institutional-grade portfolio Monte Carlo simulator (historical returns, parameterized, statistical, GARCH, single-month/year/block/circular bootstrap) for multi-asset allocations and retirement withdrawal survival.
- **Input needed:** Asset tickers/weights or uploaded CSV/XLS of portfolio weights/returns, cashflow/withdrawal parameters.
- **Price:** Freemium (free basic access with limits; paid plans for full history/exports).
- **Data leaves browser?** **Yes** — verified in HTML (`<form action="monte-carlo-simulation#analysisResults" method="post" enctype="multipart/form-data">` and `action="import" method="POST"`). Uploaded files and inputs are posted to Portfolio Visualizer's servers.
- **What it gets wrong or leaves out:**
  - Built for long-horizon buy-and-hold asset allocations, not active trading strategies or trade-list backtests.
  - No DSR, no multiple-testing correction, no Bayesian luck probability, and server-side upload fails trader privacy expectations.

---

### Competitor Comparison Matrix

| Competitor | Type | Accepts Returns / Trade CSV? | DSR / Multiple Testing? | Bootstrap / MC? | Bayesian "Chance It's Luck"? | Price | Data Leaves Browser? |
|---|---|---|---|---|---|---|---|
| **Thuztra Backtest Checker** | Web | Periodic returns CSV/paste (**no trades**) | Yes (DSR, assumes $V=\frac{1}{T-1}$) | Yes (block bootstrap) | No | Free (app $40/mo) | No (claimed) |
| **Build Alpha MC Tool** | Web | Trade P&L CSV/paste + scalars | No | Yes (reshuffle / resample) | No | Free (app $1,497) | No (verified JS) |
| **Daru Finance DSR** | Web | Scalars + paste data | Yes (DSR/PSR/MinBTL) | No | No | Free | No (claimed) |
| **AuditZK DSR** | Web | Scalars only | Yes (DSR + $\bar{\rho}$ $N_{\text{eff}}$) | No | No | Free (TEE paid) | No (claimed) |
| **InsiderFinance DSR** | Web | Scalars only | Yes (DSR + $N$ table) | No | No | Free | No (claimed) |
| **TradeZella / BullishBrush** | Web | Scalars only | No | Yes (parametric coin-flip) | No | Free | No (verified JS) |
| **Portfolio Visualizer MC** | Web | Portfolio tickers / CSV | No | Yes (block/circular) | No | Freemium | **Yes (HTTP POST)** |
| **`overfit-gauntlet`** | PyPI | 1-D returns CSV/array | Yes (PSR, DSR, BH) | Yes (block boot + sign perm) | No | Free (MIT) | Local Python |
| **`deflated-sharpe`** | PyPI | Scalars only | Yes (**scale bug in `gates.py`**) | No | Live win-rate decay only | Free (Apache-2.0) | Local Python |
| **`falsify-quant`** | PyPI | **Python strategy code + prices** | Yes (DSR + PBO + perm) | Yes (price perm) | No (0–100 geom. score) | Free (AGPL-3.0) | Local Python/GUI |
| **R `pbo`** | CRAN | Full $T \times N$ trial matrix | Yes (CSCV/PBO only) | No | No | Free (MIT) | Local R |
| **LBNL BODT** | Web | Synthetic demo only | Demo only | No | No | Free | **Offline (DNS fail)** |
| **StrategyQuant / QA** | Desktop | MT4/5, NT, TS, CSV | No (MC/WFA focus) | Yes (rich MC) | No | $0–$2,900 | Local Windows |

---

### Honest Assessment: Ours vs. Competitors

#### What Ours Could Do Better
1. **Unify trade-list ingestion AND modern overfitting statistics in one zero-upload browser tool:** Today, browser tools split into *either* trade-CSV Monte Carlo shufflers with zero multiple-testing math (Build Alpha) *or* periodic-return/scalar DSR calculators that reject trade lists (Thuztra, Daru, AuditZK, InsiderFinance). Auto-parsing TradingView *List of Trades* CSVs, MT4/MT5 exports, NinjaTrader/TradeStation trade lists, and periodic return CSVs in-browser fills a glaring gap.
2. **Directly answer "What's the chance this is luck?" with a visible, interactive Bayesian prior:** Nobody in the web landscape pairs DSR + block bootstrap with an explicit Bayesian posterior (e.g., *"Given your prior skepticism that X% of tested ideas have real edge, your posterior chance this is luck is Y%"*) — eliminating the classic p-value/DSR misinterpretation while making the assumption visible and adjustable.
3. **Solve the "unknown $N$" problem visually:** Instead of forcing a single guessed trial count (which Quant SE users hate), show an interactive **break-even $N$ curve** + correlation slider ($\bar{\rho} \to N_{\text{eff}}$ like AuditZK) so users immediately see *"this backtest survives up to ~14 hidden trials, then luck explains it."*
4. **Add high-signal post-hoc diagnostics traders actually ask for:** Top-trade concentration ("remove your 3 best trades"), effective independent bets / trade-clustering check (MQL5's #1 complaint), sub-period / calendar-year stability, and a simple per-trade slippage/fee haircut slider.
5. **Explain *why* with visual clarity (and zero sign-up / verifiable offline privacy):** Show the null distribution of "best of $N$ random traders" alongside the user's strategy so non-PhDs *feel* multiple-testing inflation instead of staring at a table of Greek letters.

#### What Others Do Better Than Us (Honest Limitations of a Browser-Only Drop-In Tool)
1. **Detecting lookahead bias and code-level data leaks:** `falsify-quant` (withholding future bars dynamically) and `overfit-gauntlet` (static AST linter) can catch a 1-bar peek outright. A browser tool seeing only finished returns or trades **cannot detect lookahead bias, survivorship bias, or fill-model bugs** baked into the CSV.
2. **True PBO (CSCV) and parameter-plateau testing:** `falsify-quant`, R `pbo`, StrategyQuant X, and Build Alpha desktop evaluate the *entire search grid* ($T \times N$ matrix or neighboring parameter surface). From a single dropped-in return/trade file, we cannot observe the discarded trials' actual cross-trial variance $V$ or test whether neighboring parameters form a plateau vs. a fragile spike.
3. **Execution-realistic simulation and multi-market re-testing:** StrategyQuant X, Build Alpha, and Thuztra desktop can re-run strategy rules on out-of-sample tickers, different asset classes, and real tick/bar price histories. We can only apply post-hoc fee/slippage haircuts to existing trades.
4. **Automated trial-count enforcement:** `falsify-quant-gui` and the Thuztra desktop app automatically remember how many times the user re-ran a strategy so they cannot silently p-hack the validator; a stateless browser tool relies on user honesty (unless we optionally keep a localStorage session counter with a clear nudge).
5. **Cryptographic live-record attestation & portfolio construction:** AuditZK verifies live broker returns inside hardware enclaves (TEE) for investor due diligence; QuantAnalyzer builds multi-strategy uncorrelated portfolios. Neither is our job.

---

## Part C: Look — 5 Strong Current Websites for Clean Explanatory Visuals (Non-Trading-Terminal)

All 5 sites were verified live (HTTP 200) on December 24, 2026.

1. **Bartosz Ciechanowski — *Mechanical Watch* (Interactive Technical Essays)** — https://ciechanow.ski/mechanical-watch/
   - *What to learn:* Pair serene, book-grade typography and generous whitespace with responsive, tactile interactive 3D canvases where every slider directly demonstrates the physical mechanism behind the prose rather than acting as decorative eye candy.

2. **Seeing Theory (Brown University)** — https://seeing-theory.brown.edu/
   - *What to learn:* Make probability distributions, sampling error, and Bayesian updating feel immediate by letting users drag priors and parameters directly on minimalist, uncluttered canvases with tight color discipline.

3. **Brendan Bycroft — *LLM Visualization*** — https://bbycroft.net/llm
   - *What to learn:* Use clean WebGL 3D space with a calm guided walkthrough and synchronized step highlights to make a multi-step mathematical pipeline legible at a glance without overwhelming the viewport.

4. **Sam Rose — *Bloom Filters* (Visual CS Guides)** — https://samwho.dev/bloom-filters/
   - *What to learn:* Structure complex statistical trade-offs as a progressive, scroll-paced interactive narrative where a single clean visual evolves step-by-step alongside plain-spoken, jargon-free copy.

5. **The Pudding** — https://pudding.cool/
   - *What to learn:* Master scrollytelling editorial pacing—anchoring each analytical takeaway to one focused chart state, crisp direct annotations (instead of noisy legends), and narrative clarity that builds to an unmistakable conclusion.

---

## What Could Not Be Verified

- **Reddit post bodies (`r/algotrading`, `r/Daytrading`, `r/quant`, `r/TradingView`):** Direct automated HTTP requests to `reddit.com` returned `HTTP 403 Blocked`. Consequently, Reddit threads listed in Part A (#14–15) are explicitly marked `[search snippet only]`; links and topics came from search results, and no unverified post-body quotes were invented.
- **LBNL Backtest Overfitting Demonstration Tool (`datagrid.lbl.gov/backtest`):** DNS resolution failed (`getaddrinfo failed`) and the Wayback Machine CDX archive request timed out; its functionality, inputs, and server-side Python architecture were verified from the authors' official LBNL paper PDF (`sdm.lbl.gov/oapapers/ssrn-id2507040-bailey.pdf`), not from interacting with a live server.
- **Client-side network silence of Next.js web calculators (`thuztra.com`, `daru.finance`, `auditzk.com`, `insiderfinance.io`):** Verified absence of server-posting HTML forms and read their explicit browser-only privacy statements (and confirmed inline client-side `FileReader` JS on Build Alpha MC and server-side `method="post"` forms on Portfolio Visualizer), but did not de-minify every Next.js JS bundle or capture live browser network traffic to cryptographically verify zero telemetry beacons.
- **Paid desktop applications (`StrategyQuant X`, `QuantAnalyzer Pro`, `Build Alpha` desktop, `Thuztra` desktop):** Verified pricing tiers and feature matrices from official live pages, but did not purchase, install, or run the desktop binaries locally. Additionally, QuantAnalyzer Pro's exact one-time lifetime price did not render in static HTML (only the `$29/month` subscription price was visible without JS interaction).
- **Switch Markets Monte Carlo Simulator:** The previously indexed URL (`switchmarkets.com/tools/monte-carlo-simulator`) returned `HTTP 404` and was excluded from the verified competitor table.
