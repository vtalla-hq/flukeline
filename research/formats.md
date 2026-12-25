# Backtest & Trade Export Format Specification

Research specification for browser-side parsing of trader backtest and broker exports. Every verified schema, header, and quirk below cites the primary source (official vendor docs, library source code, or open-source parser/fixture repository) inspected directly. Items not directly verified from a raw export or authoritative source are explicitly marked **UNVERIFIED**.

---

## Sample Files Provenance

All 23 files in `research/samples/` are **faithfully reconstructed synthetic samples** (12–17 trades each, zero real account numbers or personal names), constructed directly from the verified primary-source schemas and fixtures cited below.

| Sample File | Status | Format / Variant | Trades / Rows |
|---|---|---|---|
| `samples/tradingview_list_of_trades_new.csv` | Faithfully reconstructed | TradingView Strategy Tester 2025/2026 CSV (UTF-8 BOM, Unicode minus `−`, newest-first, exit-before-entry, 1 open trade) | 15 closed + 1 open (32 rows) |
| `samples/tradingview_list_of_trades_legacy.csv` | Faithfully reconstructed | TradingView Strategy Tester pre-2024 CSV (`Date/Time`, `Contracts`, `Profit USD`, `Cum. Profit USD`, `Run-up`, `Drawdown`) | 12 closed (24 rows) |
| `samples/tradingview_strategy_report.xlsx` | Faithfully reconstructed | TradingView Strategy Tester XLSX (`List of trades` verified; companion sheets `Performance`, `Properties` — see UNVERIFIED note) | 15 closed (30 rows) |
| `samples/mt4_strategy_tester.html` | Faithfully reconstructed | MetaTrader 4 Strategy Tester HTML (`windows-1252`) | 15 closed (31 op rows) |
| `samples/mt4_account_statement.html` | Faithfully reconstructed | MetaTrader 4 Account Statement HTML (`windows-1252`, `Closed Transactions:`, balance row `colspan="10"`) | 15 closed + 1 balance |
| `samples/mt5_tester_report.html` | Faithfully reconstructed | MetaTrader 5 Strategy Tester HTML (**UTF-16LE with BOM**, `Settings`, `Results`, `Orders`, `Deals`, `balance` + `in`/`out`/`in/out`) | 17 closed (34 deals + 1 balance) |
| `samples/mt5_history_report.xlsx` | Faithfully reconstructed | MetaTrader 5 Trade History Report XLSX (single-sheet `Positions`, `Orders`, `Deals`, `Results`) | 15 closed |
| `samples/quantconnect_backtest_result.json` | Faithfully reconstructed | QuantConnect / LEAN JSON (camelCase, `Candlestick` 5-element arrays + `Return` 2-element arrays, `totalPerformance.closedTrades`) | 15 closed |
| `samples/quantconnect_backtest_result_legacy.json` | Faithfully reconstructed | QuantConnect / LEAN legacy JSON (PascalCase, `{x, y}` points, `Daily Performance`, singular `Symbol`) | 15 closed |
| `samples/quantconnect_trades.csv` | Faithfully reconstructed | QuantConnect `trades.csv` (`/backtests/export/trades`) | 15 closed |
| `samples/quantconnect_orders.csv` | Faithfully reconstructed | QuantConnect `orders.csv` (`/backtests/export/orders`, fills only) | 30 orders |
| `samples/backtrader_writer.csv` | Faithfully reconstructed | `backtrader` `bt.WriterFile(csv=True)` with `===` framing and trailing analyzer summary | 12 closed across 45 bars |
| `samples/backtesting_py_trades.csv` | Faithfully reconstructed | `backtesting.py` `stats['_trades'].to_csv()` (v0.6+ with `Commission` & indicator cols) | 15 closed |
| `samples/backtesting_py_equity_curve.csv` | Faithfully reconstructed | `backtesting.py` `stats['_equity_curve'].to_csv()` | 40 bars |
| `samples/vectorbt_trades_readable.csv` | Faithfully reconstructed | `vectorbt` `pf.trades.records_readable.to_csv()` | 15 closed + 1 open |
| `samples/quantstats_returns.csv` | Faithfully reconstructed | `quantstats` / `pyfolio` daily decimal returns CSV | 40 trading days |
| `samples/ibkr_activity_statement.csv` | Faithfully reconstructed | Interactive Brokers Activity Statement multi-section CSV (`Trades`, `DataDiscriminator=Order`, `SubTotal`, `Total`) | 15 round-trips (30 fills) |
| `samples/ibkr_flex_trades.csv` | Faithfully reconstructed | Interactive Brokers Flex Query Trades CSV (`FifoPnlRealized`, `LevelOfDetail=EXECUTION`) | 15 round-trips (30 fills) |
| `samples/tradovate_performance.csv` | Faithfully reconstructed | Tradovate Performance Report CSV (pre-paired round-trips, `$(...)` negative PnL) | 15 closed |
| `samples/tradovate_orders.csv` | Faithfully reconstructed | Tradovate Orders CSV (fills only, includes `Canceled` row) | 30 filled + 1 canceled |
| `samples/ninjatrader_trades.csv` | Faithfully reconstructed | NinjaTrader 8 Trade Performance -> Trades CSV (23 columns) | 15 closed |
| `samples/thinkorswim_account_statement.csv` | Faithfully reconstructed | thinkorswim Account Statement multi-section CSV (UTF-8 BOM, `Cash Balance`, `Account Trade History` with leading blank col, `Profits and Losses`) | 15 round-trips (30 fills) |
| `samples/mt5_broker_history_semicolon.csv` | Faithfully reconstructed | MT-style broker semicolon-delimited CSV (European comma decimals) | 15 closed |

---

## Realized P&L vs Fills-Only Matrix

For statistical luck testing (bootstrap, permutation, Deflated Sharpe, Monte Carlo drawdown), formats that already contain **realized P&L per closed trade** or **equity/returns series** can be analyzed directly. **Fills-only** exports require FIFO/LIFO position reconstruction plus instrument contract multipliers (futures point values / forex lot sizes / option 100× multipliers).

