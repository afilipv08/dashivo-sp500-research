'use strict';
/* ================= Annual returns: the price return of every S&P 500 stock, calendar year by calendar year (yearly_returns.py → data/yearly_returns.json) ================= */
const YR = { company: null, prof: null, span: 1, pick: null, data: null, loading: false, error: '', year: null, sector: '', q: '', sort: { key: 'ret', dir: -1 } };
async function yrLoad() {
  if (YR.loading || YR.data) return;
  YR.loading = true;
  runRequest('/api/profiles').then(d => { YR.prof = d; if (App.route() === 'yearly') App.render(); }).catch(() => { YR.prof = { stocks: {} }; });
  if (!FUND.data) runRequest('/api/fundamentals').then(d => { FUND.data = d; if (App.route() === 'yearly') App.render(); }).catch(() => { });
  try { const d = await runRequest('/api/yearly-returns'); d.years = (d.years || []).filter(y => Object.values(d.stocks || {}).some(v => num(v[String(y)]))); YR.data = d; YR.error = ''; } catch (e) { YR.error = e.message || 'Annual returns are unavailable.'; }
  YR.loading = false;
  if (App.route() === 'yearly') App.render();
}
const yrPct = (v, d = 1) => num(v) ? (v >= 0 ? '+' : '−') + nf(Math.abs(v) * 100, d) + '%' : '—';
/* a colour that grows with the size of the gain (green) or loss (red); the cell text stays readable */
const yrTint = v => !num(v) ? '' : 'background:color-mix(in srgb,' + (v >= 0 ? 'var(--good)' : 'var(--bad)') + ' ' + Math.round(Math.min(1, Math.abs(v) / 0.6) * 38) + '%,transparent)';
const yrMedian = a => { const s = a.filter(num).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };

/* annualized return over the n years that end with the chosen year: (product of (1+r))^(1/n) − 1; a missing year means no value, never an estimate */
const YR_SPANS = [1, 3, 5, 7, 9, 10, 12, 15];
function yrPeriod(ymap, year, n) {
  if (n <= 1) { const v = ymap[String(year)]; return num(v) ? { ann: v, total: v } : { ann: null, total: null }; }
  let prod = 1;
  for (let i = 0; i < n; i++) { const v = ymap[String(year - i)]; if (!num(v) || v <= -1) return { ann: null, total: null }; prod *= 1 + v; }
  return { ann: Math.pow(prod, 1 / n) - 1, total: prod - 1 };
}
const yrLabel = () => YR.span > 1 ? tr('Annualized {n} years to {y}').replace('{n}', YR.span).replace('{y}', YR.year) : tr('Return in {y}').replace('{y}', YR.year);
function yrRows() {
  const d = YR.data, q = YR.q.trim().toLowerCase();
  return universe().filter(r => d.stocks[r.symbol] && (!YR.sector || (r.sector || 'N/A') === YR.sector) && (!q || r.symbol.toLowerCase().includes(q) || (r.company || '').toLowerCase().includes(q)))
    .map(r => { const p = yrPeriod(d.stocks[r.symbol], YR.year, YR.span); return { r, symbol: r.symbol, company: r.company, sector: r.sector || 'N/A', y: d.stocks[r.symbol], ret: p.ann, total: p.total }; });
}
const yrSortVal = (x, key) => key === 'total' ? x.total : key === 'symbol' ? x.symbol : key === 'company' ? x.company : key === 'sector' ? x.sector : /^\d{4}$/.test(key) ? x.y[key] : x.ret;

