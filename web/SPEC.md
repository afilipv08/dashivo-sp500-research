---
id: sp500-dashboard
type: module-design
title: SP500 Research dashboard (Dashivo)
status: draft
---

## Purpose

The local web view of an SP500 report: it shows the Excel produced by `yahoo_unificat.py` /
`improvement.py`, lets the user filter and rank it, and (when served by `dashboard_server.py`)
starts a new research run. It is a Dashivo app: same brand, designs, languages and shell as the
other Dashivo dashboards (TaskFlow, SimpleBudget, HabitFlow, Debt Tracker).

## Boundary

- **Input:** the JSON payload built by `dashboard.payload()` from the compact workbook
  (`Lista_SP500` + `Lista_Filtrata`), embedded in `<script id="data">`, or a workbook the user
  imports in the browser. The source Excel is never modified.
- **Output:** one self-contained `SP500_Dashboard.html` (CSS, JS, logos and data inlined by
  `dashboard.build_html`), plus CSV exports named `DD.MM.YYYY_hh-mmAM_SP500_Research_<part>.csv`.
- **Server contract:** `dashboard_server.py` injects `window.dashboardRunToken` before the data
  script; the page calls `POST /api/run` (body `{"resume": bool}`), `GET /api/status`,
  `GET /api/result` with `X-Dashboard-Token`. Status carries `phase` (list → quotes → export → load
  → done), `done/total`, `ok/errors`, `resumed`, `elapsed`, `eta` and, when idle, `resumable`.
  Without the token (file opened directly) running is disabled and explained.

## Research run

- `yahoo_unificat.py` downloads 4 stocks at a time; a shared rate-limit gate pauses every worker on
  Yahoo 429 (10 s doubling to 160 s) and retries. A full run takes ~4–5 min (measured 20.11.2026).
- Its stdout is the progress protocol: `PHASE <name> [total] [already-done]` and
  `[n/N] SYMBOL: status` in completion order; `Raport filtrat: <path>` names the result.
- Every finished stock is appended to `Output/.checkpoint_<YYYYMMDD>.jsonl`; `--resume` skips saved
  symbols, a fresh run discards the file, a successful report deletes it. Resuming is offered only
  for today's checkpoint, so stale quotes are never mixed into a new report.
- One run writes `Output/complet/SP500_<ts>.xlsx` (full 38-column export, kept apart so report
  globs never pick it), `Output/SP500_<ts>.xlsx` (compact report used by Investitii and the
  dashboard) and `Output/SP500_<ts>.json` (dashboard snapshot; `dashboard.load_payload` reuses it
  while it is newer than the Excel, otherwise rebuilds it, so older reports still open).

## Decisions

- **Dashivo is vendored, not re-imitated.** `dashivo/` holds copies of the shared Dashivo files
  (see `dashivo/README.md` for the few local changes); `web/` holds only SP500 code. Updating the
  look means re-copying from `Reusable_Skill_Dashboards`, not editing CSS here.