| Platform / Format | Contains Realized P&L per Trade? | Contains Equity / Returns Series? | Notes |
|---|---|---|---|
| TradingView List of Trades (CSV / XLSX) | **Yes** (net of configured commission) | **Yes** (`Cumulative P&L`) | Deduplicate 2 rows per `Trade #`; exclude `Open` trades |
| MT4 Strategy Tester HTML | **Yes** (closing rows only; gross of commission unless modeled) | **Yes** (`Balance` on closing rows) | Ignore open/`modify` rows where `Profit` is blank |
| MT4 Account Statement HTML | **Yes** (`Closed Transactions`, gross `Profit` + `Commission` + `Taxes` + `Swap`) | Reconstructable from `balance` + trades | Exclude `Type=balance` rows from trade stats |
| MT5 Strategy Tester HTML (`Deals`) | **Yes** (on `out` / `in/out` / `out by` deals) | **Yes** (`Balance` column) | Net trade P&L = `Profit + Commission + Swap` (and `Fee` if present) |
| MT5 Trade History HTML / XLSX (`Positions` & `Deals`) | **Yes** (`Positions` = 1 row/closed trade; `Deals` = `out` rows) | **Yes** (`Balance` in `Deals`) | Prefer `Positions` for 1-row-per-trade, `Deals` for equity steps |
| QuantConnect Backtest JSON | **Yes** (`totalPerformance.closedTrades`, gross `profitLoss` & positive `totalFees`) | **Yes** (`charts["Strategy Equity"]`) | Net P&L = `profitLoss - totalFees` |
| QuantConnect `trades.csv` | **Yes** (gross `P&L` + positive `Fees`) | No (reconstructable) | Net P&L = `P&L - Fees` |
| QuantConnect `orders.csv` | **No — Fills/Orders only** | No | Signed `Quantity`; must FIFO-pair |
| `backtrader` Writer CSV | **Yes** (`Trades` observer `pnlplus`/`pnlminus` on close bars) | **Yes** (`Broker` `value` & `cash`) | Stop parsing at trailing `===` summary block |
| `backtrader` PyFolio analyzer | **No** (`transactions` is fills-only) | **Yes** (`returns` Series) | Use `returns` directly for return-based tests |
| `backtrader` TradeAnalyzer | **No — Aggregate summary only** | No | Cannot run trade-level permutation/bootstrap |
| `backtesting.py` `_trades` CSV | **Yes** (`PnL`, `ReturnPct`, `Commission`) | Use `_equity_curve` CSV | `ReturnPct` is a decimal ratio, not ×100 |
| `vectorbt` `trades.records_readable` CSV | **Yes** (`PnL` net of fees, `Return`) | No (use `pf.value()`/`pf.returns()`) | Filter `Status == "Closed"` |
| `quantstats` / `pyfolio` returns CSV | No | **Yes** (decimal period returns) | Return-series luck tests only |
| IBKR Activity Statement CSV | **Yes (on closing fills)** via `Realized P/L` | NAV section only (period start/end) | Filter `DataDiscriminator == "Order"`, exclude `SubTotal`/`Total` |
| IBKR Flex Query Trades CSV | **Conditional** — **Yes** if `FifoPnlRealized` column included; **Fills only** in Trade Confirmations | No | Filter consistent `LevelOfDetail` (`EXECUTION` or `ORDER`) |
| Tradovate `Performance.csv` / Paired Trades CSV | **Yes** (pre-paired round-trips, **gross** of commissions) | No | Infer Long/Short from `boughtTimestamp` vs `soldTimestamp` |
| Tradovate `Orders.csv` / `Fills.csv` | **No — Fills/Orders only** | No | Filter `Status == "Filled"`; requires futures point value table |
| NinjaTrader 8 Trade Performance -> `Trades` CSV | **Yes** (pre-paired round-trips, `Profit`, `Cum. net profit`, fees, MAE/MFE) | **Yes** (`Cum. net profit`) | One row per completed trade |
| NinjaTrader 8 `Executions` CSV | **No — Fills only** | No | Must FIFO-pair `Buy`/`Sell` using instrument multiplier |
| thinkorswim Account Statement CSV | **No — Fills only** (`Account Trade History` & `Cash Balance`); `Profits and Losses` is per-symbol YTD aggregate only | Cash `BALANCE` (distorted by stock cost outflows) | Must FIFO-pair fills; commissions live in `Cash Balance`, not `Account Trade History` |
| MT-style Broker CSV (MT4/MT5 export) | **Yes** (`Profit` + `Commission` + `Swap`) | No (reconstructable) | Watch for `;` delimiter & EU comma decimals |
| cTrader History CSV | **Yes** (per closed deal/position, `Net USD` / `Net $`) | No | Exact full CSV header row is **UNVERIFIED** |

---

## 1. TradingView Strategy Tester ("List of trades" CSV & Strategy Report XLSX)

### Sources
- Parser & schema covering old/new EN & FR layouts, Unicode minus, open trades, and row ordering: `https://github.com/drakkB/tradingview-trades-csv-check/blob/main/trades_csv_check.py` and `https://github.com/drakkB/tradingview-trades-csv-check/blob/main/samples/synthetic_list_of_trades_en.csv`
- TradingView Strategy Report XLSX reader (`sheet_name="List of trades"`, `Date and time`, `Net P&L <CCY>`, `Cumulative P&L <CCY>`): `https://github.com/B1GGB0SS/tradingview-exporter/blob/master/tv_analyzer.py` and `https://github.com/B1GGB0SS/tradingview-exporter/blob/master/chart_equity.py`
- Legacy TradingView CSV headers (`Date/Time`, `Profit USD`, `Profit %`, `Cum. Profit USD`, `Drawdown USD`, `Price INR`, `Cumulative profit %`, `Run-up %`): `https://github.com/RWCS-LTD/trade_visuals/blob/main/visual_app.py` and `https://github.com/esotericstrade/trade-analyzer/blob/main/utils/csv_parser.py`
- TradingView Strategy CSV parser (`Price USDT`, `Position size`, `Net P&L USDT`, `Net P&L %`): `https://github.com/baronguyen001/pinescript-strategy-template/blob/main/src/pinewf/pine_csv.py` and `https://github.com/baronguyen001/pinescript-strategy-template/blob/main/examples/sample_tradingview_export.csv`
- TradingView Broker/Paper Trade History CSV (`Symbol`, `Trade Number`, `Date and Time`, `Size (qty)`, `Net PnL <CCY>`): `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/parsers/tradingviewHistory.js`
- Unicode minus (`U+2212`) handling in localized exports: `https://github.com/GeneBO98/tradetally/blob/main/backend/tests/utils/csvParser.unicodeMinus.test.js`

### Exact Column Headers

#### A. Newer Strategy Tester CSV & XLSX `"List of trades"` (2025/2026 — 15 columns)
```csv
Trade #,Type,Date and time,Signal,Price USD,Position size (qty),Position size (value),Net P&L USD,Net P&L %,Favorable excursion USD,Favorable excursion %,Adverse excursion USD,Adverse excursion %,Cumulative P&L USD,Cumulative P&L %
```
*(Currency code `USD` dynamically reflects the chart/strategy currency: `USDT`, `EUR`, `CAD`, `INR`, `JPY`, `GBP`, etc.)*

#### B. Transitional 2024 Strategy Tester CSV Layout
Observed variants use `Date/Time`, `Position size` (or `Contracts`), `P&L <CCY>` / `Net P&L <CCY>`, `P&L %` / `Net P&L %`, `Run-up <CCY>`, `Run-up %`, `Drawdown <CCY>`, `Drawdown %`, `Cumulative P&L <CCY>` / `Cumulative profit <CCY>`, `Cumulative P&L %`.

#### C. Legacy Pre-2024 Strategy Tester CSV Layout (14 columns)
```csv
Trade #,Type,Date/Time,Signal,Price USD,Contracts,Profit USD,Profit %,Cum. Profit USD,Cum. Profit %,Run-up USD,Run-up %,Drawdown USD,Drawdown %
```

#### D. TradingView XLSX Sheet Names
- **`List of trades`** — **VERIFIED** exact sheet name (`pd.read_excel(path, sheet_name="List of trades", header=0)` in `B1GGB0SS/tradingview-exporter`).
- Other workbook tabs (commonly reported as `Performance`, `Trades analysis`, `Risk/performance ratios`, `Properties`, or formerly `Performance Summary` / `Overview`) — **UNVERIFIED** exact casing/spelling because no raw TradingView `.xlsx` binary or verbatim `wb.sheetnames` dump was retrieved from a primary source. A parser should scan workbook sheets for the sheet named `List of trades` (case-insensitive) or containing the `Trade #` + `Type` + `Signal` header row.

### Sample Rows (New Format)
```csv
Trade #,Type,Date and time,Signal,Price USD,Position size (qty),Position size (value),Net P&L USD,Net P&L %,Favorable excursion USD,Favorable excursion %,Adverse excursion USD,Adverse excursion %,Cumulative P&L USD,Cumulative P&L %
16,Exit long,2025-03-25 13:30,Open,192.40,50,9560.00,60.00,0.63,85.00,0.89,−25.00,−0.26,412.50,4.13
16,Entry long,2025-03-24 21:30,Enter Long,191.20,50,9560.00,60.00,0.63,85.00,0.89,−25.00,−0.26,412.50,4.13
15,Exit short,2025-03-23 13:30,Stop Loss,189.70,50,9385.00,−101.00,−1.08,56.31,0.60,−146.92,−1.57,352.50,3.53
15,Entry short,2025-03-20 11:30,Enter Short,187.70,50,9385.00,−101.00,−1.08,56.31,0.60,−146.92,−1.57,352.50,3.53
```