/* what moved a year: the monthly path is real price data; the reasons themselves live in the news, so each month links to the news of that month */
const yrMonthName = m => new Date(2000, m, 1).toLocaleString(I18N.locale, { month: 'short' });
const yrMonths = (sym, y) => YR.data?.months?.[sym]?.[String(y)] || null;
function yrDrivers(months, yearRet) {
  if (!months || !num(yearRet) || yearRet <= -1) return [];
  const total = Math.log(1 + yearRet);
  return months.map((r, m) => ({ m, r })).filter(x => num(x.r) && x.r > -1)
    .map(x => ({ ...x, share: total ? Math.log(1 + x.r) / total : null }))
    .sort((a, b) => Math.abs(Math.log(1 + b.r)) - Math.abs(Math.log(1 + a.r))).slice(0, 3)
    .filter(x => Math.abs(x.r) >= 0.03);
}
const yrShare = v => num(v) ? nf(Math.max(-999, Math.min(999, v * 100)), 0) + '%' : '—';
const yrNewsUrl = (company, y, m) => {
  const q = encodeURIComponent((company || '') + ' stock'), f = m == null ? { a: '1/1/' + y, b: '12/31/' + y } : { a: (m + 1) + '/1/' + y, b: (m + 1) + '/' + new Date(y, m + 1, 0).getDate() + '/' + y };
  return 'https://www.google.com/search?q=' + q + '&tbm=nws&tbs=cdr:1,cd_min:' + f.a + ',cd_max:' + f.b;
};
function yrCellTip(x, y) {
  const v = x.y[String(y)], dr = yrDrivers(yrMonths(x.symbol, y), v);
  return tipHtml(x.symbol + ' · ' + y, [tipRow('Return in {y}'.replace('{y}', y), yrPct(v, 0)),
    ...dr.map(k => tipRow(yrMonthName(k.m), yrPct(k.r, 0) + ' · ' + tr('{p} of the year’s move').replace('{p}', yrShare(k.share))))],
  dr.length ? 'Biggest months of the year. Click the cell for the month-by-month view and news links.' : 'Click the cell for the month-by-month view and news links.');
}