- **Designs:** Dashivo Red (default), Midnight Orange, Cream Pastel. **Languages:** en-US, de, fr,
  es, it, ro; Romanian on first run (user's request), then the remembered choice.
- **UI text is English source,** translated at DOM level by the Dashivo engine from
  `web/i18n_sp500.js`. Market data (symbols, companies, sectors, numbers) sits in `.notr` and is
  never translated; Excel financial labels (Strong Buy … Sell, Total Analysts, Latest Rating …)
  stay English. Status/issue messages from Python (`dashboard.analyze`, `dashboard_server`) are
  English source for the same reason; per-stock progress lines (`[n/N] SYMBOL: status`) are data.
- **Titles** are short everywhere: a page's card heading repeats its menu name (e.g. Technical, Fair value, Backtest) instead of a sentence,
  and the explanatory sentence sits in the card subtitle.
- **Pages** (menu labels are deliberately one or two words; the first two Top 10 names are the user's own): Overview, Research,
  Top (with the sub-pages Top 10 returns, Filtered, Simulations and Calendar, indented in the menu), Sectors, Fear & Greed Analysis,
  Technical, Fundamentals, AI agents, Fair value, eToro, All stocks, AI prompts, Sources, Method, Portfolio (several named
  portfolios), Settings, and for Crypto Crypto Top 10, Levels, BTC cycles, X & sentiment, routed in-app (`App.go`) with a first-run tour and a Ctrl/⌘+K palette.
- **Filters:** a list of optional criteria (`null` = no limit) applied to the full loaded list and
  shared by Overview, Top 10 and Filtered list: thresholds (distance from 52-week low, min Total
  Analysts, max Sell / Underperform / Hold, min Strong Buy + Buy), min–max ranges (price, upside,
  Buy+SB share, min-target proximity), multi-select consensus and sectors, search. Defaults are
  12 % / 12 / 0 / 2 / Hold ≤ 2 — Hold ≤ 2 is the user's deliberate choice even though the Excel
  `Lista_Filtrata` does not filter Hold (on 20.11.2026: 3 vs 63 stocks).
- **Top 10 layout:** a compact filter bar (presets, the six thresholds with their “−N” badges,
  search, ranking) with ranges / consensus / sectors under a collapsed “Advanced filters”. Cards are
  small (3 per row): one price axis (52-week band, price, min / mean / max targets), a recommendation
  bar with shares written inside, four short stats. The same card is the portfolio hover card.
  A banner above the filters shows the date and time of the research behind the report (parsed from the report
  file name, hidden when unknown); live prices are timestamped separately.
- **Logos** load from financialmodelingprep.com by symbol with a colored monogram fallback (offline
  or missing); a few symbols return a blank image that the browser cannot detect. Sectors use 11
  GICS line icons. `dashboard.PAYLOAD_SCHEMA` versions the JSON snapshot so a field change
  (e.g. the 52-week `high`) rebuilds cached reports.
- **Full SP500 list** is filtered independently of the criteria above: one filter per column header,
  its kind inferred from the data (numbers → min–max, with `%` columns entered in percent; ≤ 15
  distinct values → list; otherwise “contains” text). Column filters persist separately
  (`dashivo-sp500-colfilters`); CSV export takes the filtered, sorted rows.
- **Global Stocks by Market Cap** (`web/global.js`, `global_stocks.py`): about 11,000 companies from the
  CompaniesMarketCap CSV (rank, market cap and price in USD, country) with moves Today … 5Y calculated from
  Yahoo daily closes in the listing's currency. Collected daily by `global.yml`, kept as one file on the
  force-pushed `global-data` branch, loaded only when the page opens, 100 rows per page. Missing stays empty.
- **Economy** (third menu section; `web/economy.js` data + charts, `web/economy_pages.js` pages, `economy.py`):
  every country the World Bank reports (~214), 60 completed years, 17 indicators (World Bank; public debt and
  budget balance from the IMF) plus calculated world and continent positions. Pages: World economy (continents,
  treemap, year player), Compare countries (up to 8, fixed colours; time charts, ranking, bubble chart) and
  Country profile. Charts are our own SVG: hover, drag to zoom, legend hide/isolate, lines/bars/areas, log scale.
  Continents are our split of World Bank regions; Russia and Turkey count in Europe.
  Refreshed weekly; `Output/economy.json` is the committed fallback.
- **Presets** keep both views reachable: “As in Excel” (no Hold limit) and “As in Top 5 Investitii”
  (BUY, Sell 0, Hold ≤ 1, SB+B ≥ 15, valid minimum target — must stay equal to
  `improvement.select_candidates`), plus user-named presets. Filters, ranking and presets persist in
  `localStorage`. Each filter shows how many stocks fail only that filter (would return without it).

## Live prices

- Requested on every opening of the dashboard (served mode only): `POST /api/live-prices` with all
  symbols → `live_prices.refresh` does one batch `yf.download` and caches
  `Output/live_prices.json`; `GET` returns the cache, shown first and kept until the next opening.
- Re-requested every 5 minutes while the dashboard is open; Top 10 cards show report and live price
  side by side with the live time.
- Shown as two columns after the report price in the Filtered and Full lists (“Live price”, “Live
  vs report (%)”). Display only, by decision: filters, rankings and Top 10 keep the report price so
  they stay identical to the Excel.

## AI analysis

- The AI analysis page lists the current Top 10 (same filters and ranking as Top). Each
  stock's button opens the chosen assistant in a new tab with the prompt prefilled in the URL
  (ChatGPT `?q=`, Claude `new?q=`, Perplexity `search?q=`; Gemini has no such link, so it gets the
  clipboard only) and also copies the prompt. No API key and no server call: the user's own AI
  account does the analysis.
- The prompt lives on the Settings page (browser storage): the user's default text with `{TICKER}` /
  `{COMPANY}`, plus, by default, a data block from the report. The data block is in Romanian
  because it is part of the prompt, not of the UI.

## Fear & Greed Analysis

- The page opens in a simple view (today's reading in plain words, past outcomes after 1 month / 3 months / 1 year on the
  CNN sample, last 12 months); everything below is behind “Show the detailed analysis”.

- `fear_greed.py` builds `data/fear_greed.json` (build_site, at most every 6 hours; `GET /api/fear-greed` locally): CNN Fear &
  Greed daily values since 2011 from the public archive github.com/whit3rabbit/fear-greed-data (CNN blocks automated reads of
  its own endpoint; the archive rebuilds the CNN-era rows from it every US trading day), ^GSPC and ^VIX daily closes from Yahoo.
- Backtest: signal on day t → entry at the next S&P 500 close (no look-ahead), exit at the first close on/after entry + 7/30/90/180/365
  calendar days, only completed windows. Primary numbers are independent trades (a band re-enters only after its trade exited);
  overlapping all-days numbers and the any-day baseline are kept for comparison. Two samples: since 2011 and the CNN era (2021-02-01+),
  because the archive calls earlier values less accurate. VIX regimes since 1990 are a cross-check with the same rules.
- Long history (sample "Since 1929", the default): a Dashivo reconstruction of the index from components with free history —
  momentum (vs 125-day average), 52-week-range strength, realized volatility vs its 50-day average (1928+), up/down volume
  breadth (1950+), stocks vs 10-year Treasuries over 20 days (^TNX, 1962+), Baa−Aaa spread vs its 1-year average (FRED, monthly
  shifted one month before 1986, daily after), VIX vs its 50-day average (1990+). Each is a percentile among its previous
  3 years only (no look-ahead); the index is their equal-weighted mean with at least 3 components. Validated against CNN
  (correlation, average gap, same band). Today's band for that sample is read on the reconstruction, not on CNN, so history
  and today share one scale. Volatility regimes also run on 30-day realized volatility since 1928. Dates ship as start + day gaps.
- Simulator = the historical distribution of today's band (P(up) with Wilson 95% CI, mean/median, p10/p50/p90 scenarios,
  Reward/Risk = P(up)·avg gain ÷ P(down)·avg loss). Opportunity score 0–100: per horizon 40% win-rate edge, 40% median edge,
  20% drawdown edge vs any day, shrunk toward 50 by n/(n+10), horizon-weighted. Shown as estimates, never as forecasts.

## Sections

The menu has two sections, switched under the logo: **Stock market** (everything above) and
**Crypto**. Inside Stock market the index pages sit under a foldable tree node (`NAV_TREE`:
Stock market → SP500 → Overview … Methodology), so other indices can be added as siblings; the
portfolio stays at section level because it can hold stocks from any index. Each `NAV` entry carries its section (`all` = both, e.g. Settings); opening a page
switches to its section, and the last section is remembered.

## Crypto

- Scope by decision: the top 10 coins by market cap, no screening/filters like the stock market.
- `crypto.py` builds `Output/crypto.json` (served by `GET /api/crypto`, rebuilt by
  `POST /api/crypto/refresh` on the first crypto page of each opening): CoinGecko markets + global,
  alternative.me Fear & Greed (60 days), Bitstamp BTC daily since 2011, one Yahoo batch for the other
  coins' year of history (kept only if its last close is within ±15% of CoinGecko, which rejects
  ticker collisions) with CoinGecko's 365-day history as fallback. Market data at most every
  10 minutes (public API limits), history every 12 hours; a failing source keeps the old data.
- **Key levels** = swing highs/lows of daily closes (3 years for BTC, 1 year otherwise) clustered
  within ±3.5%, with touches and last touch; nearest 3 supports and resistances drive the
  bullish/bearish scenarios. Stablecoins get no levels. Indicators: MA50/MA200, RSI14, 30-day
  volatility, 52-week range, ATH.