### Quirks & Edge Cases
1. **Two rows per trade (`Trade #`)**: Every trade emits an Entry row (`Entry long` / `Entry short`, or title-cased `Entry Long` / `Entry Short`) and an Exit row (`Exit long` / `Exit short`) sharing the same integer `Trade #`.
2. **Repeated P&L on both rows**: In newer exports, `Net P&L`, excursions, and `Cumulative P&L` are duplicated on BOTH the Entry row and the Exit row (in some older/third-party exports they are blank on the Entry row). **Never sum all rows** — group by `Trade #` and take P&L once from the Exit row.
3. **Row order (newest-first & exit-before-entry)**: TradingView's UI often exports newest `Trade #` first AND places the `Exit` row immediately above the `Entry` row for each trade. Users can also reverse-sort before exporting. Always group by `Trade #` and sort chronologically by `exit_time` (tie-break by `Trade #`).
4. **Open trades**: An active trade at backtest end has either only an `Entry` row, or an `Exit` row with `Signal == "Open"` (localized: `"Ouvert"`/`"Ouverte"`) or an empty exit timestamp. Exclude open trades from closed-trade tests and report them separately.
5. **Dynamic currency in headers**: Match columns with regexes such as `/^(?:net\s+)?p&l\s+([A-Z0-9]+)$/i` or `/^profit\s+([A-Z0-9]+)$/i` (excluding `%` and `cum`/`cumulative` prefixes).
6. **Unicode minus & whitespace**: Normalize `\u2212` (`−`) and `\u2013` (`–`) to ASCII `-`; strip UTF-8 BOM (`\uFEFF`), NBSP (`\u00A0`), narrow NBSP (`\u202F`), and currency/percent suffixes. Handle `;` delimiter and decimal comma in European locales.
7. **Date format**: `YYYY-MM-DD HH:MM` (chart timezone, no seconds) in English exports; localized exports may output `DD/MM/YYYY HH:MM` or `MM/DD/YYYY HH:MM`.

### How to Detect
- **CSV**: Strip BOM; header row contains `Trade #` (or `Trade Number`) AND `Type` AND `Signal` AND a date column (`Date and time` or `Date/Time`) AND a P&L column matching `Net P&L`, `P&L`, or `Profit`.
- **XLSX**: ZIP signature `PK\x03\x04`; workbook contains sheet `List of trades` (or a sheet whose row 1 matches the CSV header signature above).

---

## 2. MetaTrader 4 & MetaTrader 5

### Sources
- Official MT4 Strategy Tester Results columns: `https://www.metatrader4.com/en/trading-platform/help/autotrading/tester/tester_results`
- Official MT5 Strategy Tester Report docs: `https://www.metatrader5.com/en/terminal/help/algotrading/testing_report`
- Real MT4 Account Statement HTML fixture & parser: `https://github.com/MAK-Michael/mt4-hmrc-tax-parser/blob/main/tests/fixtures/sample-statement.html` and `https://github.com/MAK-Michael/mt4-hmrc-tax-parser/blob/main/src/parser/htmlParser.ts`
- Real MT5 Trade History HTML fixture (UTF-16LE with BOM, hidden `<td>` spacer & hidden `Costs` column): `https://github.com/traidingdesk/mt5-report-parser/blob/main/test/fixtures/ReportHistory-12345678-en.html`
- MT4 & MT5 Strategy Tester HTML parser (`_KV_KEYS`, UTF-16 detection): `https://github.com/PHUICMT/mcp-mt5/blob/main/src/mcp_mt5/parsers.py`
- MT5 Strategy Tester `Deals` table parsers: `https://github.com/AIPID72/mt5-backtest-ecn-auditor/blob/main/mt5_ecn_audit.py` and `https://github.com/CyberTraderX/overfit-detector/blob/main/src/overfit_detector/io.py`
- MT5 `ReportHistory-*.xlsx` single-sheet parser (`Trade History Report`, `Account:`, `Deals`): `https://github.com/Eleven-Trading/TradeNote/blob/main/src/utils/brokers.js` (`useBrokerMetaTrader5`)
- MT5 localized semicolon CSV parser: `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/parsers/metatrader.js`

### A. MetaTrader 4 Strategy Tester HTML (`StrategyTester.htm`)
- **Encoding**: `windows-1252` (ANSI) or UTF-8 (no UTF-16).
- **Title / Metadata**: `<title>Strategy Tester: <EAName></title>`, summary table with sentence-case keys: `Bars in test`, `Ticks modelled`, `Modelling quality`, `Initial deposit`, `Total net profit`, `Gross profit`, `Gross loss`, `Profit factor`, `Expected payoff`, `Absolute drawdown`, `Maximal drawdown`, `Relative drawdown`, `Total trades`, `Short positions (won %)`, `Long positions (won %)`.
- **Operations Table Columns (10 columns)**:
  `#` | `Time` | `Type` | `Order` | `Size` | `Price` | `S / L` *(or `S/L` — exact spacing in raw HTML header UNVERIFIED)* | `T / P` *(or `T/P`)* | `Profit` | `Balance`
- **Date format**: `YYYY.MM.DD HH:MM` (or `YYYY.MM.DD HH:MM:SS`).
- **Quirks**:
  - `Type` values: `buy`, `sell`, `modify`, `s/l`, `t/p`, `close`, `close at stop`, `delete`, `buy limit`, `sell limit`, `buy stop`, `sell stop`.
  - `Profit` and `Balance` are **empty** (often `<td colspan=2></td>`) on opening and `modify` rows; populated **only** on closing rows (`close`, `s/l`, `t/p`, `close at stop`). Match entry and exit by the `Order` ticket number!

### B. MetaTrader 4 Account Statement HTML (`Statement.htm` / `DetailedStatement.htm`)
- **Encoding**: `charset=windows-1252`, `<title>Statement: <Account></title>`.
- **Section Headings**: `Closed Transactions:`, `Open Trades:`, `Working Orders:`, `Summary:` (and `Details:` in Detailed Statement).
- **Closed Transactions Exact Columns (14 columns)**:
  `Ticket` | `Open Time` | `Type` | `Size` | `Item` | `Price` | `S / L` | `T / P` | `Close Time` | `Price` | `Commission` | `Taxes` | `Swap` | `Profit`
- **Sample Rows (from verified structure)**:
  ```html
  <tr><td>10000001</td><td>2025.02.01 00:00:00</td><td>balance</td><td colspan="10">Initial Deposit</td><td>10 000.00</td></tr>
  <tr><td>10000101</td><td>2025.02.03 08:15:00</td><td>buy</td><td>0.20</td><td>eurusd</td><td>1.08400</td><td>1.08100</td><td>1.08850</td><td>2025.02.03 14:15:00</td><td>1.08620</td><td>-1.40</td><td>0.00</td><td>0.00</td><td>44.00</td></tr>
  ```
- **Quirks**:
  - **Duplicate column header `Price`** (col 5 = open price, col 9 = close price).
  - **Balance rows**: `Type == "balance"` (or `"credit"`), uses `<td colspan="10">` merging Size..Swap so the deposit/withdrawal lands in `Profit` (`10 000.00` with space thousands separator). Must exclude from trade list!
  - **Totals footer row**: Immediately follows the last trade with blank cols 0–9 and totals for Commission, Taxes, Swap, Profit, followed by `Closed P/L:`.
  - **Net P&L**: `Profit` is gross; compute `Net = Profit + Commission + Taxes + Swap`.
  - `Item` (symbol) is often lowercase (`eurusd`, `xauusd`).

