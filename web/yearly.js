'use strict';
/* ================= Annual returns: the price return of every S&P 500 stock, calendar year by calendar year (yearly_returns.py → data/yearly_returns.json) ================= */
const YR = { pick: null, data: null, loading: false, error: '', year: null, sector: '', q: '', sort: { key: 'ret', dir: -1 } };
async function yrLoad() {
  if (YR.loading || YR.data) return;
  YR.loading = true;
  try { const d = await runRequest('/api/yearly-returns'); d.years = (d.years || []).filter(y => Object.values(d.stocks || {}).some(v => num(v[String(y)]))); YR.data = d; YR.error = ''; } catch (e) { YR.error = e.message || 'Annual returns are unavailable.'; }
  YR.loading = false;
  if (App.route() === 'yearly') App.render();
}
const yrPct = (v, d = 1) => num(v) ? (v >= 0 ? '+' : '−') + nf(Math.abs(v) * 100, d) + '%' : '—';
/* a colour that grows with the size of the gain (green) or loss (red); the cell text stays readable */
const yrTint = v => !num(v) ? '' : 'background:color-mix(in srgb,' + (v >= 0 ? 'var(--good)' : 'var(--bad)') + ' ' + Math.round(Math.min(1, Math.abs(v) / 0.6) * 38) + '%,transparent)';
const yrMedian = a => { const s = a.filter(num).sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) >> 1] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
function yrRows() {
  const d = YR.data, q = YR.q.trim().toLowerCase();
  return universe().filter(r => d.stocks[r.symbol] && (!YR.sector || (r.sector || 'N/A') === YR.sector) && (!q || r.symbol.toLowerCase().includes(q) || (r.company || '').toLowerCase().includes(q)))
    .map(r => ({ r, symbol: r.symbol, company: r.company, sector: r.sector || 'N/A', y: d.stocks[r.symbol], ret: d.stocks[r.symbol][String(YR.year)] ?? null }));
}
const yrSortVal = (x, key) => key === 'symbol' ? x.symbol : key === 'company' ? x.company : key === 'sector' ? x.sector : /^\d{4}$/.test(key) ? x.y[key] : x.ret;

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
  return h('div', { class: 'seg yr-years' }, d.years.map(y => h('button', { class: YR.year === y ? 'on' : '', onclick: () => { YR.year = y; YR.sort = { key: 'ret', dir: -1 }; App.render(); } },
    String(y) + (y === d.year ? ' · ' + tr('so far') : ''))));
}
function yrSummary(rows) {
  const vals = rows.map(x => x.ret).filter(num), up = vals.filter(v => v > 0).length, best = rows.filter(x => num(x.ret)).sort((a, b) => b.ret - a.ret), n = vals.length;
  const box = (l, v, s, cls) => kpi(l, v, s, cls);
  return h('div', { class: 'kpis' },
    box('Stocks with a return', nf(n), tr('of {n} in the selection').replace('{n}', nf(rows.length))),
    box('Rose in the year', n ? nf(up / n * 100, 0) + '%' : '—', nf(up) + ' ' + tr('stocks up') + ' · ' + nf(n - up) + ' ' + tr('down')),
    box('Median stock', yrPct(yrMedian(vals)), 'Half of the stocks did better, half worse', plClass(yrMedian(vals))),
    box('Average stock', yrPct(n ? vals.reduce((s, v) => s + v, 0) / n : null), 'Every stock counts the same (equal weight)', plClass(n ? vals.reduce((s, v) => s + v, 0) : null)),
    box('Best', best[0] ? best[0].symbol + ' ' + yrPct(best[0].ret, 0) : '—', best[0]?.company || '', 'positive'),
    box('Worst', best.length ? best[best.length - 1].symbol + ' ' + yrPct(best[best.length - 1].ret, 0) : '—', best.length ? best[best.length - 1].company : '', 'negative'));
}
function yrTable(rows) {
  const d = YR.data, sorted = yrSorted(rows), head = (key, label, cls) => h('th', { class: 'srt ' + (cls || ''), 'aria-sort': YR.sort.key === key ? (YR.sort.dir === 1 ? 'ascending' : 'descending') : null,
    onclick: () => { YR.sort = { key, dir: YR.sort.key === key ? -YR.sort.dir : (['symbol', 'company', 'sector'].includes(key) ? 1 : -1) }; App.render(); } }, tr(label), YR.sort.key === key ? (YR.sort.dir === 1 ? ' ↑' : ' ↓') : '');
  if (!sorted.length) return h('div', { class: 'empty' }, tr('No stocks in the selection.'));
  const cell = (v, x, y) => { const td = h('td', { class: 'yr-c notr clk ' + plClass(v) + (YR.pick && YR.pick.symbol === x.symbol && YR.pick.year === y ? ' yr-on' : ''), style: yrTint(v), onclick: () => { if (!num(v)) return; YR.pick = { symbol: x.symbol, year: y }; App.render(); setTimeout(() => $('.yr-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); } }, yrPct(v)); return num(v) ? hoverTip(td, () => yrCellTip(x, y)) : td; };
  return h('div', { class: 'tbl-wrap', 'data-keep': 'tbl' }, h('table', { class: 'sp-tbl yr-tbl' },
    h('thead', null, h('tr', null, head('symbol', 'Ticker'), head('company', 'Company'), head('sector', 'Sector'), head('ret', 'Return in {y}'.replace('{y}', YR.year), 'yr-sel'), d.years.map(y => head(String(y), String(y) + (y === d.year ? ' ' + tr('so far') : ''))))),
    h('tbody', null, sorted.map(x => h('tr', null,
      h('td', null, h('div', { class: 'sym-cell' }, logoEl(x.symbol, 24), h('b', { class: 'notr' }, x.symbol))), h('td', { class: 'notr' }, x.company), h('td', null, sectorChip(x.sector)),
      cell(x.ret, x, YR.year), d.years.map(y => cell(x.y[String(y)], x, y)))))));
}
function yrBars(rows) {
  const set = rows.filter(x => num(x.ret)).sort((a, b) => b.ret - a.ret), best = set.slice(0, 10), worst = set.slice(-10).reverse();
  const list = arr => barList(arr.map(x => ({ label: x.symbol, logo: true, value: x.ret * 100, color: x.ret < 0 ? 'var(--bad)' : 'var(--good)',
    tip: tipHtml(x.symbol + ' · ' + x.company, [tipRow('Return in {y}'.replace('{y}', YR.year), yrPct(x.ret)), tipRow('Sector', esc(x.sector))]) })), { fmt: v => (v >= 0 ? '+' : '−') + nf(Math.abs(v), 0) + '%' });
  return [card('Best 10 of the year', 'The stocks that rose the most in the selected year', list(best), null, 'c6'), card('Worst 10 of the year', 'The stocks that fell the most in the selected year', list(worst), null, 'c6')];
}
Views.yearly = () => {
  yrLoad();
  if (YR.error) return card('Annual returns', null, h('div', { class: 'empty' }, YR.error));
  if (!YR.data) return card('Annual returns', null, h('div', { class: 'empty' }, 'Loading the annual returns…'));
  const d = YR.data;
  if (!YR.year || !d.years.includes(YR.year)) YR.year = d.years.find(y => y < d.year) ?? d.years[0];   // the last complete year
  const rows = yrRows(), sectors = [...new Set(universe().map(r => r.sector || 'N/A'))].sort();
  const bins = [-100, -50, -30, -20, -10, 0, 10, 20, 30, 50, 100, 10000];
  const controls = h('div', { class: 'yr-controls' }, yrYearButtons(d),
    h('div', { class: 'row' }, selectEl(sectors, YR.sector, v => { YR.sector = v; App.render(); }, 'sel', tr('All sectors')),
      (() => { const i = inputEl('search', YR.q, v => { YR.q = v; App.render(); }, 'in', 'change'); i.placeholder = tr('Search ticker or company'); return i; })()));
  const impact = h('div', { class: 'fg-impact mt' }, h('p', null, tr('Impact: a year shows what already happened, not what will happen. Use it to see which stocks led or lagged, how wide the gap between winners and losers was, and whether a recent winner is being held up by a single year.')),
    h('p', { class: 'muted small' }, tr('Price return only: dividends are not included. A stock that was listed during a year has no return for that year. The current year runs from its first trading day to the latest price.')));
  return h('div', { class: 'grid' },
    card('Annual returns', 'Pick a year to see how every S&P 500 stock did between its first and last trading day of that year. The table also shows the other years side by side, so you can compare a stock with its own past.', h('div', null, controls, impact), null, 'c12'),
    h('div', { class: 'c12' }, yrSummary(rows)),
    card('How the stocks were spread in {y}'.replace('{y}', YR.year), 'Hover a column for the symbols. Most years the big group sits between −10% and +30%.', histogram(rows.filter(x => num(x.ret)).map(x => ({ v: x.ret * 100, s: x.symbol })),
      { bins, label: (lo, hi) => lo <= -100 ? '<' + hi + '%' : hi >= 10000 ? '>' + lo + '%' : lo + '…' + hi + '%' }), null, 'c12'),
    ...yrBars(rows),
    yrDetail(rows),
    card('Every stock, year by year', 'Click a column to sort. Green = the stock rose, red = it fell; a stronger colour means a bigger move. — means there was no price at the start of that year.', yrTable(rows), null, 'c12'));
};
