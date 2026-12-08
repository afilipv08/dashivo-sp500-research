'use strict';
/* ================= Global Stocks by Market Cap: every listed company of the global ranking, with its price moves =================
   The data (global_stocks.py, once a day) is large, so it is loaded only when this page is opened and shown 100 rows at a time. */
const GLOBAL_URL = 'https://afilipv08.github.io/dashivo-sp500-research/data/global_stocks.json';
const GLOBAL_PER_PAGE = 100;
const GLOBAL_PERIODS = [['today', 'Today'], ['m1', '1M'], ['m3', '3M'], ['m6', '6M'], ['y1', '1Y'], ['ytd', 'YTD'], ['y2', '2Y'], ['y3', '3Y'], ['y4', '4Y'], ['y5', '5Y']];
const GLOBAL = { data: null, rows: [], loading: false, error: '', qn: '', qs: '', country: '', sort: { key: 'rank', dir: 1 }, page: 0, redraw: null };
const GLOBAL_LIST_SRC = 'CompaniesMarketCap.com, read once a day';
const GLOBAL_MOVE_SRC = 'Calculated by the dashboard from Yahoo Finance daily closes';
const GLOBAL_HELP = {
  rank: ['The company’s place in the world ranking by market capitalization.', null, GLOBAL_LIST_SRC],
  symbol: ['The code of the listing used for the data. A suffix after the dot names the exchange outside the US.', null, GLOBAL_LIST_SRC],
  name: ['The company’s name.', null, GLOBAL_LIST_SRC],
  country: ['The company’s country of origin, which can differ from the exchange where its shares are listed.', null, GLOBAL_LIST_SRC],
  cap: ['What all the company’s shares are worth together, in US dollars.', 'Share price × Number of shares', GLOBAL_LIST_SRC],
  price: ['The price of one share, converted to US dollars.', null, GLOBAL_LIST_SRC]
};
const GLOBAL_MOVE_HELP = {
  today: ['Price change in the last trading session of the listing.', 'Last close / Previous close − 1'],
  ytd: ['Price change since the last close of the previous year.', 'Last close / Last close of previous year − 1'],
  period: ['Price change over the period named in the column, in the listing’s own currency, without dividends. A dash means the history does not cover the period or Yahoo has no data.', 'Last close / Close at the start of the period − 1']
};
for (const [key] of GLOBAL_PERIODS) GLOBAL_HELP[key] = [...(GLOBAL_MOVE_HELP[key] || GLOBAL_MOVE_HELP.period), GLOBAL_MOVE_SRC];
const GLOBAL_COLS = [['rank', 'Rank'], ['symbol', 'Ticker'], ['name', 'Company'], ['country', 'Country'], ['cap', 'Market cap'], ['price', 'Price'], ...GLOBAL_PERIODS];