### C. MetaTrader 5 Strategy Tester HTML (`ReportTester-*.html`) & Trade History HTML (`ReportHistory-*.html`)
- **Encoding**: **UTF-16LE with BOM (`0xFF 0xFE`)** natively from MT5 terminal (fallback: UTF-16BE `FE FF`, UTF-8 BOM `EF BB BF`, or UTF-8 if re-saved).
- **Meta tag**: `<meta name="generator" content="client terminal">`.
- **Section Headings**:
  - Strategy Tester HTML: `Strategy Tester Report`, `Settings`, `Results`, `Orders`, `Deals`.
  - Trade History HTML: `Trade History Report`, `Positions`, `Orders`, `Deals`, `Results` (and `Open Positions` / `Working Orders` if any).
- **Exact Table Columns**:
  - **Positions** (History report, 13 visible columns — duplicate `Time` and `Price`):
    `Time` | `Position` | `Symbol` | `Type` | `Volume` | `Price` | `S / L` | `T / P` | `Time` | `Price` | `Commission` | `Swap` | `Profit`
  - **Orders** (11 visible columns):
    `Open Time` | `Order` | `Symbol` | `Type` | `Volume` *(formatted `"0.5 / 0.5"`)* | `Price` *(may be `"market"`)* | `S / L` | `T / P` | `Time` | `State` | `Comment`
  - **Deals — Strategy Tester (13 columns)**:
    `Time` | `Deal` | `Symbol` | `Type` | `Direction` | `Volume` | `Price` | `Order` | `Commission` | `Swap` | `Profit` | `Balance` | `Comment`
  - **Deals — Trade History (14 visible + 1 hidden `Costs` column)**:
    `Time` | `Deal` | `Symbol` | `Type` | `Direction` | `Volume` | `Price` | `Order` | `[hidden: Costs]` | `Commission` | `Fee` | `Swap` | `Profit` | `Balance` | `Comment`
    *(Whether newer MT5 build 4000+ Strategy Tester HTML also emits `Costs` / `Fee` is **UNVERIFIED** — always map columns dynamically by header text rather than hardcoded indices!)*
- **Critical Quirks**:
  1. **Hidden HTML spacer cells**: In `ReportHistory-*.html`, `Positions` rows contain `<td class="hidden" colspan="8"></td>` between `Type` and `Volume`, and `Deals` contains `<td nowrap class="hidden"><b>Costs</b></td>`! **Parsers MUST skip any `<td>`/`<th>` with class `hidden` or `display:none` before indexing cells.**
  2. **Number format**: Space (`0x20`) or NBSP (`0xA0`) thousands separator: `"10 000.00"`, `"-1 234.56"`. Strip all spaces/NBSP before parsing floats.
  3. **Date format**: `YYYY.MM.DD HH:MM:SS` (occasionally `YYYY.MM.DD HH:MM:SS.mmm`).
  4. **Balance rows**: `Type` is `balance` (also `deposit`, `withdrawal`, `credit`, `bonus`, `charge`, `correction`), `Symbol` and `Direction` are blank, amount is in `Profit` and `Balance`. Use first `balance` row for initial capital, exclude all non-trade types from trade stats!
  5. **Deal Directions (`in`, `out`, `in/out`, `out by`)**:
     - `in`: opens/adds to position (`Profit` is `0.00`, `Commission` may be non-zero!).
     - `out`: closes/reduces position (`Profit` holds gross realized P&L; `Swap` and exit `Commission` live here).
     - `in/out`: netting reversal — closes existing position (realizing `Profit`) AND opens opposite position with the remaining volume in one deal row.
     - `out by`: closed by an opposite position (`Close By`).
     - **Accounting pitfall**: In ECN accounts, half the commission is charged on the `in` deal and half on the `out` deal. Either allocate entry commission when pairing `in`->`out` deals, OR compute net trade P&L from the `Balance` delta between closing steps (subtracting intervening balance deposits/withdrawals).

### D. MetaTrader 5 XLSX (`ReportHistory-*.xlsx` & `ReportTester-*.xlsx`)
- **Trade History XLSX (`ReportHistory-*.xlsx`) — VERIFIED**:
  - Single worksheet (`Sheet1`) stacking metadata (`Trade History Report`, `Name:`, `Account:`, `Company:`, `Date:`) and vertical sections `Positions`, `Orders`, `Deals`, `Results` separated by blank rows.
  - Numeric cells are stored as Excel numbers (not space-separated strings); timestamps are stored as `YYYY.MM.DD HH:MM:SS` strings.
  - Scan column A for exact section titles (`Positions`, `Orders`, `Deals`), treat the next row as column headers, and read until a blank row or next section title.
- **Strategy Tester XLSX (`ReportTester-*.xlsx`) — UNVERIFIED exact cell layout**: Expected to mirror `ReportTester-*.html` (`Settings`, `Results`, `Orders`, `Deals`) stacked on a single worksheet, but no raw MT5 Strategy Tester `.xlsx` binary was inspected directly.

### How to Detect
- **MT5 HTML**: Check BOM `FF FE` (UTF-16LE) or `FE FF` (UTF-16BE) first; after decoding, look for `<meta name="generator" content="client terminal">` OR title/headings containing `Strategy Tester Report` / `Trade History Report` AND table header row containing `Deal` + `Direction` + `Balance` (or `Position` + `Symbol` + `Profit`).
- **MT4 HTML**: Decodes as `windows-1252`/UTF-8; contains `Closed Transactions:` + `Ticket` + `Open Time` + `Close Time` (Account Statement) OR `<title>Strategy Tester:` + `Bars in test` + table header `#`, `Time`, `Type`, `Order`, `Size`, `Price`, `Profit`, `Balance` (Strategy Tester).
- **MT5 XLSX**: ZIP `PK\x03\x04`; first sheet cell A1 is `Trade History Report` or `Strategy Tester Report`, or column A contains section markers `Positions` / `Orders` / `Deals`.

---

## 3. QuantConnect / LEAN

### Sources
- Official LEAN C# schema & serializers:
  - `https://github.com/QuantConnect/Lean/blob/master/Common/Result.cs`
  - `https://github.com/QuantConnect/Lean/blob/master/Common/Statistics/Trade.cs`
  - `https://github.com/QuantConnect/Lean/blob/master/Common/Statistics/AlgorithmPerformance.cs`
  - `https://github.com/QuantConnect/Lean/blob/master/Common/Util/ChartPointJsonConverter.cs`
  - `https://github.com/QuantConnect/Lean/blob/master/Common/Util/CandlestickJsonConverter.cs`
  - `https://github.com/QuantConnect/Lean/blob/master/Common/Util/SeriesJsonConverter.cs`
  - `https://github.com/QuantConnect/Lean/blob/master/Engine/Results/BaseResultsHandler.cs`
- Official QuantConnect Cloud API v2 & Backtesting Results docs:
  - `https://www.quantconnect.com/docs/v2/cloud-platform/backtesting/results`
  - `https://www.quantconnect.com/docs/v2/cloud-platform/api-reference/backtest-management/read-backtest/export-trades`
  - `https://www.quantconnect.com/docs/v2/cloud-platform/api-reference/backtest-management/read-backtest/export-orders`
  - `https://www.quantconnect.com/docs/v2/cloud-platform/api-reference/backtest-management/read-backtest/trades`

### A. Backtest Results JSON (`<AlgoName>.json` / Cloud Download Results)
- **Casing**: Modern LEAN serializes with `CamelCaseNamingStrategy { ProcessDictionaryKeys = false, OverrideSpecifiedNames = true }` (`BaseResultsHandler.cs`):
  - Object properties are **camelCase** (`charts`, `series`, `values`, `totalPerformance`, `closedTrades`, `profitLoss`, `statistics`, `runtimeStatistics`, `rollingWindow`).
  - Dictionary keys keep exact case (`"Strategy Equity"`, `"Equity"`, `"Return"`, `"Daily Performance"`).
  - Older LEAN outputs used **PascalCase** (`Charts`, `Series`, `Values`, `TotalPerformance`, `ClosedTrades`). Parsers should resolve keys case-insensitively!