- **BTC cycles:** one cycle per halving; the peak is searched in the first 900 days (later highs are
  the next cycle's run-up — without this the 2020 cycle peak lands in 2024), the bottom is the lowest
  close after it. The “if history repeats” box is a statistical analogy over completed cycles.
- **X:** there is no free X API, so posts are not fetched; the page opens X searches (top posts,
  posts from a curated account list) and an AI summary prompt, with Grok as the default assistant
  because it reads X. The crypto prompt is edited in Settings.

## Demo portfolio

- Simulated investing only, no real money. `portfolio.py` owns `Portofoliu/portfolio.json` (atomic
  writes under a lock): starting capital (default 10 000 USD, never below what is invested), deposits,
  open positions, closed positions and the last price per symbol. Cash, values and P/L are derived on
  read, never stored.
- Buys and sells use the live Yahoo price at that moment (fallback: report price on buy, last known
  price on sell, marked by `source`); shares = amount / price, fractional; each buy is its own
  position. A buy stores a snapshot of the analysis card so the Portfolio page shows, on hover, the
  analysis the decision was based on, unaffected by later reports.
- Routes (token-protected): `GET /api/portfolio`, `GET /api/portfolio/history?id=` (daily closes since
  the buy), `POST /api/portfolio/{buy,sell,deposit,capital,prices}`. Prices refresh automatically every
  5 minutes while the dashboard is open — by the user's choice there is no manual price button.
- “Invest” is offered on the Filtered list and Full SP500 list rows only (not on Top 10 cards).
- **Several named portfolios** (up to 20, names 1–40 characters, unique ignoring case): each is a separate account with its own
  capital, cash, positions, closed positions and prices. `Portofoliu/portfolio.json` holds `{"portfolios": [...]}`; a file written
  before this existed becomes the first one ("Main portfolio"), and the browser copy (GitHub Pages) migrates the same way. Every
  portfolio call names its portfolio (`portfolio` in the body, `?id=` for reads; omitted = the first), the answer carries the short
  list (`portfolios`), `create`/`rename`/`delete` are extra actions, and the last portfolio cannot be deleted. The chosen portfolio is
  remembered on the device; the Invest dialog asks which portfolio to spend from and shows its cash. In the browser every `await`
  runs before the store is read, because a price refresh in flight once overwrote a delete (read-modify-write across an await).
  Backups export and import all portfolios (an older single-portfolio file is accepted).

## Explanations on hover

Every derived number explains itself on hover with its formula and the actual values (weighted
score, analyst total, target proximity, upside, distance from the low), each recommendation
segment shows its analyst count, each filter shows its meaning and how many stocks it removes on
its own. The latest rating explains the grade and lists recent rating changes, fetched on first
hover from Yahoo (`ratings.py`, `GET /api/ratings?symbol=`, cached a day).

- Report table headers (Filtered, All stocks) explain their column on hover: what it means in plain words, the formula when the
  dashboard computes it, and the source (`COLUMN_HELP` in `web/views.js`). On phones a small ⓘ in the header shows it, so a tap on the
  header still sorts. The Technical analysis tables do the same (`TECH_COLUMN_HELP` in `web/technical.js`): each column says what it
  measures, how it is computed (thresholds, windows, vote counts) and whether it follows TradingView's rules or the dashboard's own.
  In a stock's detail, every one of the 33 votes explains itself in plain words (`VOTE_HELP`): what the indicator measures, when it
  votes Buy and when Sell (the exact conditions of `technical.py`), and what it says now, with the current reading when the data has it
  (e.g. "RSI 42.6"). Every value in the facts grid (`FACT_HELP`) says what it is and how to read it. The texts must change together with
  the rules in `technical.py`.

## Online version (GitHub Pages)

- The user does not keep the PC on, so the dashboard also runs without it: repository
  `afilipv08/dashivo-sp500-research` (public, required by free Pages; it holds code and market data only),
  site `https://afilipv08.github.io/dashivo-sp500-research/`, installable on the phone (manifest, icons,
  service worker with network-first offline cache).
- `build_site.py` builds `site/`: the same app with `window.dashboardStatic`, plus `data/live_prices.json`,
  `crypto.json`, `ratings.json` (filtered list), `history.json` (1 year of daily closes, one shared date
  list), `intrinsic_values.json`, and `meta.json`. Ratings, history and valuation snapshots are reused
  from the published site while fresh; valuation source failures retain last-good data when available.
- In site mode `web/static.js` answers every `/api/*` call: files for data, `localStorage` for the demo
  portfolio (same rules as `portfolio.py`, with export/import backup because it lives on one device), and
  “Run research” opens the GitHub workflow page. The PC version is unchanged.
- Intrinsic-value source data is fetched during the build, never from browser JavaScript except the
  provider's official Fair Value Calculator SVG embed. `SEC_CONTACT_EMAIL` is supplied to the Pages
  build only as a GitHub Actions secret and is used only in the SEC User-Agent; neither it nor raw SEC
  responses are published. The browser and local server consume the attribution-safe static snapshot.
- GitHub Actions: `research.yml` once per calendar day, Europe/Bucharest (a two-hourly schedule feeding a gate, see Top 10 returns) and on demand runs `yahoo_unificat.py`, commits reports and Top 10 returns, then publishes; `site.yml` refreshes prices every 30 minutes in US
  market hours, crypto every 2 hours, and rebuilds after every push to `main`. Its deploy token is limited to
  `contents:read`, `actions:read` (Pages artifact lookup), `pages:write`, and `id-token:write`.
- `deploy-pages` intermittently reported "Found 0 artifact(s)" right after the upload (about half of the runs on 25.11.2026,
  succeeding on re-run), so both workflows wait 30 s between the upload and the deploy; re-running the failed job is the fallback.
- Yahoo silently throttles cloud runners (quotes come back empty, no 429): `yahoo_unificat.retry_failed`
  retries failed stocks slowly, then fills price and 52-week range from one batch of daily history
  (`price_field = history 1y`). First cloud run before this: 432/503.

## Making changes (keep GitHub and the local copy in sync)

The local folder and `origin/main` must always end up identical, by the user's request:
1. `git pull --rebase` first — the daily GitHub research commits new reports and `Output/top10_history.json`.
2. Change and test locally (`python -m unittest`).
3. Commit and `git push`; `site.yml` rebuilds and publishes the site, and a running local server is restarted.
Only bot commits touch `Output/` and `Investitii/`, so code changes do not conflict with them.

## Price chart (back of the Top 10 card)

Every Top 10 card (`stockCard`, so also the Sectors drill-down) has a small ↻ button that turns it over like a page; the back
(`web/pricechart.js`) shows the stock's price chart with ranges 1D, 5D, 1M, 6M, YTD, 1Y, 5Y and Max. You can hover or tap it for date, price and the
change since the range start; drag to pan, wheel or pinch to zoom, double-click to reset. A turned card stays turned (with its range and zoom) when the page
re-renders for live prices, because the back is built once per stock and reattached.
- **Chart library:** TradingView Lightweight Charts v4.2.3 (Apache-2.0), vendored in `web/vendor/` and inlined like the other scripts; the attribution logo
  stays on. A hand-made SVG chart was rejected: pan, zoom and crosshair would be weaker re-implementations.
- **Data** (`price_charts.py`): Yahoo Finance split-adjusted closes (`auto_adjust=False`, as Yahoo's own chart), in three series: intraday 5 days at 5 minutes, daily
  5 years, monthly all history. Locally `GET /api/chart?symbol=X` answers live for any stock (cache: intraday 5 min, daily/monthly 12 h). Online,
  `build_site.py --refresh` writes `data/charts/<SYM>.json` for **every** stock, because the Top 10 depends on the visitor's filters. Daily/monthly are reused from the
  published file for 12 h; intraday is refetched on every build (~30 s for 503 stocks). A failed download keeps the previous series. Daily ranges end at the live
  price when it is newer (weekdays after the open only); intraday times read in New York market time.
- **Targets:** the analysts' min / mean / max targets are thin, dashed, semi-transparent lines with their value on the price axis (colours of the card's 52-week axis).
  Each line has a pulsing dot at the last price point, labelled with the distance from the price. The price scale stretches so the targets stay in view; the
  "Targets" toggle hides them and rescales. Missing history shows its reason on the back.

## SP500 list and Favorites

The SP500 list page (`web/screener.js`) shows every stock of the report, unfiltered until the user filters, independent of the Top 10 filters,
in the Top 10 card format laid out as a table: stock, sector, report and live price, the 52-week axis with the analyst targets, the recommendation
bar, analysts, proximity to the minimum target, upside, distance above the 52-week low, score, consensus, latest rating (history on hover), the
Technical and Fundamental verdicts and the fair-value gap, with an Invest button. Every column has an **Excel-style AutoFilter** (▾): sort
ascending/descending, and either a value list with search, counts and "(Select all)" (categories; values offered are those left by the other
filters, as in Excel) or a condition (≥, ≤, between, equal, top N, bottom N, above/below average, empty, not empty; percentages typed in percent);
the stock column has text conditions (contains, does not contain, begins with, equals). Filters combine; relative ones (top N, averages) are
applied last to what the others leave. Active filters show as removable chips; quick presets set column filters, and "As in Top"
shows the stocks the Top 10 filters let through. Filters and sort are remembered on the device; CSV exports the rows in view.

A ☆ on every row (and in the company detail of Sectors and Favorites) adds the stock to **Favorites**, kept in the browser (`localStorage`,
with the date and the price when starred, like the demo portfolio on the phone). The Favorites page lists them with every analysis and the
change since they were starred; a click opens the company detail, ★ removes it, and the menu shows how many there are.

## Sector analysis

The sector page summarizes the full reported SP500 universe, independent of Top 10 filters. It groups by the report's GICS sector field and compares company count, average live-vs-report price change, analyst Buy+Strong Buy share/consensus, mean analyst-target upside, and mean minimum-target proximity. Live change uses only symbols with a quote and is not a historical-period return; recommendation/target metrics remain report-derived.

Drill-down: clicking a sector opens its companies directly under that row (one sector at a time; click again to close), with price and live price, live change, consensus, Buy+SB, analysts, upside and min-target proximity, sortable by any column. Clicking a company opens its detail inline: the same analysis card as Top 10 (52-week axis, targets, recommendation bar, rating history on hover) and the Technical, Fundamentals and Fair-value verdicts the dashboard computes for any stock, plus Invest, eToro and "filter this sector in Top 10". It works for every company, not only the Top 10; verdicts show "Loading…" until the market history and valuation snapshot arrive, then the page re-renders, and missing data shows as unavailable.

## Top 10 returns

- After every research run (PC and GitHub) `top10_history.record` stores the day's Top 10 for the three presets
  in `Output/top10_history.json` (committed): one entry per day, latest run of the day wins, with price, proximity,
  upside, score and how many stocks matched. Its preset rules and ranking copy `web/data.js` and must stay equal
  (tested against the Investitii Top 5). `--backfill` rebuilt it from the saved reports.
- The online research runs **once per calendar day** (Romania time), at any hour: by the user's decision only the daily cadence matters,
  not the time. GitHub starts scheduled jobs hours late or drops them (on 26–27.11.2026 every run started after midnight and an
  earlier 16:00-based gate skipped them all, leaving a two-day gap), so `cron: '17 */2 * * *'` (every two hours, off the full hour)
  feeds a gate that runs only when today's date is not yet in `Output/top10_history.json`; manual runs always execute.
- Backup trigger on the owner's Mac: launchd agent `com.dashivo.sp500.daily-research` (in `~/Library/LaunchAgents`, log in
  `~/Library/Logs/dashivo-daily-research.log`) runs `daily_research_trigger.sh` at 09:05, 13:05, 17:05 and 21:05 (a missed time runs on
  wake). It reads the history on GitHub and starts the workflow only when today has no research and no run is in progress, using the
  GitHub CLI login already on the Mac (no stored token). It only helps when the Mac is on; a fully external trigger (e.g. cron-job.org
  calling the `workflow_dispatch` API) would need a fine-grained token limited to this repository's Actions, created by the owner.