/* the company panel: what the business does and its basic financials (Yahoo Finance via fundamentals.json / profiles.json) */
const yrMoney = v => num(v) ? (v < 0 ? '−' : '') + '$' + new Intl.NumberFormat(I18N.locale, { notation: 'compact', maximumFractionDigits: 1 }).format(Math.abs(v)) : '—';
const yrX = (v, d = 1) => num(v) ? nf(v, d) : '—';
const yrPc = v => num(v) ? nf(v * 100, 1) + '%' : '—';
function yrCompany() {
  const sym = YR.company; if (!sym) return null;
  const u = universe().find(r => r.symbol === sym), f = FUND.data?.stocks?.[sym], m = f?.metrics || {}, raw = f?.raw || {}, pr = YR.prof?.stocks?.[sym];
  if (!u) return null;
  const tiles = [
    ['Market cap', yrMoney(f?.marketCap), 'What the whole company is worth on the stock market'],
    ['Revenue', yrMoney(raw.revenue ?? raw.totalRevenue), 'What the company sells in a year (last 12 months)'],
    ['Revenue growth', yrPc(m.revenueGrowth ?? raw.revenueGrowth), 'How fast sales grow compared with a year ago'],
    ['Gross margin', yrPc(m.grossMargin), 'Share of sales left after the direct cost of the product'],
    ['Operating margin', yrPc(m.operatingMargin), 'Share of sales left after running the business'],
    ['Net margin', yrPc(m.netMargin), 'Share of sales that ends up as profit'],
    ['Earnings per share', num(raw.trailingEps) ? '$' + nf(raw.trailingEps, 1) : '—', 'Profit for each share (last 12 months)'],
    ['P/E', yrX(f?.trailingPE), 'Years of current profit you pay for: lower is cheaper'],
    ['Free cash flow', yrMoney(raw.freeCashflow), 'Cash left after investments: it can pay dividends or debt'],
    ['Debt to equity', yrX(m.debtToEquity, 2), 'Debt compared with the owners’ money: higher is riskier'],
    ['Return on equity', yrPc(m.roe ?? raw.returnOnEquity), 'Profit made on the owners’ money'],
    ['Dividend yield', yrPc(num(raw.dividendRate) && num(raw.currentPrice) && raw.currentPrice > 0 ? raw.dividendRate / raw.currentPrice : null), 'Yearly dividend as a share of the price'],
    ['Beta', yrX(f?.beta ?? raw.beta, 2), 'How much the stock swings compared with the market (1 = same)']];
  const facts = [pr?.employees ? nf(pr.employees, 0) + ' ' + tr('employees') : null, [pr?.city, pr?.country].filter(Boolean).join(', ') || null, f?.industry || null].filter(Boolean);
  const about = pr?.summary ? h('p', { class: 'yr-about notr' }, pr.summary) : h('p', { class: 'muted small' }, YR.prof ? tr('The business description is not available for this company yet.') : tr('Loading…'));
  return card(u.symbol + ' · ' + u.company, (u.sector || '') + (f?.industry ? ' · ' + f.industry : ''),
    h('div', null,
      h('h4', { class: 'yr-h' }, tr('What the company does')), about,
      facts.length || pr?.website ? h('div', { class: 'yr-facts' }, facts.map(t => h('span', { class: 'yr-chip notr' }, t)), pr?.website ? h('a', { class: 'yr-chip', href: pr.website, target: '_blank', rel: 'noopener' }, tr('Website')) : null) : null,
      h('h4', { class: 'yr-h' }, tr('Basic financials')),
      f ? h('div', { class: 'yr-fin' }, tiles.map(([l, v, w]) => h('div', { class: 'yr-fin-i' }, h('small', { class: 'muted' }, tr(l)), h('b', { class: 'notr' }, v), h('span', { class: 'muted small' }, tr(w))))) : h('p', { class: 'muted small' }, FUND.data ? tr('No financial data for this company.') : tr('Loading…')),
      h('div', { class: 'fg-impact mt' }, h('p', null, tr('Impact: what a company sells decides what moves its results. The figures show whether it is big, profitable, growing and safe; read them together with the return to judge whether a price move was earned by the business.')),
        h('p', { class: 'muted small' }, tr('Source: Yahoo Finance, as last collected. The description is in English, as published.'))),
      h('div', { class: 'row', style: { marginTop: '10px' } }, btn(tr('Close'), () => { YR.company = null; YR.pick = null; App.render(); }))), null, 'c12 yr-company');
}
function yrDetail(rows) {
  const pk = YR.pick; if (!pk) return null;
  const x = rows.find(r => r.symbol === pk.symbol) || (() => { const r = universe().find(u => u.symbol === pk.symbol); return r && YR.data.stocks[pk.symbol] ? { symbol: r.symbol, company: r.company, y: YR.data.stocks[r.symbol] } : null; })();
  if (!x) return null;
  const v = x.y[String(pk.year)], months = yrMonths(x.symbol, pk.year), dr = yrDrivers(months, v);
  const bars = months ? barList(months.map((r, m) => ({ label: yrMonthName(m), value: num(r) ? r * 100 : 0, color: num(r) && r < 0 ? 'var(--bad)' : 'var(--good)',
    tip: tipHtml(x.symbol + ' · ' + yrMonthName(m) + ' ' + pk.year, [tipRow('Return for the month', yrPct(r, 1))]) })), { fmt: val => (val >= 0 ? '+' : '−') + nf(Math.abs(val), 0) + '%' }) : h('div', { class: 'empty' }, '—');
  const link = (href, label) => h('a', { class: 'btn', href, target: '_blank', rel: 'noopener' }, label);
  const list = dr.length ? h('div', { class: 'yr-dr' }, dr.map(k => h('div', { class: 'yr-dr-i' },
    h('div', null, h('b', { class: 'notr' }, yrMonthName(k.m) + ' ' + pk.year), h('span', { class: 'notr ' + plClass(k.r) }, ' ' + yrPct(k.r, 0))),
    h('small', { class: 'muted' }, tr('{p} of the year’s move').replace('{p}', yrShare(k.share))),
    link(yrNewsUrl(x.company, pk.year, k.m), tr('News from {m}').replace('{m}', yrMonthName(k.m)))))) : h('p', { class: 'muted small' }, tr('No single month stands out: the move was spread over the year.'));
  return card('{s} in {y}: what moved the price'.replace('{s}', x.symbol).replace('{y}', pk.year), x.company + ' · ' + tr('Return in {y}').replace('{y}', pk.year) + ' ' + yrPct(v, 0),
    h('div', null,
      h('h4', { class: 'yr-h' }, tr('The months that did most of the move')), list,
      h('h4', { class: 'yr-h' }, tr('Month by month')), bars,
      h('div', { class: 'fg-impact mt' },
        h('p', null, tr('Impact: the months show when the price really moved, so you can tell a slow climb from one jump. A single month that holds most of the move usually means one event; read its news before treating the gain as repeatable.')),
        h('p', { class: 'muted small' }, tr('The prices show when and how much. They cannot show why: this page does not guess causes. Each link opens the news of that month so you can read the reason yourself.'))),
      h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap', marginTop: '10px' } }, link(yrNewsUrl(x.company, pk.year, null), tr('News for the whole year')), btn(tr('Close'), () => { YR.pick = null; App.render(); }))), null, 'c12 yr-detail');
}
function yrSorted(rows) {
  const { key, dir } = YR.sort, text = ['symbol', 'company', 'sector'].includes(key);
  return rows.slice().sort((a, b) => { const x = yrSortVal(a, key), y = yrSortVal(b, key);
    if (!text) { if (!num(x) && !num(y)) return 0; if (!num(x)) return 1; if (!num(y)) return -1; return (x - y) * dir; }
    return String(x).localeCompare(String(y)) * dir; });
}
function yrYearButtons(d) {
  const pick = y => { YR.year = y; YR.sort = { key: 'ret', dir: -1 }; App.render(); };
  return h('div', { class: 'yr-yearbar' },
    h('div', { class: 'seg yr-years' }, d.years.slice(0, 6).map(y => h('button', { class: YR.year === y ? 'on' : '', onclick: () => pick(y) }, String(y) + (y === d.year ? ' · ' + tr('so far') : '')))),
    d.years.length > 6 ? selectEl(d.years.map(String), String(YR.year), v => pick(+v), 'sel yr-all') : null);
}
/* the table shows the chosen year and the five years before it, so a stock can be read against its own past */
const yrWindow = d => d.years.filter(y => y < YR.year).slice(0, 5);
function yrSummary(rows) {
  const vals = rows.map(x => x.ret).filter(num), up = vals.filter(v => v > 0).length, best = rows.filter(x => num(x.ret)).sort((a, b) => b.ret - a.ret), n = vals.length;
  const box = (l, v, s, cls) => kpi(l, v, s, cls);
  return h('div', { class: 'kpis' },
    box('Stocks with a return', nf(n), tr('of {n} in the selection').replace('{n}', nf(rows.length))),
    box(YR.span > 1 ? 'Rose in the period' : 'Rose in the year', n ? nf(up / n * 100, 0) + '%' : '—', nf(up) + ' ' + tr('stocks up') + ' · ' + nf(n - up) + ' ' + tr('down')),
    box('Median stock', yrPct(yrMedian(vals)), 'Half of the stocks did better, half worse', plClass(yrMedian(vals))),
    box('Average stock', yrPct(n ? vals.reduce((s, v) => s + v, 0) / n : null), 'Every stock counts the same (equal weight)', plClass(n ? vals.reduce((s, v) => s + v, 0) : null)),
    box('Best', best[0] ? best[0].symbol + ' ' + yrPct(best[0].ret, 0) : '—', best[0]?.company || '', 'positive'),
    box('Worst', best.length ? best[best.length - 1].symbol + ' ' + yrPct(best[best.length - 1].ret, 0) : '—', best.length ? best[best.length - 1].company : '', 'negative'));
}
function yrOpenCompany(sym) { YR.company = sym; App.render(); setTimeout(() => $('.yr-company')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }
const yrA = () => YR.year - YR.span + 1;
function yrTable(rows) {
  const d = YR.data, sorted = yrSorted(rows), head = (key, label, cls, sub) => h('th', { class: 'srt ' + (cls || ''), 'aria-sort': YR.sort.key === key ? (YR.sort.dir === 1 ? 'ascending' : 'descending') : null,
    onclick: () => { YR.sort = { key, dir: YR.sort.key === key ? -YR.sort.dir : (['symbol', 'company', 'sector'].includes(key) ? 1 : -1) }; App.render(); } }, tr(label), YR.sort.key === key ? (YR.sort.dir === 1 ? ' ↑' : ' ↓') : '', sub ? h('small', { class: 'yr-sub' }, sub) : null);
  if (!sorted.length) return h('div', { class: 'empty' }, tr('No stocks in the selection.'));
  const cell = (v, x, y) => { const td = h('td', { class: 'yr-c notr clk ' + plClass(v) + (YR.pick && YR.pick.symbol === x.symbol && YR.pick.year === y ? ' yr-on' : ''), style: yrTint(v), onclick: () => { if (!num(v) || y == null) return; YR.pick = { symbol: x.symbol, year: y }; YR.company = x.symbol; App.render(); setTimeout(() => $('.yr-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); } }, yrPct(v)); return num(v) && y != null ? hoverTip(td, () => yrCellTip(x, y)) : td; };
  return h('div', { class: 'tbl-wrap', 'data-keep': 'tbl' }, h('table', { class: 'sp-tbl yr-tbl' },
    h('thead', null, h('tr', null, head('symbol', 'Ticker'), head('company', 'Company'), head('sector', 'Sector'), head('ret', yrLabel(), 'yr-sel', YR.span > 1 ? tr('per year (average), {a}–{b}').replace('{a}', yrA()).replace('{b}', YR.year) : tr('that year only')), YR.span > 1 ? head('total', tr('Total over {n} years').replace('{n}', YR.span), '', tr('whole period, {a}–{b}').replace('{a}', yrA()).replace('{b}', YR.year)) : null, yrWindow(d).map(y => head(String(y), String(y), '', tr('that year only'))))),
    h('tbody', null, sorted.map(x => h('tr', null,
      h('td', { class: 'clk-co', onclick: () => yrOpenCompany(x.symbol) }, h('div', { class: 'sym-cell' }, logoEl(x.symbol, 24), h('b', { class: 'notr' }, x.symbol))), h('td', { class: 'notr clk-co', onclick: () => yrOpenCompany(x.symbol) }, x.company), h('td', null, sectorChip(x.sector)),
      cell(x.ret, x, YR.year), YR.span > 1 ? cell(x.total, x, null) : null, yrWindow(d).map(y => cell(x.y[String(y)], x, y)))))));
}
function yrBars(rows) {
  const set = rows.filter(x => num(x.ret)).sort((a, b) => b.ret - a.ret), best = set.slice(0, 10), worst = set.slice(-10).reverse();
  const list = arr => barList(arr.map(x => ({ label: x.symbol, logo: true, value: x.ret * 100, color: x.ret < 0 ? 'var(--bad)' : 'var(--good)',
    tip: tipHtml(x.symbol + ' · ' + x.company, [tipRow(yrLabel(), yrPct(x.ret)), tipRow('Sector', esc(x.sector))]) })), { fmt: v => (v >= 0 ? '+' : '−') + nf(Math.abs(v), 0) + '%' });
  return [card(YR.span > 1 ? 'Best 10 of the period' : 'Best 10 of the year', YR.span > 1 ? 'The stocks with the highest yearly rate over the selected period' : 'The stocks that rose the most in the selected year', list(best), null, 'c6'), card(YR.span > 1 ? 'Worst 10 of the period' : 'Worst 10 of the year', YR.span > 1 ? 'The stocks with the lowest yearly rate over the selected period' : 'The stocks that fell the most in the selected year', list(worst), null, 'c6')];
}
Views.yearly = () => {
  yrLoad();
  if (YR.error) return card('Annual returns', null, h('div', { class: 'empty' }, YR.error));
  if (!YR.data) return card('Annual returns', null, h('div', { class: 'empty' }, 'Loading the annual returns…'));
  const d = YR.data;
  if (!YR.year || !d.years.includes(YR.year)) YR.year = d.years.find(y => y < d.year) ?? d.years[0];   // the last complete year
  const rows = yrRows(), sectors = [...new Set(universe().map(r => r.sector || 'N/A'))].sort();
  const bins = [-100, -50, -30, -20, -10, 0, 10, 20, 30, 50, 100, 10000];
  const spanBar = h('div', { class: 'yr-span' }, h('small', { class: 'muted' }, tr('Annualized over')), h('div', { class: 'seg' }, YR_SPANS.map(n => h('button', { class: YR.span === n ? 'on' : '', onclick: () => { YR.span = n; YR.sort = { key: 'ret', dir: -1 }; App.render(); } }, n === 1 ? tr('1 year') : tr('{n} years').replace('{n}', n)))));
  const controls = h('div', { class: 'yr-controls' }, yrYearButtons(d),
    h('div', { class: 'row' }, selectEl(sectors, YR.sector, v => { YR.sector = v; App.render(); }, 'sel', tr('All sectors')),
      (() => { const i = inputEl('search', YR.q, v => { YR.q = v; App.render(); }, 'in', 'change'); i.placeholder = tr('Search ticker or company'); return i; })()));
  const impact = h('div', { class: 'fg-impact mt' }, h('p', null, tr('Impact: a year shows what already happened, not what will happen. Use it to see which stocks led or lagged, how wide the gap between winners and losers was, and whether a recent winner is being held up by a single year.')),
    YR.span > 1 ? h('p', null, tr('Annualized means the steady yearly rate that would give the same total. It smooths out single great or terrible years, so it is the fairer way to compare long periods. A stock needs a price for every year of the period; the others show —.')) : null,
    h('p', { class: 'muted small' }, tr('Price return only: dividends are not included. A stock that was listed during a year has no return for that year. The current year runs from its first trading day to the latest price.')));
  return h('div', { class: 'grid' },
    card('Annual returns', 'Pick a year to see how every S&P 500 stock did between its first and last trading day of that year. The table also shows the five years before it, so you can compare a stock with its own past. Data goes back to 1990.', h('div', null, controls, spanBar, impact), null, 'c12'),
    h('div', { class: 'c12' }, yrSummary(rows)),
    card(YR.span > 1 ? yrLabel() : 'How the stocks were spread in {y}'.replace('{y}', YR.year), 'Hover a column for the symbols. Most years the big group sits between −10% and +30%.', histogram(rows.filter(x => num(x.ret)).map(x => ({ v: x.ret * 100, s: x.symbol })),
      { bins, label: (lo, hi) => lo <= -100 ? '<' + hi + '%' : hi >= 10000 ? '>' + lo + '%' : lo + '…' + hi + '%' }), null, 'c12'),
    ...yrBars(rows),
    yrCompany(),
    yrDetail(rows),
    card('Every stock, year by year', YR.span > 1 ? tr('How to read it: the highlighted column is the annualized return, the steady yearly rate from {a} to {b} ({n} years). “Total” is the whole gain over those years. The other columns are single years, each on its own. Click a column to sort. Green = rose, red = fell. — = no price at the start of the period.').replace('{a}', yrA()).replace('{b}', YR.year).replace('{n}', YR.span) : tr('How to read it: the highlighted column is the return of the whole year {y}. The other columns are single years, each on its own. Click a column to sort. Green = rose, red = fell. — = no price at the start of that year.').replace('{y}', YR.year), yrTable(rows), null, 'c12'));
};