- **Charts — `"Strategy Equity"` Series & Point Formats**:
  - Path: `json.charts["Strategy Equity"].series`
  - **`Equity` series** (`seriesType`: `2` = `Candle` in modern LEAN, `0` = `Line` in older LEAN):
    - **New Candlestick array format** (`CandlestickJsonConverter.WriteJson`): `[unixSec, open, high, low, close]` (5 elements; use element `[4]` close as equity at `unixSec`).
    - **New ChartPoint array format** (`ChartPointJsonConverter.WriteJson`): `[unixSec, value]` (2 elements).
    - **Legacy ChartPoint object format** (supported in `ChartPointJsonConverter.ReadJson`): `{"x": unixSec, "y": value}` (note `y` may be omitted → `0`, or `null`).
  - **`Return` (modern) / `Daily Performance` (legacy) series** (`seriesType`: `3` = `Bar`):
    - Points are `[unixSec, pctReturn]` or `{"x": unixSec, "y": pctReturn}`.
    - **Unit quirk**: `unit` is `"%"`, meaning values are **percentage points** (e.g., `1.25` = `+1.25%` = `0.0125` decimal return). Divide by `100` before computing Sharpe/compounding!
- **Closed Trades — `totalPerformance.closedTrades`** (`Trade.cs`):
  ```json
  {
    "id": "e1936b18-446b-4d57-95a6-6fd1a420e261",
    "symbols": [{ "value": "SPY", "id": "SPY R735QTJ8XC9X", "permtick": "SPY" }],
    "entryTime": "2025-01-06T15:00:00Z",
    "entryPrice": 480.0,
    "direction": 0,
    "quantity": 100,
    "exitTime": "2025-01-08T17:00:00Z",
    "exitPrice": 485.28,
    "profitLoss": 528.0,
    "totalFees": 2.0,
    "mae": -240.0,
    "mfe": 816.0,
    "duration": "2.02:00:00",
    "endTradeDrawdown": -288.0,
    "isWin": true,
    "orderIds": [1, 2]
  }
  ```
  - **Quirks**:
    - `profitLoss` is **GROSS** profit/loss in account currency; `totalFees` is **always positive** (`Trade.cs` XML docs). **Net P&L = `profitLoss - totalFees`**.
    - `direction`: `0` = Long, `1` = Short (some JSON exports serialize `"Long"` / `"Short"`).
    - Legacy files use singular `symbol` instead of `symbols` array.
    - `duration` is C# `TimeSpan` (`"d.hh:mm:ss"` or `"hh:mm:ss"`).
    - `totalPerformance.closedTrades` may be truncated in streaming packets (`BacktestingResultHandler.cs`), though the final saved backtest JSON contains the complete list.

### B. QuantConnect `trades.csv` (Web UI "Download Trades" / `/backtests/export/trades`)
- **Exact Header (14 columns, verified verbatim from official docs)**:
  ```csv
  Entry Time,Symbols,Exit Time,Direction,Entry Price,Exit Price,Quantity,P&L,Fees,MAE,MFE,Drawdown,IsWin,Order Ids
  ```
- **Official Example Row**:
  ```csv
  2024-01-02T15:00:00Z,"IWM",2024-01-02T19:54:00Z,Buy,195.236280785,193.28,500,-978.14,5,-1029.04,203.87,1232.91,0," 1,3"
  ```
- **Quirks**:
  - Timestamps are ISO-8601 UTC (`...Z`), sorted by `Entry Time`.
  - `P&L` is **GROSS** (`(193.28 - 195.236280785) * 500 = -978.14`), and `Fees` is positive (`5`). Compute Net P&L = `P&L - Fees`.
  - `Direction` is `Buy` (Long) or `Sell` (Short); `IsWin` is `0` or `1`; `Order Ids` is a quoted comma-separated list with a leading space (`" 1,3"`).

### C. QuantConnect `orders.csv` (Web UI "Download Orders" / `/backtests/export/orders`)
- **Exact Header (8 columns, verified verbatim from official docs)**:
  ```csv
  Time,Symbol,Price,Quantity,Type,Status,Value,Tag
  ```
- **Official Example Row**:
  ```csv
  2024-01-02T15:00:00Z,IWM,195.236280785,500,Market,Filled,97618.1403925,""
  ```
- **Quirks**: Fills/orders only (NO realized P&L per trade). Filter `Status == "Filled"` (or `"PartiallyFilled"`); `Quantity` is signed (+ buy, − sell).

### How to Detect
- **JSON**: Valid JSON object containing `charts` (or `Charts`) with key `"Strategy Equity"` OR `totalPerformance.closedTrades` (or `TotalPerformance.ClosedTrades`).
- **`trades.csv`**: Header equals `Entry Time,Symbols,Exit Time,Direction,Entry Price,Exit Price,Quantity,P&L,Fees,MAE,MFE,Drawdown,IsWin,Order Ids`.
- **`orders.csv`**: Exact 8 headers `Time,Symbol,Price,Quantity,Type,Status,Value,Tag` with ISO-8601 `...Z` timestamps.

---

## 4. Python Backtesting Libraries

### A. `backtrader`
- **Sources**:
  - `https://github.com/mementum/backtrader/blob/master/backtrader/writer.py`
  - `https://github.com/mementum/backtrader/blob/master/backtrader/cerebro.py`
  - `https://github.com/mementum/backtrader/blob/master/backtrader/strategy.py`
  - `https://github.com/mementum/backtrader/blob/master/backtrader/analyzers/pyfolio.py`
  - `https://github.com/mementum/backtrader/blob/master/backtrader/analyzers/tradeanalyzer.py`
  - `https://github.com/mementum/backtrader/blob/master/backtrader/observers/broker.py`
  - `https://github.com/mementum/backtrader/blob/master/backtrader/observers/trades.py`
  - `https://github.com/mementum/backtrader/blob/master/backtrader/observers/buysell.py`

1. **Writer CSV (`cerebro.addwriter(bt.WriterFile, csv=True, out='out.csv')`)**:
   - Line 1 is a 79-character separator `===============================================================================`.
   - Line 2 is the CSV header starting with `Id` (when `csv_counter=True`, default), followed by `<ObjName>,len,<line_aliases...>` for each `csv=True` data feed, Strategy, indicators, and default `stdstats` observers (`Broker`, `BuySell`, `Trades`):
     ```csv
     Id,Data0,len,datetime,open,high,low,close,volume,openinterest,SmaCross,len,Broker,len,cash,value,BuySell,len,buy,sell,Trades,len,pnlplus,pnlminus
     ```
   - **Quirks**:
     - **Duplicate `len` column headers** (one per object!). Parse positionally or disambiguate `<PrevObject>.len`.
     - `csv_filternan=True` (default) writes empty strings for `NaN`, so `pnlplus` and `pnlminus` are blank on non-closing bars and populated ONLY when a trade closes!
     - **Trailing non-CSV summary**: After all bar rows, `WriterFile` emits another `===...===` line followed by indented YAML-like `Strategy:` / `Analyzers:` dictionaries. **Stop reading CSV rows at the second `===` line!**
     - Equity curve is in the `Broker` observer's `value` column (with `cash` beside it).
   - **Detection**: Line 1 consists of 79 `=` chars AND line 2 contains `Id,` plus `Broker,len,cash,value` (or repeated `,len,` segments + `datetime`).