- **Selection strategies** are one registry, `top10_history.STRATEGIES`: name, number of picks, ranking, and the filter rules in
  `PRESETS`. `load()` attaches their public description as `strategies` to the history payload; it is never stored, so the
  registry stays the only source. The Top 10 returns, Simulations and Calendar pages read the strategy list and pick counts from
  that payload (`strategyList()` in `web/history.js`; a fallback copy serves an older published file). A new strategy is one
  registry entry, plus the same preset in `web/data.js` when it is also a dashboard filter.
- The Top 10 returns page is grouped by strategy:
  - **Strategies compared:** one row per strategy plus “My saves”. Each row shows picks a day, days, the average change since
    selection (live price vs report price that day), the S&P 500 over the same days (latest close / close on or before the selection
    day − 1, as the simulations), the difference, days ahead of the S&P 500, picks in profit, and the latest day.
  - **How the stocks are chosen:** for the open strategy, every rule in plain words, the ranking, the number of picks and the
    universe, with a button that applies the same filters on Top.
  - **Detail:** the strategy's KPIs, change since selection, most frequent stocks and day list, counting only its picks (Top 5 = first
    five). “My saves” are Top 10 lists saved from the current filters on the device, each with its own filters written above it.
- The Returns calendar page (`web/calendar.js`, a Top sub-page) colours each trading day green or red by
  the equal-weighted day-over-day price return of the Top 10 selection in force that day: the latest saved selection
  made on an **earlier** date, because a selection is made at some hour of that day, often during the US session, so its first full
  day is the next one. Hover shows the portfolio and S&P 500 percentages and each pick; a click lists the picks. Days
  without a market close, without a prior selection, or with no usable prices stay grey; nothing is estimated. It reads the
  same `top10-history` and `market-history` data as the simulations.
  - **Layout:** a month summary (month return and S&P 500 compounded over the days with a selection, the difference, green days, best
    and worst day, current streak) and month pills for navigation. The calendar has weekday tiles only (Mon–Fri) plus a compounded
    **week** total. Each tile shows the day, the portfolio return as the headline, the S&P 500 under it and ▲ when ahead; its colour
    deepens with the size of the move (±2% saturates; big moves turn solid with white text). Closed market days are striped,
    days before the first selection are muted, future days dashed. Under it sit a cumulative month chart (portfolio vs S&P 500,
    Lightweight Charts) and a day panel with each pick as a diverging bar; the panel opens on the latest day.
- Simulation cohorts use each saved Top 5/Top 10 selection and report entry prices, with $10,000 equally
  allocated across eligible picks. The page compares 1-, 2- and 3-calendar-month price returns against the
  S&P 500; it uses the first available close on/after each endpoint, and shows future or unavailable results
  as pending/missing rather than estimating them. Dividends, fees and taxes are excluded; the daily index
  close is an approximation to the report's intraday stock prices.
  Each cohort row expands to its picks with entry price, latest available close and the return since selection,
  plus the S&P 500 since the selection day, so every day's selection can be followed individually.

## Fair value

The Fair value page (`web/intrinsic.js`) shows the current Top 10 (and any stock picked) from `data/valuation.json`, which `valuation.py`
builds (at most twice a day) from the Yahoo statistics kept in `data/fundamentals.json` (`raw`) and the valuation snapshot; the local
server serves it at `/api/valuation`.
- **Eight calculated methods**: discounted cash flow (5 years at revenue growth held to 0–12%, then terminal value), Graham Number,
  Gordon dividend discount (only for payers), Greenwald earnings power value, Peter Lynch fair value (P/E = growth + dividend yield, growth
  held to 5–25), peer P/E and peer EV/EBITDA multiples (median of the company's group: its GICS sector, REITs apart, the universe when a group
  has fewer than five), residual income (justified P/B). Required return = 4.5% risk-free + beta × 5% held to 7–13%; terminal growth 2.5%;
  tax 21% — baseline assumptions, shown with every result.
- **Five external sources**: Equity Rank, Zyberno (approximate per share), Slate Finch (fair value + range from SEC filings; credit, link and
  its not-advice notice shown; its IEX closes are not used), SweetValueLab (median model value + range, CC BY 4.0), and the Fair Value
  Calculator badge.