const bigUsd = v => !num(v) ? '—' : v >= 1e12 ? '$' + nf(v / 1e12) + ' T' : v >= 1e9 ? '$' + nf(v / 1e9) + ' B' : '$' + nf(v / 1e6) + ' M';
async function globalLoad() {
  if (GLOBAL.data || GLOBAL.loading) return;
  GLOBAL.loading = true; GLOBAL.error = '';
  try {
    const response = await fetch((window.dashboardStatic ? 'data/global_stocks.json' : GLOBAL_URL) + '?t=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) throw Error(String(response.status));
    const data = await response.json();
    GLOBAL.rows = data.rows.map(row => Object.fromEntries(data.columns.map((c, i) => [c, row[i]])));
    GLOBAL.data = data;
  } catch (e) { GLOBAL.error = 'Global stock data is unavailable right now.'; }
  GLOBAL.loading = false;
  if (App.route() === 'global') App.render();
}
function globalRows() {
  const qn = GLOBAL.qn.trim().toLowerCase(), qs = GLOBAL.qs.trim().toLowerCase(), { key, dir } = GLOBAL.sort;
  const rows = GLOBAL.rows.filter(r => (!qn || r.name.toLowerCase().includes(qn)) && (!qs || r.symbol.toLowerCase().startsWith(qs)) && (!GLOBAL.country || r.country === GLOBAL.country));
  return rows.sort((a, b) => {
    const x = a[key], y = b[key];
    if (x == null || y == null) return (x == null) - (y == null) || a.rank - b.rank;   // empty values always last
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * dir || a.rank - b.rank;
  });
}
function globalCsv() {
  const safe = v => { let s = String(v ?? ''); if (/^[=+@-]/.test(s) && !num(v)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const head = GLOBAL_COLS.map(([key, label]) => GLOBAL_PERIODS.some(p => p[0] === key) ? label + ' (%)' : label);
  const lines = globalRows().map(r => GLOBAL_COLS.map(([key]) => GLOBAL_PERIODS.some(p => p[0] === key) && num(r[key]) ? +(r[key] * 100).toFixed(2) : r[key]));
  const url = URL.createObjectURL(new Blob(['﻿' + [head, ...lines].map(row => row.map(safe).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  const a = h('a', { href: url, download: fileName('Global_Stocks', 'csv') }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const globalCell = (r, key) => {
  if (key === 'rank') return h('td', { class: 'notr muted' }, String(r.rank));
  if (key === 'symbol') return h('td', null, h('b', { class: 'notr' }, r.symbol));
  if (key === 'name') return h('td', { class: 'notr gs-name' }, r.name);
  if (key === 'country') return h('td', { class: 'notr' }, r.country || '—');
  if (key === 'cap') return h('td', { class: 'notr' }, h('b', null, bigUsd(r.cap)));
  if (key === 'price') return h('td', { class: 'notr' }, usd(r.price));
  return h('td', { class: 'notr gs-move ' + plClass(r[key]) }, num(r[key]) ? signedPct(r[key]) : '—');
};
Views.global = () => {
  const intro = card('Global Stocks by Market Cap', 'Listed companies from around the world, largest first. Hover a header to see what the column means and where it comes from; click it to sort.', null, null, 'c12');
  if (!GLOBAL.data) {
    if (!GLOBAL.error) globalLoad();
    return h('div', null, intro, card(null, null, h('div', { class: 'empty' }, GLOBAL.error ? h('div', null, h('p', null, tr(GLOBAL.error)), btn('Try again', 'play', () => { GLOBAL.error = ''; App.render(); }, 'sm')) : tr('Loading companies…')), null, 'c12'));
  }
  const wrap = h('div'), count = h('span', { class: 'badge', style: { '--c': 'var(--accent)' } }), pager = h('div', { class: 'row gs-pager' });
  const draw = () => {
    const rows = globalRows(), pages = Math.max(1, Math.ceil(rows.length / GLOBAL_PER_PAGE));
    GLOBAL.page = clamp(GLOBAL.page, 0, pages - 1);
    count.textContent = nf(rows.length) + ' / ' + nf(GLOBAL.rows.length) + ' ' + tr('companies');
    const head = h('tr', null, GLOBAL_COLS.map(([key, label]) => {
      const sorted = GLOBAL.sort.key === key;
      const th = h('th', { class: 'srt', 'aria-sort': sorted ? (GLOBAL.sort.dir === 1 ? 'ascending' : 'descending') : null,
        onclick: () => { GLOBAL.sort = { key, dir: sorted ? -GLOBAL.sort.dir : ['rank', 'symbol', 'name', 'country'].includes(key) ? 1 : -1 }; GLOBAL.page = 0; $('#tip').style.opacity = 0; draw(); } },
        h('span', null, tr(label), sorted ? (GLOBAL.sort.dir === 1 ? ' ↑' : ' ↓') : ''));
      return explainHeader(th, tr(label), GLOBAL_HELP[key]);
    }));
    const body = rows.slice(GLOBAL.page * GLOBAL_PER_PAGE, (GLOBAL.page + 1) * GLOBAL_PER_PAGE).map(r => h('tr', null, GLOBAL_COLS.map(([key]) => globalCell(r, key))));
    const left = $('.tbl-wrap', wrap)?.scrollLeft || 0;
    wrap.replaceChildren(rows.length ? h('div', { class: 'tbl-wrap gs-wrap' }, h('table', { class: 'sp-tbl gs-tbl' }, h('thead', null, head), h('tbody', null, body))) : h('div', { class: 'empty' }, tr('No company matches these filters.')));
    const table = wrap.firstChild; if (table) table.scrollLeft = left;
    const step = (label, to) => h('button', { type: 'button', class: 'btn sm', disabled: to < 0 || to >= pages || to === GLOBAL.page || null, onclick: () => { GLOBAL.page = to; draw(); wrap.scrollIntoView({ block: 'start' }); } }, label);
    pager.replaceChildren(step('«', 0), step('‹', GLOBAL.page - 1), h('span', { class: 'muted small notr' }, tr('Page') + ' ' + (GLOBAL.page + 1) + ' / ' + pages), step('›', GLOBAL.page + 1), step('»', pages - 1));
  };
  const searchBox = (key, label, id) => {
    const i = h('input', { class: 'in csearch', id, type: 'search', placeholder: tr(label), 'aria-label': tr(label), value: GLOBAL[key] });
    i.addEventListener('input', () => { GLOBAL[key] = i.value; GLOBAL.page = 0; draw(); });
    return i;
  };
  const countries = [...new Set(GLOBAL.rows.map(r => r.country).filter(Boolean))].sort();
  const country = selectEl(countries, GLOBAL.country, v => { GLOBAL.country = v; GLOBAL.page = 0; draw(); }, 'sel csel', tr('All countries'));
  country.id = 'gsCountry';
  draw();
  const when = new Date(GLOBAL.data.at);
  return h('div', null, intro,
    h('section', { class: 'card sc-bar' }, h('div', { class: 'row' }, searchBox('qn', 'Search by company name', 'gsName'), searchBox('qs', 'Search by ticker', 'gsTicker'), country, h('span', { class: 'sp' }), count,
      btn('CSV', 'dl', globalCsv, 'sm')),
      h('p', { class: 'muted small' }, tr('Updated') + ' ', h('span', { class: 'notr' }, when.toLocaleString(I18N.locale)), ' · ', tr('Price moves available for') + ' ', h('span', { class: 'notr' }, nf(GLOBAL.data.withMoves)), ' ' + tr('companies') + ' · ' + tr('Sources:') + ' ',
        h('a', { href: GLOBAL.data.listUrl, target: '_blank', rel: 'noopener', class: 'notr' }, 'CompaniesMarketCap.com'), ' · ', h('a', { href: 'https://finance.yahoo.com/', target: '_blank', rel: 'noopener', class: 'notr' }, 'Yahoo Finance'))),
    card(null, null, h('div', null, wrap, pager), null, 'c12'));
};