2. **PyFolio Analyzer (`strat.analyzers.pyfolio.get_pf_items()`)**:
   - Returns `(returns, positions, transactions, gross_lev)` (`pyfolio.py` lines 120–163).
   - `returns.to_csv()`: exact columns `index,return` with UTC timestamps (`2025-01-02 00:00:00+00:00,0.004215`) and decimal daily returns.
   - `transactions.to_csv()`: UTC DatetimeIndex + `amount,price,sid,symbol,value` (fills only, no per-trade P&L).

3. **TradeAnalyzer (`strat.analyzers.tradeanalyzer.get_analysis()`)**:
   - Returns nested `AutoOrderedDict` of **aggregate statistics only** (`total.{total,open,closed}`, `streak.{won,lost}.{current,longest}`, `pnl.{gross,net}.{total,average}`, `won.{total,pnl.{total,average,max}}`, `lost.{total,pnl.{total,average,max}}`, `long`, `short`, `len`). Does **not** contain individual trade P&Ls; unsuitable for trade-level resampling.

### B. `backtesting.py` (`kernc/backtesting.py`)
- **Sources**:
  - `https://github.com/kernc/backtesting.py/blob/master/backtesting/_stats.py` (lines 50–86)
  - Real exported CSVs: `https://github.com/Finance-Insight-Lab/bt-visualizer/blob/main/public/trades.csv` and `https://github.com/Finance-Insight-Lab/bt-visualizer/blob/main/public/equity_curve.csv`
- **Exact Headers**:
  - **`stats['_trades'].to_csv()` (current master / v0.6+)**:
    ```csv
    ,Size,EntryBar,ExitBar,EntryPrice,ExitPrice,SL,TP,PnL,Commission,ReturnPct,EntryTime,ExitTime,Duration,Tag[,Entry_<ind>,Exit_<ind>...]
    ```
  - **`stats['_trades'].to_csv()` (earlier v0.3.x)**: omits `Commission` (same remaining columns).
  - **`stats['_equity_curve'].to_csv()`**:
    ```csv
    ,Equity,DrawdownPct,DrawdownDuration
    ```
- **Sample Row (`_trades`)**:
  ```csv
  0,-59,63,75,169.02,179.13,,,-596.49,1.0,-0.059815,2004-11-17,2004-12-06,19 days,,175.809,176.585
  ```
- **Quirks**:
  - Leading unnamed pandas index column (header starts with `,Size,...` or `,Equity,...`).
  - `Size` is signed (positive = long, negative = short).
  - **`ReturnPct` and `DrawdownPct` are decimal ratios** (`-0.059815` = `-5.98%`, NOT percentage points despite the `Pct` suffix!).
  - `Duration` and `DrawdownDuration` are pandas `Timedelta` strings (`19 days`, `0 days 04:00:00`); `DrawdownDuration` is blank on non-completion rows.
  - Dynamic `Entry_<indicator>` / `Exit_<indicator>` columns may be appended after `Tag`.
- **Detection**:
  - `_trades`: Headers contain `EntryBar`, `ExitBar`, `EntryPrice`, `ExitPrice`, `PnL`, `ReturnPct`.
  - `_equity_curve`: Headers are `(index),Equity,DrawdownPct,DrawdownDuration`.

### C. `vectorbt` (`polakowo/vectorbt`)
- **Sources**:
  - `https://github.com/polakowo/vectorbt/blob/master/vectorbt/portfolio/trades.py` (`trades_field_config`, `exit_trades_field_config`, `positions_field_config`)
  - `https://github.com/polakowo/vectorbt/blob/master/vectorbt/portfolio/enums.py` (`_trade_fields`)
- **Exact Headers**:
  - **`pf.trades.records_readable.to_csv()`** (`ExitTrades`, default for `pf.trades`):
    ```csv
    ,Exit Trade Id,Column,Size,Entry Timestamp,Avg Entry Price,Entry Fees,Exit Timestamp,Avg Exit Price,Exit Fees,PnL,Return,Direction,Status,Position Id
    ```
    - Variants: `pf.entry_trades.records_readable` uses `Trade Id` (and `Position Id` or `Parent Id`); `pf.positions.records_readable` uses `Position Id` as first ID column and omits `Parent Id`.
  - **`pf.trades.records.to_csv()`** (raw NumPy record array):
    ```csv
    ,id,col,size,entry_idx,entry_price,entry_fees,exit_idx,exit_price,exit_fees,pnl,return,direction,status,parent_id
    ```
- **Quirks**:
  - `Status` can be `Closed` or `Open` (in raw `records`: `0` = Open, `1` = Closed). **Filter to `Closed` only!**
  - `Direction` is `Long` / `Short` (in raw `records`: `0` = Long, `1` = Short).
  - `PnL` is **net** of `Entry Fees + Exit Fees`; `Return` is a **decimal ratio** (`0.05` = `+5%`).
  - `Column` identifies the asset/parameter column (multi-asset or parameter sweep portfolios mix multiple columns in one CSV — group/warn if multiple `Column` values exist!).
  - In raw `records`, `entry_idx`/`exit_idx` are integer bar positions, not timestamps.
- **Detection**:
  - Readable: headers contain `Entry Timestamp`, `Avg Entry Price`, `Exit Timestamp`, `Avg Exit Price`, `PnL`, `Return`, `Direction`, `Status`.
  - Raw: headers contain `entry_idx`, `exit_idx`, `entry_fees`, `exit_fees`, `pnl`, `return`, `parent_id`.

### D. `quantstats` / `pyfolio` Returns CSV
- **Sources**:
  - `https://github.com/ranaroussi/quantstats/blob/main/quantstats/utils.py` (`_prepare_returns`)
  - `https://github.com/mementum/backtrader/blob/master/backtrader/analyzers/pyfolio.py`
- **Format**: Two-column CSV: `<date_col>,<return_col>` (common headers: `Date,Return`, `index,return`, `date,returns`, or `,0` from an unnamed `pd.Series.to_csv()`).
- **Quirks**:
  - Values are decimal period returns (`0.0124` = `+1.24%`).
  - Note `quantstats._prepare_returns` heuristic: if `min >= 0` and `max > 1`, the series is interpreted as a price/equity curve and converted via `.pct_change()`.
  - Timestamps may include timezone offsets (`2025-01-02 00:00:00+00:00`) or plain `YYYY-MM-DD`.
- **Detection**: Exactly 2 columns (or 1 date column + 1–2 numeric columns like `Return`, `Benchmark`), first column parses as monotonically increasing dates, numeric values predominantly in `[-0.5, +0.5]`.

---

## 5. Broker CSVs

### A. Interactive Brokers — Activity Statement CSV
- **Sources**:
  - Real multi-section fixture & parser: `https://github.com/heshiming/statementkit/blob/main/tests/fixtures/act_m1.csv` and `https://github.com/heshiming/statementkit/blob/main/crates/statementkit/tests/real_export_shape.rs`
  - Auto-detection & parser: `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/detect.js` and `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/parsers/ibkr.js`
- **Exact `Trades` Section Header (16 cols single-account; 17 cols consolidated with `Account`)**:
  ```csv
  Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code
  ```
  *(Multi-account consolidated statements insert `Account` between `Currency` and `Symbol`.)*
- **Sample Rows**:
  ```csv
  Trades,Data,Order,Stocks,USD,AAPL,"2025-01-06, 09:30:00",50,185.0000,185.0000,-9250.00,-0.50,9250.50,0,0,O
  Trades,Data,Order,Stocks,USD,AAPL,"2025-01-08, 11:30:00",-50,189.0700,189.0700,9453.50,-0.50,-9250.50,202.50,0,C
  Trades,SubTotal,,Stocks,USD,AAPL,,0,,,203.50,-1.00,0,202.50,0,
  ```