- Every cell says one of: a value (with the gap to the live or report price), **No data** (which input is missing) or **Not applicable**
  (e.g. no dividend, negative free cash flow); and how the method **fits the industry** — suited, limited fit or not suited, with the reason
  (e.g. free cash flow and EBITDA are not meaningful for banks; the Graham Number undervalues asset-light technology; REITs are valued on FFO).
  Hover shows the formula, the inputs, the assumptions and the fit; clicking a stock lists every explanation at once (also for phones).
  "Not suited" values stay visible, struck through, and are left out of the **median** of all usable estimates.
- The SEC Company Facts methods (`intrinsic_value.py`) still need the `SEC_CONTACT_EMAIL` secret and are not part of this page until it is set.
## Verdict

The Verdict page (`web/summary.js`, first sub-page of Top) puts the analyses of the current Top 10 side by side so they
bring value together: technical verdict, fundamentals verdict, fair-value median against the price (needs two estimates; ≥ +15% positive,
≤ −15% negative), and the saved ratings of TradingAgents and Vibe-Trading. Each column votes +1/0/−1, the last column counts them
(≥ net +2 leaning positive, ≤ net −2 leaning negative, otherwise mixed; fewer than two signals = not enough). Equal weights; the signals are
not independent (the programs read the same market data), thresholds are baseline choices, and a missing signal is left out, not guessed.
The Fair value page also shows the median of the positive estimates with its range and the gap to the price. Pages that depend on the
market history or on the valuation snapshot re-render when those finish loading (a page opened first used to stay on "Loading…").

## Decision pages (Today, Stock sheet, Signal scorecard, Risk calculator, Portfolio risk)
`web/decision.js`, menu group DECISIONS. They combine data the site already has; a missing figure shows "—".
- **Today**: market regime, Fear & Greed, VIX, S&P 500; upcoming US releases (`macro_calendar.py`, official dates to end of 2027: extend the list then); Top 10 changes between the two latest research days; favorites with next earnings; biggest S&P 500 moves.
- **Stock sheet**: four verdicts (same equal-weight rule as Verdict), price, automatic warnings, P/E against its own 5 years, earnings against expectations, estimate revisions, dividends. Extras come from `stock_insights.py` (workflow `insights.yml`, branch `insights-data`, `data/stock_insights.json`).
- **Signal scorecard**: `signal_log.py` appends each day's verdicts to `Output/signals_log.json` (from 2026-12-08, nothing back-filled) and `data/scorecard.json` compares them with the S&P 500 after 1, 3, 6 months and so far.
- **Risk calculator**: long positions only. Size = accepted loss ÷ loss per share, with all fees included, capped at the amount (no leverage). eToro fees checked 2026-12-08 on https://www.etoro.com/trading/fees/ (real stock $1/$2 per side; stock CFD 0.15% per side, 2 cents/share up to $3; $5 USD withdrawal); conversion and overnight rates are typed by the user. Update the text and date when fees change.
- **Portfolio risk**: weights, sectors, volatility, beta, worst day and correlation matrix from `data/history.json`.

## Top: filters and the applied list
The section is called **Top**. Every filter box has a × (empties it); every preset, built-in ones too, has a × (built-ins can be restored); "+ Save these filters" keeps a named set on the device. **Apply to the pages below** freezes the companies passing the filters (ranked first, at most 30) in `localStorage` (`dashivo-sp500-applied`): Verdict and Signals then use them, and Top returns, Simulations and Calendar get a "My filtered list" strategy. Results count from the day applied; the Calendar also shows earlier days and says they are not a track record. Signals exist only for the stocks of the daily run.

## Investment journal (demo portfolio)
No purchase without a written reason (30+ characters, 5+ different words) and a check date (1, 3, 6 or 12 months); target price and "what would prove me wrong" are optional. Enforced in the dialog, in `static.js` (online) and in `dashboard_server.py` via `portfolio.clean_thesis`. The Portfolio page lists every position with its reason, result against the S&P 500 over the same days and the owner's own verdict (right / partly / wrong + note, `POST /api/portfolio/review`). Positions bought earlier show that no reason was recorded; nothing is back-filled. This covers the site's demo portfolio, not orders placed at a broker.

## Signals

- Page `signals` (menu child of Top, after Verdict) answers one question: is today a good day to buy the stocks in Top, and
  why. Plain words first: (1) the market, Favourable / Mixed / Unfavourable with its impact on buying; (2) one −2..+2 bar per
  stock with the watch (+0.5) and buy (+1.2) lines; (3) for the chosen stock, the decision, each pillar's points (weight ×
  value), the five timing checks, stop and next earnings. A banner says so when quality cannot be checked for any stock and
  what that blocks. Expert market details and methods are folded away.
- Rule for every page: a figure is shown with what it changes for the decision (its impact), not on its own.
- Data: for the current Top list, 27 trading and investing methods plus the funnel score, computed once a day by `signals.py` into `data/signals.json` (route `/api/signals`).
- **Stocks covered:** every preset's Top 10 of the latest `top10_history` day, then the filtered list, at most 80
  (`signals.target_symbols`). A stock outside that set (custom filters) shows "Not analysed in today's run".
- **Market regime:** SPY vs its 200-day average, VIX vs VIX3M, high-yield spread (FRED BAMLH0A0HYM2) vs its 6-month average
  and 1-month change, share of S&P 500 stocks above their 200-day average (from `history.json`), CFTC leveraged-fund
  positioning in E-mini S&P futures (3-year percentile). Each +1 / 0 / −1; ≥ +2 Risk-on (1% risk per trade), ≤ −2 Risk-off
  (no new longs), otherwise Neutral (0.5%); fewer than 3 known indicators = Unknown.
- **Funnel:** Quality 30% (five checks from SEC XBRL; only computable checks count, at least three, scaled to five),
  Positioning 25% (Form 4 insider buys/sells, Yahoo short interest, put/call open interest), Timing 25% (50/200-day
  averages, breakout or 50-day pullback, volume, RSI), Sector 20% (sector ETF rank by 3- and 6-month return vs SPY).
  BUY ≥ +1.2, WATCH ≥ +0.5. Overrides: good quality with bad timing = WATCH; Risk-off, unknown quality, an Altman
  distress flag or earnings within 14 days cap BUY at WATCH; Beneish M > −1.78 = AVOID.
- **Sources:** Yahoo Finance (prices, short interest, option chains, earnings calendar), SEC EDGAR (companyfacts,
  submissions, Form 4, 10-K text, 8-K item 2.02 for the earnings release time), FRED public CSV, CFTC Socrata API,
  ApeWisdom (Reddit mentions). SEC parts need `SEC_CONTACT_EMAIL` (repository secret); without it they show NO DATA.
  Yahoo extras are fetched one stock at a time (parallel requests get HTTP 429/401). A full run for ~50 stocks takes about
  2–3 minutes; 10-K comparisons are cached in the published file by accession (at most 12 new per run).
- **Refresh:** `build_site.py --refresh` reuses the published file while it is under 20 hours old and covers every target
  symbol; otherwise it recomputes. Method texts are English data (not translated); names, labels and conclusions are UI text.
- **Not available free, by decision shown as N/A:** Google Trends (no server API), IV rank (replaced by ATM IV ÷ 30-day
  realized volatility), 13F holder changes, BVB (S&P 500 only), ML ranking (not built yet).
- The Verdict page has a Signals column: BUY +1, WATCH 0, PASS/AVOID −1.

## Technical analysis

The Technical analysis page (`web/technical.js`) shows the current Top 10 (and any other stock picked) from `data/technical.json`, which
`technical.py` computes at build time from three years of adjusted daily OHLCV (Yahoo Finance) for every stock and the S&P 500; it is
recomputed at most twice a day and served locally by `/api/technical`. The browser does no indicator maths.
- **33 votes in four groups**, each -1/0/+1: 15 moving-average and 11 oscillator conditions exactly as TradingView's published
  Technical Ratings rules (SMA/EMA 10–200, VWMA 20, Hull 9, Ichimoku; RSI, Stochastic, CCI, ADX, Awesome, Momentum, MACD, Stoch RSI,
  Williams %R, Bull Bear Power, Ultimate), plus 4 volume checks (OBV vs its 20-day average, Chaikin Money Flow ±0.05, MFI, up vs down
  volume) and 3 relative-strength checks against the S&P 500 (3 and 6 months, 12-1 momentum, ±2 points). Where TradingView's text leaves
  the up/down trend open (Stoch RSI, Bull Bear Power) the trend is price vs its 50-day average — our choice. Indicators without enough
  history do not vote.
- Group score = mean of its votes; **composite verdict** = mean of the four groups; categories use TradingView's thresholds
  (±0.1, ±0.5). The TradingView-only rating (moving averages + oscillators) and a weekly rating are shown next to it. Context values
  (ADX/DI, ATR, Bollinger, 30-day volatility, swing support/resistance, classic pivots, 52-week range, returns, relative returns, last
  golden/death cross) are shown, not voted.
- **Track record**: for every stock, the last 252 days with a known 60-day outcome are scored; pooled over the universe, the average
  forward return over the S&P 500 at 5, 20 and 60 days per verdict category, with the Strong Buy − Strong Sell spread, for both the
  composite and the TradingView-only rating; each stock also shows its own 20-day record. Windows overlap, so days are not independent,
  and one year is one market regime. On 27.11.2026 (Sep 2025–Sep 2026 scored) the composite spread was ≈0 / +1.0 / +2.3 points at 5 / 20 /
  60 days and the TradingView-only spread about zero, which is why the volume and relative-strength groups are part of the verdict.
- Other pages (Verdict, Sectors company detail) use the composite verdict through `techVerdict()`.

## Fundamental analysis

The Fundamental analysis page (`web/fundamental.js`) shows the current Top 10 (and any stock picked) from `data/fundamentals.json`, which
`fundamentals.py` builds once a day for every stock (about 2–3 minutes) and the local server serves at `/api/fundamentals`.
- **Sources**: Yahoo Finance company statistics (`Ticker.info`: margins, returns, growth, debt, liquidity, cash flows, P/E, PEG, EV/EBITDA,
  P/S, P/B, dividends, analyst mean, beta), the Equity Rank public per-stock page (pillar scores, 3-year FCF growth, ROE and gross-margin
  trends, last earnings surprises, next earnings date; attribution shown) and the Zyberno CC BY 4.0 row (ROIC).
- **32 metrics in 7 pillars**: profitability, growth, financial health, valuation, cash flow and earnings quality, fundamental momentum,
  shareholder returns. Each metric is **ranked within the stock's GICS sector** (direction-aware percentile, −1 worst … +1 best; the whole
  universe when fewer than five peers have it), because absolute thresholds misjudge whole industries. Pillar = mean of its ranks; score =
  mean of the pillars (at least three); Strong ≥ +0.35, Good ≥ +0.1, Weak ≤ −0.1, Very weak ≤ −0.35. Negative P/E, PEG, EV/EBITDA and P/B
  are not valuations and are left out; dividend metrics count only for payers. The detail shows every metric with its sector median.
- Other pages (Verdict, Sectors company detail) use this verdict through `fundVerdict()`. The thresholds are baseline choices, unconfirmed;
  sources can lag the latest filings.

## TradingAgents & Vibe-Trading (programs on the owner's PC)

The TradingAgents & Vibe-Trading page (`web/agents.js`, `agents_bridge.py`) queries programs installed on the user's PC for the current Top 10
and keeps every answer in the platform. It is **local only** by decision: a run spends the owner's AI account and minutes, and
the results are model output. The bridge never reads or copies keys. A tab per program; one run at a time across programs.
- **TradingAgents** (default `~/5_GitHub_programs/TradingAgents`, override `TRADINGAGENTS_DIR`; data in `~/.tradingagents`, override
  `TRADINGAGENTS_HOME`): the newest readable saved report per symbol under `logs/reports/<SYMBOL>_<timestamp>/` gives the
  five-tier rating, analysis date and ~330 characters of the portfolio decision's executive summary; `complete_report.html` opens
  from `/agents-report/<name>` (validated name, loopback visitors only). A run is `python -m cli.main --ticker … --date today
  --analysts … --save --no-show --html` with the repository's own virtualenv (its `tradingagents` launcher points to an old path),
  taking provider, models, depth and analysts from the CLI's saved `cli_prefs.json`; killed after 45 minutes.
- **Vibe-Trading** (`vibe-trading` on the PATH or `~/.local/bin`, override `VIBE_TRADING_BIN`; its provider is set in
  `~/.vibe-trading/.env`): `vibe-trading -p "<fixed prompt>" --no-rich` (plain output; `--json` carries no answer text). The final
  answer is read from the block after the run header, the Bullish/Neutral/Bearish verdict from its "Verdict" line, killed after 20
  minutes. Its answers redact figures it cannot ground, and a run may degrade to a deterministic fallback; both are shown as given.
- Every successful result is saved in `Output/pc_analysis.json` (written atomically; it is not in the bot's commit list, so it is
  published only when the owner commits it). `build_site.py` copies it to `data/pc_analysis.json`, so the online copy shows the saved
  answers read-only. A dropped connection to the AI provider is retried once (it was transient on 26.11.2026); failures are explained
  from known error classes and logged to `~/.tradingagents/logs/dashboard_runs/`.
- `POST /api/agents/run` (loopback only; phone/Tailscale visitors get 403) queues up to 10 symbols for a program; the UI asks for
  confirmation and offers runs for stocks with no conclusion or one older than the report behind the Top 10, or for all ten.
- **freqtrade** (`~/5_GitHub_programs/freqtrade` with its own `.venv`, override `FREQTRADE_DIR`; installed there on 26.11.2026 with
  `pip install -e .`) powers the Crypto → Backtest page (`web/backtest.js`), not the stock page: per coin of the crypto Top 10 it
  downloads public Binance hourly candles (`download-data`, no key) into `~/.freqtrade_dashboard/<COIN>/` and runs `backtesting`
  of `SampleStrategy` over the last 90 days (100 USDT per trade, one open trade), then saves trades, win rate, total profit % on the
  stake and deepest drawdown. Stablecoins, symbols that are not plain tickers and pairs missing on Binance are reported as not
  testable. It tests one example strategy on the past; it is not a forecast or advice.
- **Opening the apps** (`POST /api/agents/open`, loopback only): Vibe-Trading starts its own web app (`vibe-trading dev --frontend-dir
  <repo>/frontend`, backend 8899, interface `http://localhost:5899` — Vite listens on IPv6 localhost only) unless it already runs, and the
  page opens it in a tab; TradingAgents, which has only a terminal interface, opens in a Terminal window through a `.command` launcher
  and `open` (AppleScript needs an Automation permission the user has not granted), optionally for one ticker. Work done inside the apps
  comes back: TradingAgents reports are read from its reports folder as before, and finished Vibe-Trading sessions
  (`~/.vibe-trading/sessions/*/trace.jsonl`) whose first request names a ticker are imported with their last answer when newer than the
  saved one, on every load of the page (and by "Refresh from the app"); imported rows are marked "from the app".