- **Realized P&L vs Fills**: **Holds Realized P&L per closing fill** in `Realized P/L` (already net of commissions via `Basis`, `0` on opening `O` rows, non-zero on closing `C` / `C;P` / `O;C` rows).
- **Quirks**:
  - Multi-section file: col 0 = section (`Statement`, `Account Information`, `Net Asset Value`, `Trades`, `Open Positions`, ...), col 1 = row type (`Header`, `Data`, `SubTotal`, `Total`, `Notes`).
  - **Double-counting trap**: Filter strictly to `col0 == "Trades"` AND `col1 == "Data"` AND `DataDiscriminator == "Order"` (ignore `SubTotal`, `Total`, and `Trade`/`ClosedLot` detail rows if `Order` rows exist).
  - Quoted timestamps contain an internal comma: `"2025-01-06, 09:30:00"` — never split by naive `.split(',')`.
  - Non-US regional brokers on IBKR (e.g. CapTrader) localize section/field names (`Feldname,Feldwert`).
- **Detection**: Scan first 1,000 lines for `/^"?Trades"?\s*,\s*"?Header"?\s*,\s*"?DataDiscriminator"?/i`.

### B. Interactive Brokers — Flex Query Trades CSV
- **Sources**:
  - `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/ibkrFlexReport.js`
  - `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/detect.js`
  - `https://github.com/Eleven-Trading/TradeNote/blob/main/src/utils/brokers.js` (`useBrokerInteractiveBrokers`)
- **Exact Columns (user-configurable Flex template — standard canonical names)**:
  ```csv
  ClientAccountID,CurrencyPrimary,AssetClass,Symbol,Description,Conid,Multiplier,TradeID,DateTime,TradeDate,Quantity,TradePrice,Proceeds,IBCommission,IBCommissionCurrency,CostBasis,FifoPnlRealized,MtmPnl,Buy/Sell,Open/CloseIndicator,Notes/Codes,LevelOfDetail,IBOrderID,IBExecID
  ```
  *(Note: Date column may be named `DateTime` or `Date/Time` and formatted `YYYYMMDD;HHmmss`, e.g. `20250106;093000`; `Notes/Codes` may appear as `Code`.)*
- **Realized P&L vs Fills**: **Conditional** — **Yes** when an Activity Flex Query includes `FifoPnlRealized`; **Fills only** for Trade Confirmation Flex Queries (which omit `FifoPnlRealized`).
- **Quirks**:
  - `LevelOfDetail` can mix `SUMMARY`, `ORDER`, `EXECUTION`, and `CLOSED_LOT` rows in the same file — filter to a single consistent level (typically `EXECUTION` or `ORDER`) to avoid duplicating trades!
  - Multi-section Flex CSV exports prefix rows with `"HEADER","TRNT",...` and `"DATA","TRNT",...` (analogous to Activity Statement).
  - `AssetClass`: `STK`, `OPT`, `FUT`, `CASH` (forex, symbol formatted `EUR.USD`), `CFD`.
- **Detection**: Header contains `ClientAccountID` + `CurrencyPrimary` + `AssetClass` + `Symbol` + (`TradePrice` or `Price`) + (`FifoPnlRealized` or `Buy/Sell`).

### C. Tradovate (`Performance.csv`, Paired Trades CSV, `Orders.csv`, `Fills.csv`)
- **Sources**:
  - `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/parsers/tradovate.js`
  - Real Paired Trades fixture: `https://github.com/GeneBO98/tradetally/blob/main/backend/tests/fixtures/tradovate-paired-trades-sample.csv`
  - Orders CSV example: `https://github.com/ivanbuziu90-dot/trade-csv-converter/blob/main/examples/tradovate-orders.csv`
- **Exact Headers**:
  1. **Performance Report CSV (pre-paired round-trips — Realized P&L YES, gross of commission)**:
     ```csv
     symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration
     ```
  2. **Paired Trades / Position History CSV (pre-paired round-trips — Realized P&L YES)**:
     ```csv
     Position ID,Timestamp,Trade Date,Net Pos,Net Price,Bought,Avg. Buy,Sold,Avg. Sell,Account,Contract,Product,Product Description,_priceFormat,_priceFormatType,_tickSize,Pair ID,Buy Fill ID,Sell Fill ID,Paired Qty,Buy Price,Sell Price,P/L,Currency,Bought Timestamp,Sold Timestamp
     ```
  3. **Orders CSV (Fills/Orders ONLY — NO realized P&L)**:
     ```csv
     orderId,B/S,Contract,Product,Status,filledQty,avgPrice,Fill Time,Commission
     ```
     *(Full Tradovate web export includes additional columns such as `Account`, `Product Description`, `Order Type`, `Limit Price`, `Stop Price`, `Text`, `Timestamp`.)*
  4. **Fills CSV (Fills ONLY — NO realized P&L)**:
     Headers include `Fill ID` (or `_id`), `Order ID`, `Contract`, `Product`, `B/S`, `Quantity`, `Price`, `Timestamp`, `Commission` (no `Status` column; optional `_active`).
- **Quirks**:
  - **No explicit Long/Short column** in `Performance.csv` / Paired Trades CSV: infer **Long** if `boughtTimestamp <= soldTimestamp`, **Short** if `soldTimestamp < boughtTimestamp` (if equal to the second, infer from sign of `pnl` vs `sellPrice - buyPrice`).
  - **Accounting parentheses for negative P&L**: `$(160.00)` means `-160.00` (`$185.00` = `+185.00`).
  - **Omitted commissions**: `Performance.csv` reports gross P&L with no commission column.
  - **Timestamp variants**: `MM/DD/YYYY HH:MM:SS` (`04/09/2026 17:14:44`) OR 13-digit Unix milliseconds.
  - **Orders CSV**: Must filter `Status == "Filled"` (skip `Canceled`, `Rejected`, `Working`).
- **Detection**:
  - Performance: headers include `buyFillId`, `sellFillId`, `boughtTimestamp`, `soldTimestamp`, `pnl`.
  - Paired Trades: headers include `Pair ID`, `Buy Fill ID`, `Sell Fill ID`, `Paired Qty`, `P/L`.
  - Orders: headers include `B/S`, `Contract`, `Product`, `Status`, `Fill Time`, `avgPrice`/`Avg Fill Price`.

### D. NinjaTrader 8 (`Trade Performance -> Trades` CSV & `Executions` CSV)
- **Sources**:
  - `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/detect.js`
  - `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/brokerParsers.js`
  - `https://github.com/GeneBO98/tradetally/blob/main/backend/tests/utils/csvParser.parsers.test.js`
  - `https://github.com/santiagodata/trading_journal_dashboard_pro/blob/main/src/trading_journal/config/constants.py`
  - `https://github.com/santiagodata/trading_journal_dashboard_pro/blob/main/src/trading_journal/data/parsers.py`
- **Exact Headers**:
  1. **Trade Performance -> Trades Tab CSV (23 columns — Realized P&L YES)**:
     ```csv
     Trade number,Instrument,Account,Strategy,Market pos.,Qty,Entry price,Exit price,Entry time,Exit time,Entry name,Exit name,Profit,Cum. net profit,Commission,Clearing Fee,Exchange Fee,IP Fee,NFA Fee,MAE,MFE,ETD,Bars
     ```
  2. **Control Center -> Executions Tab CSV (14 columns — Fills ONLY, NO realized P&L)**:
     ```csv
     Instrument,Action,Quantity,Price,Time,ID,E/X,Position,Order ID,Name,Commission,Rate,Account display name,Connection
     ```