- **One button**: the Verdict page offers "Run all programs for the Top 10": `POST /api/agents/run` with `program: "all"` runs
  TradingAgents then Vibe-Trading (the installed ones) over the Top 10, one stock at a time, saving every answer in the platform
  file; the page follows the run (every 15 s) and fills in as answers arrive. freqtrade is separate because it works on the crypto Top 10.
- Ratings and summaries are not investment advice and not forecasts. scrapling-lab (Flashscore scraping) is unrelated to stocks and
  not used here.

## Run requests from the online site

The PC programs run only on the owner's computer: they spend his AI account and time, so `POST /api/agents/run` answers 403 to
anything but loopback. Every copy still shows the same buttons: **Analyse the Top 10 with TradingAgents / Vibe-Trading** on the AI
agents page, and with both on Verdict.
- **Dashboard on the PC** (`127.0.0.1`/`localhost`): they run at once, as before.
- **Online copy or phone (Tailscale)**: the button opens a pre-filled GitHub issue labelled `pc-run`, with body lines `program: tradingagents|vibe|all`
  and `symbols: …`; the owner presses Create. No token lives in the site.
- **On the Mac**, launchd `com.dashivo.sp500.pc-requests` runs `pc_requests.sh` → `pc_requests.py` every 2 minutes and at login (log
  `~/Library/Logs/dashivo-pc-requests.log`). It takes open `pc-run` issues **opened by the repository owner** only; others are commented and
  closed, because issue templates can label outside issues, so the author is the real gate. Each request:
  - is labelled `pc-running` and runs with the dashboard's own `agents_bridge.Queue`;
  - publishes `Output/pc_analysis.json` through the GitHub contents API (one commit, the local working tree untouched; the push rebuilds the site);
  - gets each stock's rating as a comment and is closed.
- A file lock keeps runs from overlapping, and an orphaned `pc-running` issue is re-run. It works only while the Mac is on and signed in to `gh`.
  A run started from the local dashboard at the same time is not coordinated with it.
- The pages list the latest requests (waiting / running on the PC / done) from GitHub's public API (no sign-in, 60 requests per hour).

## eToro links

The eToro page uses the active filters and ranking to show official asset-page links for the current
Top 10 and points to the Analyst Forecast and Analysis sections on eToro. The dashboard intentionally
does not fetch, scrape, cache, or republish eToro forecast data: the API documentation reviewed lists
market rates, candles, history and metadata, but no analyst-forecast endpoint, and public
redistribution rights were not confirmed. No eToro API credentials belong in the public app. If
approved access and reuse rights become available, reconsider this boundary before importing data.

## Phone access

- Opt-in only (`run_dashboard_telefon.bat` / `dashboard_server.py --lan`); the normal start stays
  bound to 127.0.0.1. Phone mode binds the LAN, accepts only its own hosts (loopback + the PC's LAN
  IP), and every non-loopback visitor must enter a 6-digit PIN generated per start (session cookie,
  HttpOnly + SameSite=Strict; 5 wrong PINs lock that address for 10 minutes). The PIN and address are
  injected only into the computer's own page (Settings card with a locally generated QR code), never
  sent to the phone. LAN traffic is plain HTTP; remote use goes through a VPN such as Tailscale, never
  router port forwarding.
- Phones have no hover, so every explanation tooltip also opens on tap and closes on a tap elsewhere.
- Live prices keep a ticker's last known price when Yahoo drops it from a batch (`stale`).

## Known limits

- Translations other than Romanian were machine-authored; native proofreading is pending
  (unconfirmed quality).
- Fonts load from Google Fonts with a system fallback; the page otherwise works offline.

## Sectors (plain view)

- One question: which industries are doing well. Period 1 month / 3 months (default) / 1 year. A sector's number is the
  median price change of its companies (`history.json`, no dividends), compared with the median S&P 500
  company (the index itself is shown too). Stronger / weaker = at least 2 / 3 / 5 points from that median.
- "In short" states the impact: strongest and weakest, how many stocks of the Top list sit in weaker sectors, and a
  warning when over 40% of the list is in one sector. One ranking with bars; a row opens its companies.

## Crypto Fear & Greed Analysis

- Page `cfeargreed` (menu: Crypto → Crypto Fear & Greed Analysis), same look and rules as the S&P 500 page but for Bitcoin.
  `crypto_fear_greed.py` writes `data/crypto_fear_greed.json` (route `/api/crypto-fear-greed`, recomputed at most every 6 hours
  by the site build): the alternative.me index (daily since 2018-02-01) against Bitcoin daily closes (Bitstamp).
- Rules reused from `fear_greed.py`: value of day t known after t, entry at the next close, exit at the first close on or after
  entry + 7/30/90/180/365 days, independent trades per band, same five bands, low-sample flag under 10 trades.
- Simple view: today's mood with plain words and how long it has lasted, what followed in the past (1 month, 3 months,
  1 year) with a written impact (3-month win rate against any day, average fall on the way, small-sample warning), crypto
  against the CNN index of stocks, and a Bitcoin + index chart with hover. "Show the detailed analysis": heatmap and method.
- The history is short (about eight years): long horizons have few independent trades and are flagged.


## Overview: analyst ratings in numbers
- Card "Analyst ratings in numbers": share of Buy + Strong Buy, Hold and Underperform + Sell among all analyst ratings of the filtered stocks, a table of the five ratings (count, share, stocks where it is the biggest group) and a per-sector list with stacked bars and Buy/Hold/Sell %. Data-driven impact text under it.
- Sector mix donut is interactive: hover a slice or legend row to fade the others and show the sector share in the centre; legend shows count and percent; click filters Top by that sector.
- Default Top ranking is now Buy + Strong Buy share (stocks without Hold/Sell/Underperform first; ties by Strong Buy share, then score). Saved rankings without version 2 reset to this default; the older proximity ranking remains selectable.

## Verdict and Technical analysis (Dec 2026)
- Verdict: one card per Top stock with seven checks (technical, fundamental, fair value, analysts, Signals, TradingAgents, Vibe-Trading), a count of positive checks, the checks against it in words, an "In short" impact card and a sort (most checks positive / Top order). The analysts check is positive at 70% Buy + Strong Buy or more and negative at 40% or less.
- Research page: subsection of Overview; simple status (up to date under 30 h, update soon under 80 h, outdated) with impact, and an Update now button.
- Technical analysis: new Current price column (live price when available, otherwise report price) and the price in the detail card title.

- Overview now always covers the whole S&P 500 (503 stocks): no filter applies there; Top 5 and Upside use the Buy + Strong Buy share ranking.

- Rating terms (Strong Buy, Buy, Hold, Underperform, Sell, Strong Sell) stay in English in every language, never translated or mixed.

- Top default filters: Strong Buy + Buy >= 10, Hold = 0, Sell = 0, Underperform = 0, no distance/analyst-count limits. The "Top 5" preset is removed (Excel preset remains). Saved filters from older versions reset once (storage version 3).

- Verdict: click a check to open an explanation panel (what it measures, why this vote with the real values such as RSI/ADX/support, the rule, the impact, and a link to the full page).

## Reliable fair value (Dec 2026)
- `valuation.py` (schema 2): every method and source gets a reliability weight measured on the whole S&P 500 (typical log gap to the median of the other estimates of the same stock; weight = 1 / gap², gap floored at 0.15). The headline fair value (`median`) is the weighted median after dropping estimates more than 2.5x above or 60% below it (`dropped`); `rangeLow/rangeHigh` are the weighted quartiles; `confidence` is high (4+ estimates within 1.4x), medium (3+ within 2x) or low. The plain median is kept as `simpleMedian`.
- Fair value page: "Reliable value" column with agreement chip, left-out estimates dimmed and labelled, and a card "Which source can you trust?" with the measured gap and weight of each source.
- Verdict fair-value check stays neutral when agreement is low; the stock sheet ignores low-agreement fair values.

## Signals page (expanded)
Order: guide ("How to read this page", 4 steps + impact), KPIs (market today, buy/watch/avoid counts, highest score), market checks with the actual values, industry leaders card, score chart, stock picker, stock detail (key numbers, reasons for/against, all 27 checks by 10 families, what would change the verdict). Impact is stated on every block; all strings translated in 6 languages.

## Strategies
Only one strategy: **Top** = Strong Buy + Buy >= 10, Hold/Sell/Underperform = 0, ranked by Buy share then Strong Buy share then weighted score; 10 picks. History is rebuilt with `top10_history.py --backfill`.

## Overview first pick
The "Top pick" box shows the symbol, Buy + Strong Buy share (large), Strong Buy share, analyst count, price, upside, sector and an impact line.

## General verdict structure
The nav nests Technical, Fundamental, Fair value, Signals and TradingAgents/Vibe under General verdict (class child2). Clicking a check opens a 4-block panel: what it measures, today for this stock, scale (positive/neutral/negative with this stock highlighted), how to use it + limit + impact.

## Fair value: more sources (schema 3)
Three new peer-based methods (price/sales, price/book, free cash flow yield, from Yahoo statistics and sector medians) and the analysts mean 12-month target as a reference source: shown next to the others, never counted in the reliable value. Agreement improves (high 191 / medium 257 / low 55 stocks vs 167 / 244 / 92). No further free keyless per-share fair value source was found; Alpha Spread, Eulerpool and FMP need a paid or registered API key.

## Fair value: 10-year DCF and financial statements (schema 4)
- Yahoo refuses the company-statistics call on GitHub's servers (401 Invalid Crumb), so on the published site every calculated method had no inputs. `yahoo_statements.py` now reads the key-free financial-statements feed and fills the same field names; beta comes from the site's one year of daily closes against the S&P 500 (Blume-adjusted). Forward EPS is not in that feed, so the peer P/E method shows no data.
- New method `dcf10`: median free cash flow margin (last three financial years and last 12 months) × 12-month revenue, less stock-based pay; growth = measured revenue growth (the lower of total and per share) held between 0% and 15%, moving to 2.5% by year 10; discount rate = current 10-year Treasury yield + beta × 5%, held between 7% and 13%. Bear: half the growth, rate +1 point. Bull: 1.5 × growth (cap 20%), rate −1 point. Also shows the starting growth today's price needs. Not counted for Financials and REITs. When it has a value, the older 5-year DCF stays visible but is not counted.
- Card "What today's price expects": bear/base/bull, growth needed by the price and a plain reading for each stock shown.
- `valuation.SPECIAL` flags events after which price and published figures do not match (FLEX from 4 January 2027 until statements dated after the spin-off appear).


## Menu and overview Top 5
Side menu: pages with sub-pages have an arrow that opens/closes them (closed by default, state saved; the page you are on always opens its parents). Overview Top 5 rows carry two small position bars (52-week range, analyst target range) with an impact line.

## Overview: Upside to target
Each bar has a line with price, mean target and the gap. Research card times use a 12-hour clock with AM/PM.

Side menu SP500 pages are grouped under small headings (Market mood, Understand the market, Best stocks to buy, Explore all stocks, About this site); parents with sub-pages have a visible arrow button.

## Annual returns (`yearly`)
Source: monthly closes of the price charts (`yearly_returns.py`, written to `data/yearly_returns.json` on each refresh). Return of a year = last close of that year / last close of the previous year − 1; price return only (no dividends); current year = year-to-date; missing data shows "—" (never estimated). Page: year buttons (last 6 years), sector filter, search, KPIs, distribution histogram, best/worst 10, sortable table with all years. Every block states its impact.

## Side menu v2 (slim)
One line per page where possible, a single small heading style (Market / Best stocks / Explore / About), sub-pages indented one step without icons, section switch as one slim text row, the SP500 node reduced to a slim folding header.

### Annual returns: what moved a year
`yearly_returns.json` (schema 2) also carries `months`: the 12 monthly price returns of each stock and year (monthly close against the previous month's close; gaps stay empty). Hovering a year cell lists the 3 biggest months and each one's share of the year's move (log-return share). Clicking opens a detail card: biggest months, month-by-month bars, impact text and one news link per month (Google News restricted to that month) plus one for the whole year. Reasons are never invented: prices give the when and how much, the news links give the why.

### Annual returns: periods, history since 1990, company panel
- Years go back to 1990 (`FIRST_YEAR` in `yearly_returns.py`); year buttons show the latest six, a select lists all. The table shows the chosen year plus the five before it.
- "Annualized over" 1/3/5/7/9/10/12/15 years: (product of (1+yearly return))^(1/n) − 1 for the n years ending with the chosen year, plus the total over the period. A stock missing any year of the window shows "—" (never estimated). Histogram, KPIs and best/worst follow the period.
- Clicking a ticker/company (or a year cell) opens the company panel: business description (`data/profiles.json`, Yahoo's business summary cut at a whole sentence, built with `fundamentals.py` schema 5) plus basic financials from `fundamentals.json` (market cap, revenue, growth, margins, EPS, P/E, FCF, debt/equity, ROE, dividend yield = annual dividend / price, beta), each with a one-line meaning and an impact note.

### Range axis v2, side menu v3, calendar v2
- `rangeAxis(r)` (Top 5, Top pick, Top buy stocks, tables): one axis with the 52-week range, price and min/mean/max targets, a coloured stretch for the room between price and mean target, hover tooltips on every marker and a reading cursor (price at the pointer and its distance from today's price).
- Side menu: arrow on the left, sub-pages hang from a thin tree line with a dash before each.
- Calendar: small, tight day boxes; all percentages with one decimal.
- Annual returns: each column header says what it measures (per year average / whole period / that year only) and a "How to read it" line sits over the table.

### Sectors: periods up to 15 years
Besides 1 month / 3 months / 1 year (daily history), the chips offer 2, 3, 5, 7, 9, 10, 12 and 15 years. Long periods use the monthly returns of `yearly_returns.json`: per stock the product of the last 12·n monthly returns ending at the last month most stocks have (a stock with a missing month has no value), shown as a yearly average (annualized); the sector figure is the middle company. Only companies in today's S&P 500 are counted (survivorship), which the page states.
- Range axis: the current price is a dark pill label on its own row with a tall haloed marker, so it is the first thing the eye finds.