- **Quirks**:
  - **Locale-dependent formatting**: Windows regional settings control delimiter (`,` vs `;`), decimal separator (`.` vs `,`), currency formatting (`$125.00`, `-$108.40`, `($50.00)`, `$ 1.234,56`, `0,62 $`), and date order (`MM/DD/YYYY hh:mm:ss AM/PM` vs `DD/MM/YYYY HH:MM:SS`).
  - Trailing semicolon / empty column frequently appears in semicolon-delimited EU exports.
  - `Instrument` uses space-separated futures contract format (`MNQ 03-25`, `ES 06-26`, `MES JUN26`).
  - `Profit` in `Trades` tab reflects NinjaTrader's chosen display mode (Currency, Points, Ticks, Percent, Pips) — check for `$` / `%` / currency symbols before treating as account currency!
- **Detection**:
  - `Trades` tab: headers contain `Trade number`, `Instrument`, `Market pos.`, `Entry price`, `Exit price`, `Entry time`, `Exit time`, `Profit`.
  - `Executions` tab: headers contain `Instrument`, `Action`, `Quantity`, `Price`, `Time`, `E/X`, `Order ID`.

### E. thinkorswim (Charles Schwab / formerly TD Ameritrade) Account Statement CSV
- **Sources**:
  - Real Account Statement CSV: `https://github.com/jabontz09/thinkorswim-statement-converter/blob/main/2022-06-21-AccountStatement.csv`
  - Parsers: `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/parsers/thinkorswim.js`, `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/detect.js`, and `https://github.com/Eleven-Trading/TradeNote/blob/main/src/utils/brokers.js` (`useBrokerTdAmeritrade`)
- **Multi-Section Structure**:
  - Line 1: UTF-8 BOM + `Account Statement for <account> ... since <start> through <end>`
  - Section `Cash Balance`:
    ```csv
    DATE,TIME,TYPE,REF #,DESCRIPTION,Misc Fees,Commissions & Fees,AMOUNT,BALANCE
    ```
    Sample trade row (`TYPE == TRD`): `01/06/25,09:30:00,TRD,5000002,BOT +50 AAPL @185.00,$0.00,-$0.50,"-$9,250.50","$40,749.50"`
  - Section `Futures Statements`:
    ```csv
    Trade Date,Exec Date,Exec Time,Type,Ref #,Description,Misc Fees,Commissions & Fees,Amount,Balance
    ```
  - Section `Account Trade History` (**NOTE leading empty column!**):
    ```csv
    ,Exec Time,Spread,Side,Qty,Pos Effect,Symbol,Exp,Strike,Type,Price,Net Price,Order Type
    ```
    Sample rows (verbatim shape from real export):
    ```csv
    ,6/21/22 15:23:42,STOCK,BUY,+500,AUTO,NVDA,,,STOCK,166.39,166.39,STP
    ,6/21/22 15:05:23,STOCK,SELL,-500,AUTO,NVDA,,,STOCK,166.88,166.88,MKT
    ```
  - Section `Profits and Losses` (aggregate per symbol only, NOT per trade):
    ```csv
    Symbol,Description,P/L Open,P/L %,P/L Day,P/L YTD,P/L Diff,Margin Req,Close Value
    ```
- **Realized P&L vs Fills**: **Fills only!** Neither `Account Trade History` nor `Cash Balance` provides realized P&L per round-trip trade. Must FIFO-pair executions!
- **Quirks**:
  - **Leading empty column** in `Account Trade History` (`,Exec Time,Spread,...`).
  - **Reverse chronological order** (newest fill first in `Account Trade History`).
  - **Two-digit year dates**: `M/D/YY HH:MM:SS` (`6/21/22 15:23:42`).
  - **Signed `Qty`** with explicit `+` prefix (`+500`, `-500`).
  - **Missing fees in `Account Trade History`**: Commissions & Misc Fees live ONLY in `Cash Balance` (`Commissions & Fees`, `Misc Fees`).
  - **Multi-leg option spreads**: Continuation rows leave `Exec Time` and `Spread` blank — carry forward from the first leg row!
- **Detection**: Multi-section CSV containing line `Account Trade History` followed within 3 lines by `,Exec Time,Spread,Side,Qty,Pos Effect` OR containing `Cash Balance` followed by `DATE,TIME,TYPE,REF #,DESCRIPTION`.

### F. MT-Style Brokers (MT4/MT5 Broker CSVs & cTrader)
- **Sources**:
  - Semicolon MT history CSV example & parser: `https://github.com/ivanbuziu90-dot/trade-csv-converter/blob/main/examples/metatrader-history.csv` and `https://github.com/GeneBO98/tradetally/blob/main/backend/src/utils/csv/parsers/metatrader.js`
  - Custom MT5 MQL5 export CSV: `https://github.com/svopex/forex-MT5-report/blob/main/forexreport/mt5_parser.py`
  - cTrader History columns docs (concept verification): `https://help.ctrader.com/` (via search summary referencing `Opening time`, `Closing time`, `Entry price`, `Closing price`, `Net USD`)
- **MT-Style Broker CSV (Realized P&L YES)**:
  - Semicolon-delimited closed-position CSVs exported via MT5/broker portals or Excel re-saves:
    ```csv
    Ticket;Open Time;Type;Volume;Symbol;Open Price;Close Time;Close Price;Commission;Swap;Profit
    ```
  - Localized MT5 position CSVs (e.g. Italian `Simbolo;Tipo;Volume;Prezzo;...;Prezzo;Commissioni;Swap;Profitto`) contain a title row above the header, **duplicate column names** (`Ora`/`Prezzo`), European comma decimals (`1,05210`), and space thousands separators (`4 577,86`).
  - Symbol suffixes like `EURUSD.m`, `XAUUSD.x`, `GBPUSD#` are common across MT brokers.
- **cTrader History CSV (Realized P&L YES — exact full CSV header row UNVERIFIED)**:
  - Verified column concepts from cTrader documentation: `Opening time`, `Closing time`, `Entry price`, `Closing price`, `Net USD` / `Net <CCY>` (columns are user-toggleable in cTrader's History tab before clicking Statement -> Export). Because no raw cTrader `.csv` export file was retrieved verbatim from a primary source, the exact default full header row and date format are marked **UNVERIFIED**.

---

## Summary of Unverified Details

The following specific details could not be verified directly from a raw export file or authoritative primary source during this research pass:

1. **TradingView Strategy Report XLSX non-trade sheet names**: `"List of trades"` is verified verbatim from parser source code, but the exact spelling/capitalization of the remaining sheets in TradingView's multi-sheet `.xlsx` export (commonly reported as `Performance`, `Trades analysis`, `Risk/performance ratios`, `Properties`) was not verified from a raw `.xlsx` binary.
2. **MT4 Strategy Tester HTML (`StrategyTester.htm`) exact `S / L` vs `S/L` header spacing**: Official MT4 Help prose writes `S/L` and `T/P`, whereas verified MT4 Account Statement HTML uses `S / L` and `T / P`; a raw MT4 `StrategyTester.htm` export was not retrieved verbatim to confirm spacing.
3. **MT5 Strategy Tester HTML (`ReportTester-*.html`) build 4000+ `Fee`/`Costs` columns**: Verified `ReportHistory-*.html` includes hidden `Costs` and visible `Fee` in `Deals`; verified older Strategy Tester fixtures use 13 columns without `Fee`/`Costs`. Whether current MT5 build 4000+ Strategy Tester HTML also inserts `Costs`/`Fee` into `Deals` is unverified (map columns by header text rather than position).
4. **MT5 Strategy Tester XLSX (`ReportTester-*.xlsx`) exact cell layout**: `ReportHistory-*.xlsx` single-sheet structure was verified via `TradeNote`'s XLSX parser, but no raw MT5 Strategy Tester `.xlsx` binary was inspected directly.
5. **cTrader Statement / History CSV verbatim default header row & timestamp format**: Column concepts (`Opening time`, `Closing time`, `Entry price`, `Closing price`, `Net USD`) were found in documentation summaries, but no raw cTrader CSV file was retrieved verbatim.
