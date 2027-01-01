'use strict';
/* ================= SP500 pages ================= */
Object.assign(ICONS, {
  play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5l5.5 3.5-5.5 3.5z"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9.5h18M3 15h18M9 4v16"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  alert: '<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4.5M12 17.6v.4"/>',
  file: '<path d="M14 3H6.5A2.5 2.5 0 004 5.5v13A2.5 2.5 0 006.5 21h11a2.5 2.5 0 002.5-2.5V9z"/><path d="M14 3v6h6"/>'
});
const kpi = (label, value, sub, cls = '') => h('div', { class: 'card kpi ' + cls }, h('div', { class: 'l' }, label), h('div', { class: 'v notr' }, value), h('div', { class: 's' }, sub));
const dataText = v => h('span', { class: 'notr' }, v);

/* ---------- reusable: one table cell (Excel value, live price, Invest button on the symbol) ---------- */
function dataCell(r, c, first) {
  const v = r[c];
  if (c === LIVE_PCT_COL) return h('td', { class: 'num ' + (num(v) && v !== 0 ? (v > 0 ? 'positive' : 'negative') : '') }, num(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v) * 100) + '%' : '—');
  if (c === LIVE_COL) return h('td', { class: 'num live' }, num(v) ? nf(v) : '—');
  if (c === first) return h('td', { class: 'sym-cell' }, logoEl(r.symbol, 22), h('span', null, v ?? '—'), investButton(r));
  if (c === 'Sector') return h('td', null, sectorIcon(v, 14), ' ', v ?? '—');
  return h('td', { class: num(v) ? 'num' : '' }, c.includes('%') ? pctf(v) : num(v) ? nf(v) : (v ?? '—'));
}
const liveStatus = () => window.dashboardRunToken ? h('span', { class: 'muted small live-status notr' },
  LIVE.loading ? tr('Loading live prices…') : LIVE.at ? tr('Live prices') + ': ' + new Date(LIVE.at).toLocaleString(I18N.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '', LIVE.error ? ' · ' + tr(LIVE.error) : '') : null;

/* ---------- reusable: sortable table of Excel columns ---------- */
function dataTable(rows, sort, onSort) {
  if (!rows.length) return h('div', { class: 'empty' }, 'No stocks in the selection.');
  const cols = tableHeaders();
  const head = h('tr', null, cols.map(c => helpHeader(h('th', { class: 'srt', 'aria-sort': sort.key === c ? (sort.dir === 1 ? 'ascending' : 'descending') : null, onclick: () => onSort(c) },
    headerLabel(c), sort.key === c ? (sort.dir === 1 ? ' ↑' : ' ↓') : ''), c)));
  return h('div', { class: 'tbl-wrap', 'data-keep': 'tbl' }, h('table', { class: 'sp-tbl' }, h('thead', null, head), h('tbody', { class: 'notr' }, sortRows(rows, sort).map(r => h('tr', null, cols.map(c => dataCell(r, c, cols[0])))))));
}
const toggleSort = (sort, key) => { sort.dir = sort.key === key ? -sort.dir : 1; sort.key = key; };

/* ---------- compact stock card (Top 10, portfolio hover) ---------- */
function stockCard(r, i) {
  const live = LIVE.prices[r.symbol], liveChg = num(live) && r.price > 0 ? live / r.price - 1 : null;
  const stat = (label, value, cls, tip) => hoverTip(h('div', { class: 'has-tip' }, h('small', null, label), h('b', { class: 'notr ' + (cls || '') }, value)), tip);
  const counts = 'SB ' + nf(r.sb) + ' + Buy ' + nf(r.buy) + ' + Hold ' + nf(r.hold) + ' + Und. ' + nf(r.under) + ' + Sell ' + nf(r.sell);
  const scoreTip = () => tipHtml('Weighted score', [tipRow('Formula', esc(tr('1.5 × Strong Buy + Buy'))), tipRow('Calculation', '1.5 × ' + nf(r.sb) + ' + ' + nf(r.buy) + ' = <b>' + nf(r.weighted) + '</b>'),
    tipRow('Buy + Strong Buy share', pctf(r.support)), tipRow('Ranking', esc(tr(RANKINGS[UI.ranking].label)) + ' · #' + (i + 1))],
    'Default order: proximity to the minimum target ascending, then this score descending, then the distance from the 52-week low, then the symbol.');
  const rating = hoverTip(h('span', { class: 'rating-link', onmouseenter: () => loadRatings(r.symbol) }, dataText((r['Latest Rating - Date'] || 'N/A') + ' · ' + (r['Latest Rating - Rating'] || 'N/A'))), () => ratingTip(r));
  return flippable(r, h('article', { class: 'card stock c4' },
    h('div', { class: 'st-head' }, logoEl(r.symbol, 38),
      h('div', { class: 'st-id' }, h('div', { class: 'st-sym' }, h('span', { class: 'st-rank' }, '#' + (i + 1)), h('span', { class: 'notr' }, r.symbol)),
        h('div', { class: 'muted small notr st-co' }, r.company), sectorChip(r.sector)),
      h('div', { class: 'st-px' },
        h('div', { class: 'px-row' }, h('small', { class: 'muted' }, 'Report'), h('b', { class: 'notr' }, usd1(r.price))),
        h('div', { class: 'px-row live' }, h('small', null, h('i', { class: 'live-dot' + (LIVE.loading ? ' busy' : '') }), 'Live'),
          h('b', { class: 'notr ' + (liveChg == null ? '' : liveChg >= 0 ? 'positive' : 'negative') }, num(live) ? usd1(live) : '—')),
        h('small', { class: 'notr muted' }, num(liveChg) ? (liveChg >= 0 ? '+' : '−') + nf(Math.abs(liveChg) * 100, 1) + '% · ' + new Date(LIVE.at).toLocaleTimeString(I18N.locale, { hour: '2-digit', minute: '2-digit' }) : ''))),
    rangeAxis(r),
    recBar(r),
    h('div', { class: 'st-stats' },
      stat('Analysts', nf(r.total), '', () => tipHtml('Total Analysts', [tipRow('Calculation', esc(counts) + ' = <b>' + nf(r.total) + '</b>')], 'Recommendations from Yahoo Finance; Underperform = Yahoo sell, Sell = Yahoo strong sell.')),
      stat('To min. target', pctf(r.gap), '', () => tipHtml('Min. target proximity', [tipRow('Formula', esc(tr('|Min. target / Price − 1|'))), tipRow('Calculation', '|' + usd(r.minTarget) + ' / ' + usd(r.price) + ' − 1| = <b>' + pctf(r.gap) + '</b>'),
        tipRow('Position', esc(tr(r.minTarget >= r.price ? 'the minimum target is above the price' : 'the minimum target is below the price')))], 'Lower = the price is closer to the most pessimistic analyst target.')),
      stat('Upside', pctf(r.upside), r.upside < 0 ? 'negative' : 'positive', () => tipHtml('Upside to mean target', [tipRow('Formula', esc(tr('Mean target / Price − 1'))), tipRow('Calculation', usd(r.meanTarget) + ' / ' + usd(r.price) + ' − 1 = <b>' + pctf(r.upside) + '</b>'),
        tipRow('Target range', usd(r.minTarget) + ' – ' + usd(r.maxTarget))], 'Analyst targets are 12-month opinions, not guaranteed returns.')),
      stat('Above low', pctf(r.distance), '', () => tipHtml('From 52-week low', [tipRow('Formula', esc(tr('Price / 52-week low − 1'))), tipRow('Calculation', usd(r.price) + ' / ' + usd(r.low) + ' − 1 = <b>' + pctf(r.distance) + '</b>'),
        tipRow('52-week range', usd(r.low) + ' – ' + usd(r.high ?? r['Max.']))]))),
    h('div', { class: 'st-foot muted small' }, icon('book', 13), rating, h('span', { class: 'sp' }),
      hoverTip(h('span', { class: 'has-tip' }, h('span', null, 'Score'), ' ', dataText(nf(r.weighted))), scoreTip), investButton(r)),
    r.issues.length ? h('div', { class: 'warning' }, r.issues.map(t => h('div', null, t))) : null));
}

const Views = {};

/* ---------- Sector analysis: whole reported S&P 500 universe, independent of active Top 10 filters ---------- */
const SECTOR_PAGE = { open: null, company: null, csort: { key: 'change', dir: -1 }, period: '3m', market: null, asked: false, failed: false };
const sectorStats = rows => {
  const valid = rows.filter(r => num(r.support) && num(r.total) && r.total > 0);
  const live = rows.map(r => num(LIVE.prices[r.symbol]) && r.price > 0 ? LIVE.prices[r.symbol] / r.price - 1 : null).filter(num);
  const ups = rows.map(r => r.upside).filter(num), gaps = rows.map(r => r.gap).filter(num);
  const recTotal = valid.reduce((a, r) => a + r.total, 0), buy = valid.reduce((a, r) => a + r.sb + r.buy, 0);
  const counts = ['sb', 'buy', 'hold', 'under', 'sell'].map(k => valid.reduce((a, r) => a + (num(r[k]) ? r[k] : 0), 0));
  return { count: rows.length, live: avgNumber(live), liveCount: live.length, support: recTotal ? buy / recTotal : null,
    consensus: counts, analysts: recTotal, upside: avgNumber(ups), upsideCount: ups.length, gap: avgNumber(gaps), gapCount: gaps.length };
};
const avgNumber = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
function sectorRows() {
  const all = universe(), names = [...new Set(all.map(r => r.sector).filter(s => s && s !== 'N/A'))];
  return names.map(name => { const rows = all.filter(r => r.sector === name); return { name, rows, ...sectorStats(rows) }; });
}
/* ---------- sector drill-down: the companies of a sector, then one company's detail ---------- */
const SECTOR_COMPANY_COLS = [['symbol', 'Company'], ['price', 'Price'], ['change', 'Price change'], ['support', 'Analysts saying buy'], ['upside', 'Room to analyst target']];
function sectorCompanyValue(r, key) { return key === 'change' ? sectorChange(r.symbol) : key === 'symbol' ? r.symbol : r[key]; }
/* the verdicts the dashboard already computes for any stock; each one stays out until its data has loaded */
function companyVerdicts(r) {
  if (!INTRINSIC.loaded) ivLoad();
  const chip = (label, vote, text, title) => h('div', { class: 'cv-item' }, h('small', null, tr(label)), h('span', { class: 'tech-verdict agent-' + (vote > 0 ? 'good' : vote < 0 ? 'bad' : 'mid'), title: title || '' }, text));
  const wait = label => h('div', { class: 'cv-item' }, h('small', null, tr(label)), h('span', { class: 'muted small' }, tr('Loading…')));
  const none = label => h('div', { class: 'cv-item' }, h('small', null, tr(label)), h('span', { class: 'muted small' }, tr('Unavailable')));
  techLoad();
  const t = TECH.data ? techVerdict(r.symbol) : TECH.error ? null : undefined;
  fundLoad();
  const f = FUND.data ? fundVerdict(r.symbol) : FUND.error ? null : undefined;
  const est = INTRINSIC.loaded ? ivEstimates(r) : undefined;
  return h('div', { class: 'cv-grid' },
    t === undefined ? wait('Technical analysis') : !t ? none('Technical analysis') : chip('Technical analysis', t.vote, t.text, t.title),
    f === undefined ? wait('Fundamental analysis') : !f ? none('Fundamental analysis') : chip('Fundamental analysis', f.vote, f.text, f.title),
    est === undefined ? wait('Fair value') : est.n < 2 ? none('Fair value')
      : chip('Fair value', est.upside >= .15 ? 1 : est.upside <= -.15 ? -1 : 0, usd1(est.median) + ' · ' + signedPct(est.upside), est.list.map(x => x.source + ' ' + usd1(x.value)).join(' · ')));
}
function companyDetail(r, sector) {
  return h('div', { class: 'company-detail' },
    h('div', { class: 'cd-card' }, stockCard({ ...r, issues: r.issues || [] }, 0)),
    h('div', { class: 'cd-side' },
      h('div', { class: 'up' }, tr('Analyses')), companyVerdicts(r),
      h('div', { class: 'row cd-actions' },
        favStar(r), typeof investButton === 'function' ? investButton(r) : null,
        h('a', { class: 'etoro-open', href: etoroAssetUrl(r.symbol), target: '_blank', rel: 'noopener noreferrer' }, 'eToro ↗'),
        btn('Filter this sector in Top', 'filter', () => { UI.f.sectors = [sector]; saveFilters(); App.go('top10'); }, 'sm ghost')),
      h('p', { class: 'muted small' }, tr('Click the company again to close. Hover a verdict for the reason; the pages Technical, Fundamentals and Fair value explain each method.'))));
}
function sectorCompanies(sector) {
  const ks = SECTOR_PAGE.csort, rows = [...sector.rows].sort((a, b) => {
    const x = sectorCompanyValue(a, ks.key), y = sectorCompanyValue(b, ks.key);
    if (x == null || x === 'N/A') return 1; if (y == null || y === 'N/A') return -1;
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * ks.dir || a.symbol.localeCompare(b.symbol);
  });
  const head = h('tr', null, SECTOR_COMPANY_COLS.map(([key, title]) => h('th', { class: 'srt', onclick: e => { e.stopPropagation(); SECTOR_PAGE.csort = { key, dir: ks.key === key ? -ks.dir : key === 'symbol' || key === 'consensus' ? 1 : -1 }; App.render(); } },
    tr(title), ks.key === key ? (ks.dir === 1 ? ' ↑' : ' ↓') : '')));
  const body = [];
  rows.forEach(r => {
    const change = sectorChange(r.symbol), open = SECTOR_PAGE.company === r.symbol;
    body.push(h('tr', { class: 'company-row' + (open ? ' selected' : ''), onclick: () => { SECTOR_PAGE.company = open ? null : r.symbol; App.render(); } },
      h('td', { class: 'sym-cell' }, logoEl(r.symbol, 22), h('div', null, h('b', { class: 'notr' }, r.symbol), h('div', { class: 'muted small notr' }, r.company))),
      h('td', { class: 'notr' }, usd1(r.price)), h('td', { class: 'notr ' + plClass(change) }, signedSector(change)),
      h('td', { class: 'notr' }, pctf(r.support)), h('td', { class: 'notr ' + (r.upside < 0 ? 'negative' : r.upside > 0 ? 'positive' : '') }, pctf(r.upside))));
    if (open) body.push(h('tr', { class: 'company-open' }, h('td', { colspan: SECTOR_COMPANY_COLS.length }, companyDetail(r, sector.name))));
  });
  return h('div', { class: 'sector-companies' },
    h('div', { class: 'sc-head' }, h('b', null, sector.name + ' · ' + sector.count + ' ' + tr('companies')), h('span', { class: 'muted small' }, tr('Click a company for its detail; click the sector row again to close.'))),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'sp-tbl sc-tbl' }, h('thead', null, head), h('tbody', null, body))));
}
/* ---------- Sectors: one question (which industries are doing well), one ranking, and what it changes ---------- */
const SECTOR_PERIODS = [['1m', '1 month', 21, .02], ['3m', '3 months', 63, .03], ['1y', '1 year', 250, .05],
  ...[2, 3, 5, 7, 9, 10, 12, 15].map(n => [n + 'y', n + ' years', 0, .03, n])];      // long periods come from the monthly returns (yearly_returns.json), as a yearly average
const sectorLabel = p => p[4] ? tr('{n} years').replace('{n}', p[4]) : tr(p[1]);
/* the last month that most stocks have a return for: every long period ends there, so all stocks are compared over the same months */
function sectorEnd() {
  const d = SECTOR_PAGE.yr; if (!d) return null;
  if (d._end !== undefined) return d._end;
  const all = Object.values(d.months || {}), need = all.length * .5;
  for (const y of d.years || []) for (let m = 11; m >= 0; m--) if (all.filter(x => num(x[String(y)]?.[m])).length >= need) return (d._end = { y, m });
  return (d._end = null);
}
function sectorLongChange(symbol, n) {
  const mo = SECTOR_PAGE.yr?.months?.[symbol], end = sectorEnd(); if (!mo || !end) return null;
  let prod = 1, y = end.y, m = end.m;
  for (let i = 0; i < 12 * n; i++) { const v = mo[String(y)]?.[m]; if (!num(v) || v <= -1) return null; prod *= 1 + v; if (--m < 0) { m = 11; y--; } }
  return Math.pow(prod, 1 / n) - 1;
}
const sectorPeriod = () => SECTOR_PERIODS.find(x => x[0] === SECTOR_PAGE.period) || SECTOR_PERIODS[1];
function sectorChange(symbol) {
  if (sectorPeriod()[4]) return sectorLongChange(symbol, sectorPeriod()[4]);
  const list = SECTOR_PAGE.market?.series?.[symbol]; if (!list) return null;
  const end = list.length - 1, from = list[Math.max(0, end - sectorPeriod()[2])], to = list[end];
  return num(from) && num(to) && from > 0 ? to / from - 1 : null;
}
/* the middle company, so that one extreme move does not decide a sector */
const sectorMiddle = values => { const list = values.filter(num).sort((a, b) => a - b), m = Math.floor(list.length / 2); return !list.length ? null : list.length % 2 ? list[m] : (list[m - 1] + list[m]) / 2; };
function sectorLoad() {
  if (SECTOR_PAGE.market || SECTOR_PAGE.asked || !window.dashboardRunToken) return;
  SECTOR_PAGE.asked = true;
  runRequest('/api/yearly-returns').then(d => { SECTOR_PAGE.yr = d; if (App.route() === 'sectors') App.render(); }, () => { });
  runRequest('/api/market-history').then(m => { SECTOR_PAGE.market = m; if (App.route() === 'sectors') App.render(); }, () => { SECTOR_PAGE.failed = true; if (App.route() === 'sectors') App.render(); });
}
Views.sectors = () => {
  sectorLoad();
  const band = sectorPeriod()[3], periodName = sectorLabel(sectorPeriod()), longN = sectorPeriod()[4] || 0, picks = topPicks() || [];
  const baseline = sectorMiddle(universe().map(r => sectorChange(r.symbol))), index = sectorChange('^GSPC');
  const sectors = sectorRows().map(x => ({ ...x, change: sectorMiddle(x.rows.map(r => sectorChange(r.symbol))), mine: picks.filter(r => r.sector === x.name).length }))
    .sort((a, b) => (b.change ?? -Infinity) - (a.change ?? -Infinity) || a.name.localeCompare(b.name));
  const state = v => v == null || baseline == null ? ['na', 'No data'] : v - baseline > band ? ['good', 'Stronger than typical'] : v - baseline < -band ? ['bad', 'Weaker than typical'] : ['mid', 'About typical'];
  const periods = h('div', { class: 'chips' }, SECTOR_PERIODS.map(p => h('button', { type: 'button', class: 'chip' + (p[0] === sectorPeriod()[0] ? ' on' : ''), onclick: () => { SECTOR_PAGE.period = p[0]; App.render(); } }, sectorLabel(p))));
  const heading = card('Which sectors are doing well?', longN ? tr('A sector is an industry group. Each number is the yearly average price change (annualized) of the typical (middle) company in it over the last {n} years, up to the last full month of data. Only companies in the S&P 500 today are counted, so companies that failed or were removed are missing and long periods look better than they really were. Dividends are not included.').replace('{n}', longN) : 'A sector is an industry group. Each number is the price change of the typical (middle) company in it, over the period you choose. Dividends are not included.', periods, null, 'c12');
  if (baseline == null) return h('div', { class: 'sg-wrap' }, heading, card(null, null, h('div', { class: 'empty' }, tr(SECTOR_PAGE.failed || !window.dashboardRunToken ? 'Price history is not available.' : 'Loading…'))));
  const best = sectors[0], worst = sectors.filter(x => x.change != null).pop();
  const weak = picks.filter(r => state(sectors.find(x => x.name === r.sector)?.change)[0] === 'bad').length;
  const heavy = sectors.find(x => picks.length >= 3 && x.mine / picks.length > .4);
  const answer = card('In short', null, h('div', null,
    h('div', { class: 'sg-verdict good' }, h('span', null, tr('Strongest') + ': '), h('b', { class: 'notr' }, best.name + ' ' + signedSector(best.change))),
    h('div', { class: 'sg-verdict bad' }, h('span', null, tr('Weakest') + ': '), h('b', { class: 'notr' }, worst.name + ' ' + signedSector(worst.change))),
    h('p', { class: 'muted small notr' }, tr('Typical S&P 500 company') + ': ' + signedSector(baseline) + (longN ? ' ' + tr('per year') : ' · ' + tr('S&P 500 index') + ': ' + signedSector(index))),
    h('p', null, tr('Impact: a stock in a strong sector has the wind behind it; in a weak sector it must prove more on its own. Past change does not guarantee the next one.')),
    picks.length ? h('p', { class: 'notr' }, h('b', null, tr('Your Top list: {weak} of {total} stocks are in weaker sectors.').replace('{weak}', weak).replace('{total}', picks.length))) : null,
    heavy ? h('p', { class: 'banner notr' }, tr('{count} of your {total} stocks are in {sector}: one piece of bad news there hits them all at once.').replace('{count}', heavy.mine).replace('{total}', picks.length).replace('{sector}', heavy.name)) : null), null, 'c12');
  const scale = Math.max(...sectors.map(x => Math.abs(x.change ?? 0)), .01);
  const choose = x => { SECTOR_PAGE.open = SECTOR_PAGE.open === x.name ? null : x.name; SECTOR_PAGE.company = null; App.render(); };
  const ranking = card(tr('Ranking') + ' · ' + periodName + (longN ? ' · ' + tr('per year') : ''), 'Best first. Click a sector to see its companies.', h('div', null, sectors.map(x => {
    const [cls, label] = state(x.change), open = SECTOR_PAGE.open === x.name, v = x.change ?? 0, width = Math.abs(v) / scale * 50;
    return h('div', null,
      h('button', { type: 'button', class: 'se-row sector-row' + (open ? ' selected' : ''), onclick: () => choose(x) },
        h('span', { class: 'se-name' }, sectorIcon(x.name, 17), h('b', { class: 'notr' }, x.name), x.mine ? h('small', { class: 'muted notr' }, tr('in your Top') + ': ' + x.mine) : null),
        h('span', { class: 'sg-bar notr' }, h('i', { class: v < 0 ? 'bad' : 'good', style: { left: (v < 0 ? 50 - width : 50) + '%', width: Math.max(.8, width) + '%' } }), h('u', { style: { left: '50%' } })),
        h('b', { class: 'notr ' + plClass(x.change) }, signedSector(x.change)), sigChip(cls, tr(label))),
      open ? sectorCompanies(x) : null);
  })), null, 'c12');
  return h('div', { class: 'sg-wrap' }, heading, answer, ranking,
    h('p', { class: 'muted small' }, tr('Sources:'), ' Yahoo Finance · ', tr('All reported S&P 500 companies; the Top filters do not change this ranking.'), ' ',
      tr('“Stronger” or “weaker” means at least this far from the typical company:') + ' ' + nf(band * 100, 0) + '%. ', h('span', { class: 'notr' }, SECTOR_PAGE.market.dates?.length ? D.fmt(SECTOR_PAGE.market.dates.at(-1)) : '')));
};
const signedSector = v => num(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v) * 100, 1) + '%' : '—';

/* ---------- Overview: analyst ratings in numbers (share of every rating, overall and per sector) ---------- */
const RATING_NOTE = { sb: 'Analysts expect the stock to clearly beat the market.', buy: 'Analysts expect the stock to do well.', hold: 'Analysts see no reason to buy or sell.',
  under: 'Analysts expect the stock to do worse than the market.', sell: 'Analysts advise selling.' };
function ratingTotals(rows) {
  const ok = rows.filter(r => num(r.hold) && r.total > 0), t = { stocks: ok.length, total: 0, lead: {} };
  REC.forEach(([k]) => { t[k] = 0; t.lead[k] = 0; });
  ok.forEach(r => {
    t.total += r.total; REC.forEach(([k]) => { t[k] += r[k]; });
    const top = Math.max(...REC.map(([k]) => r[k])), first = REC.find(([k]) => r[k] === top);
    if (first) t.lead[first[0]]++;
  });
  t.pos = t.sb + t.buy; t.neg = t.under + t.sell;
  return t;
}
const ratingShare = (t, n) => t.total > 0 ? n / t.total : null;
function overviewRatings(sel) {
  const all = ratingTotals(sel);
  if (!all.total) return card('Analyst ratings in numbers', null, h('div', { class: 'empty' }, tr('No stocks in the selection.')), null, 'c12');
  const box = (label, n, cls, tip) => hoverTip(h('div', { class: 'card kpi' }, h('div', { class: 'l' }, tr(label)), h('div', { class: 'v notr ' + cls }, pctf(ratingShare(all, n))), h('div', { class: 's notr' }, nf(n, 0) + ' ' + tr('of {total} analyst ratings').replace('{total}', nf(all.total, 0)))), () => tipHtml(tr(label), [tipRow(tr('Ratings'), nf(n, 0) + ' / ' + nf(all.total, 0)), tipRow(tr('Share'), pctf(ratingShare(all, n)))].concat(tip ? [`<div class="tn">${esc(tr(tip))}</div>`] : [])));
  const kpis = h('div', { class: 'kpis' }, box('Buy + Strong Buy', all.pos, 'positive', 'Analysts who recommend buying.'), box('Hold', all.hold, '', 'Analysts who recommend keeping, neither buying nor selling.'),
    box('Underperform + Sell', all.neg, all.neg > all.pos ? 'negative' : '', 'Analysts who recommend selling or expect a weak result.'));
  const lines = h('tbody', null, REC.map(([k, , long, c]) => hoverTip(h('tr', null,
    h('td', null, h('span', { class: 'fg-dot', style: { background: c } }), h('b', null, long)),
    h('td', { class: 'notr' }, nf(all[k], 0)), h('td', { class: 'notr' }, h('b', null, pctf(ratingShare(all, k === 'sb' ? all.sb : all[k])))),
    h('td', { class: 'notr' }, nf(all.lead[k], 0) + ' · ' + pctf(all.lead[k] / all.stocks))), () => tipHtml(long, [tipRow(tr('Ratings'), nf(all[k], 0)), tipRow(tr('Share'), pctf(ratingShare(all, k))), `<div class="tn">${esc(tr(RATING_NOTE[k]))}</div>`]))));
  const table = h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', null, h('tr', null, [['Rating', ''], ['Analyst ratings', 'Number of analyst ratings of this kind, all stocks together.'], ['Share of all ratings', 'This rating divided by all analyst ratings.'], ['Stocks where it is the biggest group', 'Number of stocks where most analysts chose this rating, and their share of all stocks.']]
    .map(([l, t]) => h('th', { title: tr(t) }, tr(l))))), lines));
  const mix = {}; sel.forEach(r => { (mix[r.sector] = mix[r.sector] || []).push(r); });
  const sectors = Object.entries(mix).map(([name, rows]) => ({ name, t: ratingTotals(rows) })).filter(x => x.t.total > 0)
    .sort((a, b) => b.t.pos / b.t.total - a.t.pos / a.t.total || a.name.localeCompare(b.name));
  const sectorRowsEl = sectors.map(x => { const t = x.t;
    return h('div', { class: 'rt-row' }, h('span', { class: 'se-name' }, sectorIcon(x.name, 16), h('b', { class: 'notr' }, x.name), h('small', { class: 'muted notr' }, t.stocks + ' ' + tr('stocks'))),
      recBar({ ...t, total: t.total, hold: t.hold }),
      h('span', { class: 'rt-nums notr' }, h('b', { class: 'positive' }, pctf(t.pos / t.total)), h('span', null, pctf(t.hold / t.total)), h('b', { class: t.neg / t.total > .1 ? 'negative' : '' }, pctf(t.neg / t.total)))); });
  const best = sectors[0], worst = sectors[sectors.length - 1], lean = all.pos / all.total;
  const impact = [
    tr('Impact: of {n} analyst ratings, {pos} say buy, {hold} say hold and {neg} say sell.').replace('{n}', nf(all.total, 0)).replace('{pos}', pctf(all.pos / all.total)).replace('{hold}', pctf(all.hold / all.total)).replace('{neg}', pctf(all.neg / all.total))
      + ' ' + tr(lean >= .6 ? 'Analysts are clearly positive overall.' : lean >= .45 ? 'Analysts are positive overall.' : lean >= .3 ? 'Analysts are cautious overall.' : 'Analysts are negative overall.'),
    sectors.length > 1 ? tr('Most positive sector: {best} ({bestPct} buy). Least positive: {worst} ({worstPct} buy). A stock in the less positive sector needs stronger arguments of its own.').replace('{best}', best.name).replace('{bestPct}', pctf(best.t.pos / best.t.total)).replace('{worst}', worst.name).replace('{worstPct}', pctf(worst.t.pos / worst.t.total)) : null,
    tr('Buy ratings are usually far more common than sell ratings, so compare stocks and sectors with each other instead of reading one level alone.')].filter(Boolean);
  return card('Analyst ratings in numbers', 'Share of every rating for the whole S&P 500, overall and by sector. Hover a figure for its meaning.', h('div', null, kpis, table,
    h('h4', { class: 'mt' }, tr('By sector')), h('div', { class: 'rt-head muted small' }, h('span', null, tr('Sector')), h('span', null, tr('Distribution of ratings')), h('span', { class: 'rt-nums' }, h('b', null, tr('Buy')), h('span', null, tr('Hold')), h('b', null, tr('Sell')))), h('div', null, sectorRowsEl),
    h('div', { class: 'fg-impact' }, impact.map(x => h('p', { class: 'notr' }, x)))), null, 'c12');
}
/* small positioning bar: where the price (and the mean target) sit between a low and a high */
const posBar = (label, lo, hi, marks, impact) => {
  if (![lo, hi].every(v => num(v) && v > 0) || hi <= lo) return null;
  const at = v => Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)).toFixed(1) + '%';
  return h('div', { class: 'pb' }, h('div', { class: 'pb-h' }, h('span', null, tr(label)), h('small', { class: 'notr' }, marks.filter(m => num(m.v)).map(m => { const q = (m.v - lo) / (hi - lo) * 100; return tr(m.name) + ' ' + (q < 0 ? tr('below the low') : q > 100 ? tr('above the high') : nf(q, 0) + '%'); }).join(' · '))),
    h('div', { class: 'pb-bar', title: tr(impact) }, h('i', { class: 'pb-fill', style: { width: at(marks[0].v) } }), marks.filter(m => num(m.v)).map(m => h('b', { class: 'pb-m ' + m.cls, style: { left: at(m.v) } }))),
    h('div', { class: 'pb-e notr' }, h('span', null, usd(lo)), h('span', null, usd(hi))));
};
/* First choice: symbol, Buy + Strong Buy share and the key details in one box */
const topPickCard = r => {
  if (!r) return kpi('Top pick', '—', 'No valid ranking values.');
  const rows = [['Buy + Strong Buy', pctf(r.support)], ['Strong Buy', pctf(r.total ? r.sb / r.total : null)], ['Analysts', nf(r.total, 0)], ['Price', usd(r.price)], ['Upside to mean target', pctf(r.upside)], ['Sector', r.sector]];
  return h('div', { class: 'card kpi tp-card', onclick: () => App.go('top10') }, h('div', { class: 'l' }, tr('Top pick')),
    h('div', { class: 'v notr' }, r.symbol), h('div', { class: 's notr' }, r.company),
    h('div', { class: 'tp-big' }, h('b', null, pctf(r.support)), h('span', null, tr('Buy + Strong Buy'))),
    h('div', { class: 'tp-rows' }, rows.slice(1).map(([k, v]) => h('div', null, h('span', null, tr(k)), h('b', { class: 'notr' }, v)))),
    h('div', { class: 'tp-axis', onclick: e => e.stopPropagation() }, rangeAxis(r)),
    h('div', { class: 's' }, tr('Impact: the higher the Buy + Strong Buy share, the more analysts agree. Check it against the number of analysts.')));
};
/* ---------- Overview ---------- */
Views.overview = () => {
  const sel = universe(), agg = aggregate(sel), top = ranked(sel, 'support'), sectorsMix = {};   // the whole S&P 500: no filter applies here
  sel.forEach(r => sectorsMix[r.sector] = (sectorsMix[r.sector] || 0) + 1);
  const mix = Object.entries(sectorsMix).sort((a, b) => b[1] - a[1]).map(([label, value], i) => ({ label, value, color: CHART_COLORS[i % CHART_COLORS.length] }));
  return h('div', null,
    h('div', { class: 'banner' }, icon('alert', 18), h('b', null, 'Snapshot, not live quotes.'), h('span', null, 'Report'), dataText(DATA.sourceDate),
      h('span', { class: 'muted' }, 'The date in the Excel name may indicate regeneration, not the time of the quotes. Analyst targets do not guarantee returns.')),
    h('div', { class: 'kpis' },
      kpi('Report universe', DATA.bulkCount ?? '—', 'rows in the full list'),
      kpi('Stocks with a rating', sel.filter(r => num(r.support)).length, 'stocks with a valid analyst rating'),
      kpi('Buy + Strong Buy', pctf(agg.support), 'aggregated share of valid recommendations'),
      kpi('Upside to mean target', pctf(agg.upside), 'simple average; not a forecast return'),
      topPickCard(top[0])),
    h('div', { class: 'grid mt' },
      card('Sector mix', 'All S&P 500 stocks, by sector', mix.length ? donut(mix, { label: 'stocks', pct: true, onSelect: d => { UI.f.sectors = [d.label]; saveFilters(); App.go('top10'); } }) : h('div', { class: 'empty' }, 'No stocks in the selection.'), null, 'c7'),
      card('Top 5', RANKINGS.support.label, top.length ? h('div', null, h('div', { class: 'tl' }, top.slice(0, 5).map((r, i) => h('div', { class: 'ti', style: { '--c': 'var(--accent)' }, onclick: () => App.go('top10') },
        h('span', { class: 'rk' }, i + 1), logoEl(r.symbol, 28), h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { class: 'nm notr' }, r.symbol + ' · ' + r.company), h('div', { class: 'sub notr' }, r.sector)), h('b', { class: 'notr' }, usd(r.price)),
          h('div', { class: 'ti-axis' }, rangeAxis(r))))), h('p', { class: 'muted small mt' }, tr('Impact: one axis shows the yearly range (shaded), the price and the lowest, mean and highest analyst target; the coloured stretch is the room to the mean target. Hover the axis to read any price and its distance from today’s price. A price near the left end of its year, with targets far to its right, leaves more room than one already at the right end.'))) : h('div', { class: 'empty' }, 'No valid ranking values.'),
        btn('Top buy stocks', 'right', () => App.go('top10'), 'sm ghost'), 'c5'),
      card('Recommendations', 'All analyst ratings of the S&P 500 · hover a segment', (() => {
        const tot = k => sel.reduce((a, r) => a + (num(r[k]) ? r[k] : 0), 0);
        const data = REC.map(([k, , long, c]) => ({ label: long, value: tot(k), color: c })).filter(d => d.value > 0);
        return data.length ? donut(data, { label: 'ratings' }) : h('div', { class: 'empty' }, 'No stocks in the selection.');
      })(), null, 'c5'),
      overviewRatings(sel),
      card('Upside to target', 'Each bar shows how far the current price is from the mean analyst target, with both prices underneath. Hover for all targets · click to open Top buy stocks', barList(top.slice(0, 10).map(r => ({
        label: r.symbol, logo: true, value: (r.upside ?? 0) * 100, color: r.upside < 0 ? 'var(--bad)' : 'var(--good)', onclick: () => App.go('top10'),
        note: [tr('Price') + ' ' + usd(r.price), tr('Target') + ' ' + usd(r.meanTarget), tr('Gap') + ' ' + (num(r.meanTarget) && num(r.price) ? (r.meanTarget >= r.price ? '+' : '−') + usd(Math.abs(r.meanTarget - r.price)) : '—')].join('  ·  '),
        tip: tipHtml(r.symbol + ' · ' + r.company, [tipRow('Price', usd(r.price)), tipRow('Min. target', usd(r.minTarget)), tipRow('Mean target', usd(r.meanTarget)), tipRow('Max. target', usd(r.maxTarget)),
          tipRow('Upside to mean target', pctf(r.upside)), tipRow('Min. target proximity', pctf(r.gap))]) })), { fmt: v => (v >= 0 ? '+' : '−') + nf(Math.abs(v), 1) + '%' }), null, 'c7'),
      card('Distance from 52-week low', 'How many SP500 stocks sit close to their yearly low · hover a column for the symbols', histogram(
        universe().filter(r => num(r.distance)).map(r => ({ v: r.distance * 100, s: r.symbol })),
        { bins: [0, 5, 10, 15, 20, 30, 40, 60, 100, 1000], label: (lo, hi) => hi >= 1000 ? '≥' + lo + '%' : lo + '–' + hi + '%' }), null, 'c12'),
      card('Source', null, h('div', null, h('div', { class: 'srcgrid' },
        h('div', null, h('div', { class: 'up' }, 'Source Excel'), h('a', { id: 'excelLink', class: 'notr', href: excelHref(), download: DATA.source }, DATA.source)),
        h('div', null, h('div', { class: 'up' }, 'HTML generated'), dataText(DATA.generated)),
        h('div', null, h('div', { class: 'up' }, 'Scope'), h('div', null, tr('The whole S&P 500, no filters')))),
        h('div', { class: 'row mt' }, btn('Run research', 'play', () => App.go('research'), 'sm'), btn('Full SP500 list', 'table', () => App.go('universe'), 'sm'))), null, 'c12')));
};
let excelObjectUrl = null;
const excelHref = () => excelObjectUrl || './' + encodeURIComponent(DATA.source);

/* ---------- Research: run Python + manual import ---------- */
Views.research = () => h('div', { class: 'grid' },
  card('Research', 'Downloads Yahoo data, generates Excel and loads the result automatically. A full run takes about 5 minutes.', h('div', null,
    window.dashboardRunToken ? null : h('div', { class: 'banner' }, icon('alert', 18), h('span', null, 'Open the dashboard with run_dashboard.bat (http://127.0.0.1:8765) to run the program. A file opened directly cannot start Python for security reasons.')),
    h('div', { class: 'row' }, h('button', { class: 'btn pri', id: 'runButton', onclick: startRun }, icon('play'), h('span', null, 'Run research and update the dashboard')), h('span', { class: 'sp' }), h('b', { id: 'runPct', class: 'notr big' })),
    h('div', { class: 'banner resume', id: 'runResume', hidden: true }, icon('repeat', 18), h('span', { id: 'runResumeText' }), h('span', { class: 'sp' }),
      h('button', { class: 'btn pri sm', id: 'runContinue', onclick: () => launchRun(true) }, 'Continue'),
      h('button', { class: 'btn sm', id: 'runRestart', onclick: () => { if (ask('Start a full Yahoo Finance download? It can take about 5 minutes.')) launchRun(false); } }, 'Start over')),
    h('div', { class: 'phases', id: 'runPhases' }, RUN_PHASES.map(([k, label], i) => h('span', { class: 'phase', 'data-phase': k }, h('b', null, i + 1), label))),
    h('div', { class: 'pbar runbar', id: 'runBar', role: 'progressbar', 'aria-label': 'SP500 program progress' }, h('i', { style: { width: '0%' } })),
    h('p', { id: 'runCount', class: 'runcount' }),
    h('div', { class: 'runstats', id: 'runStats', hidden: true },
      [['OK', 'runOk'], ['With errors', 'runErrors'], ['Elapsed', 'runElapsed'], ['Estimated time left', 'runEta']].map(([l, id]) => h('div', null, h('small', null, l), h('b', { id, class: 'notr' }, '—')))),
    h('p', { id: 'runResumed', class: 'muted small' }),
    h('p', { id: 'runStatus', role: 'status', 'aria-live': 'polite' }),
    h('p', { id: 'runError', class: 'negative', role: 'alert' })), null, 'c12'),
  card('Import an existing Excel', 'Select an SP500 report from your PC. Local processing: it reads the Excel only; it does not download Yahoo quotes or run Python.', h('div', null,
    h('div', { class: 'row' }, h('button', { class: 'btn', id: 'importButton', onclick: () => $('#excelFile').click() }, icon('upload'), h('span', null, 'Load / update Excel')),
      h('input', { id: 'excelFile', type: 'file', accept: '.xlsx', hidden: true, onchange: e => { if (e.target.files[0]) loadExcel(e.target.files[0]); } })),
    h('div', { class: 'pbar runbar', id: 'importBar' }, h('i', { style: { width: '0%' } })),
    h('p', { id: 'importStatus', role: 'status', 'aria-live': 'polite' }, IMPORT.message),
    h('p', { id: 'importError', class: 'negative', role: 'alert' }, IMPORT.error)), null, 'c12'));

/* ---------- Top ---------- */
const exBadge = key => h('span', { class: 'ex notr', id: 'ex-' + key });
function numInput(value, onValue, { id, step = '1', placeholder = '', integer = true, key }) {
  const i = h('input', { class: 'in', id, type: 'number', min: '0', step, placeholder, value: value ?? '' });
  i.addEventListener('input', () => {
    const t = i.value.trim(), v = Number(t), ok = t === '' || (i.checkValidity() && Number.isFinite(v) && v >= 0 && (!integer || Number.isInteger(v)));
    i.classList.toggle('bad', !ok); ok ? UI.bad.delete(key + id) : UI.bad.add(key + id);
    if (ok) onValue(t === '' ? null : v);
    saveFilters(); refreshTop();
  });
  return i;
}
/* short filter labels; the full meaning shows on hover */
const FILTER_HELP = {
  distance: ['Maximum distance from the 52-week low', 'Keeps stocks whose price is at most this % above their lowest price of the last 52 weeks. Lower = cheaper relative to the past year.'],
  analysts: ['Minimum number of analysts', 'Keeps stocks covered by at least this many analysts; more analysts make the consensus more reliable.'],
  sell: ['Maximum Sell ratings', 'Sell = Yahoo strong sell. Excludes stocks with more strong-sell ratings than this.'],
  under: ['Maximum Underperform ratings', 'Underperform = Yahoo sell. Excludes stocks with more sell ratings than this.'],
  hold: ['Maximum Hold ratings', 'Excludes stocks where many analysts only say Hold; lower = stronger conviction.'],
  positive: ['Minimum Strong Buy + Buy', 'Keeps stocks with at least this many positive ratings.'],
  price: ['Price range (USD)', 'Report price between the minimum and the maximum; empty = no limit.'],
  upside: ['Upside to the mean target (%)', 'Mean analyst target / price − 1, between the minimum and the maximum.'],
  support: ['Buy + Strong Buy share (%)', 'Share of positive ratings among all analysts.'],
  gap: ['Proximity to the minimum target (%)', '|Minimum target / price − 1|: how far the price is from the most pessimistic target.'],
  consensus: ['Consensus', 'BUY / HOLD / SELL as computed by the program from the analyst counts. None selected = all.'],
  sectors: ['Sectors', 'GICS sectors. None selected = all.']
};
const PRESET_HELP = {
  default: 'The Excel criteria (distance ≤ 12%, ≥ 12 analysts, Sell 0, Underperform ≤ 2) plus Hold ≤ 2.',
  excel: 'Exactly the Lista_Filtrata rules of the Excel report, without a Hold limit.',
  top5: 'The rule of the Top 5 investment simulation: BUY consensus, Sell 0, Hold ≤ 1, Strong Buy + Buy ≥ 15, ranked by proximity to the minimum target.'
};
const filterTip = key => () => { const [t, d] = FILTER_HELP[key], ex = excludedBy()[key];
  return tipHtml(t, ex != null ? [tipRow('Removes on its own', ex + ' ' + tr('stocks'))] : [], d); };
const HIDDEN_KEY = 'dashivo-sp500-presets-hidden';
const visiblePresets = () => PRESETS.filter(p => !(store.get(HIDDEN_KEY, []) || []).includes(p.id));
/* the × of one filter box: empties its field(s) without redrawing the page */
const filterX = (key, clear) => h('button', { type: 'button', class: 'fx', title: tr('Remove this filter'), 'aria-label': tr('Remove this filter'), onclick: e => {
  e.preventDefault(); e.stopPropagation(); hideTip(); clear();
  e.currentTarget.closest('.cthr, .crng').querySelectorAll('input').forEach(i => { i.value = ''; i.classList.remove('bad'); UI.bad.delete(key + i.id); });
  saveFilters(); refreshTop();
} }, '×');
function presetBar() {
  const mine = userPresets();
  const hidden = store.get(HIDDEN_KEY, []) || [];
  const chip = (label, on, onclick, extra, tip) => { const el = h('span', { class: 'chip preset' + (on ? ' on' : ''), onclick }, label, extra); return tip ? hoverTip(el, tip) : el; };
  return h('div', { class: 'chips', id: 'presets' },
    visiblePresets().map(p => chip(p.short, sameFilters(UI.f, p.f()), () => { applyPreset(p.f(), p.ranking); App.render(); },
      h('button', { class: 'chip-x', title: 'Delete preset', onclick: e => { e.stopPropagation(); store.set(HIDDEN_KEY, [...hidden, p.id]); App.render(); } }, '×'), () => tipHtml(p.label, [], PRESET_HELP[p.id]))),
    mine.map((p, k) => chip(h('span', { class: 'notr' }, p.name), sameFilters(UI.f, cleanFilters(p.f)), () => { applyPreset(p.f, p.ranking); App.render(); },
      h('button', { class: 'chip-x', title: 'Delete preset', onclick: e => { e.stopPropagation(); store.set(PRESETS_KEY, mine.filter((_, j) => j !== k)); App.render(); } }, '×'))),
    chip('+ Save these filters', false, () => {
      const name = (prompt(tr('Preset name')) || '').trim().slice(0, 40);
      if (!name) return;
      store.set(PRESETS_KEY, [...mine.filter(p => p.name !== name), { name, f: UI.f, ranking: UI.ranking }]); toast('Preset saved'); App.render();
    }, null, () => tipHtml('+ Save current filters', [], 'Saves the current thresholds, ranges, consensus, sectors and ranking under a name of your choice.')),
    hidden.length ? chip('Restore deleted presets', false, () => { store.set(HIDDEN_KEY, []); App.render(); }) : null);
}
const reportWhen = () => { const m = /^(\d{2}) (\d{2}) (\d{4}) (\d{2})-(\d{2})/.exec(DATA.sourceDate || ''); return m ? m[1] + '.' + m[2] + '.' + m[3] + ' · ' + m[4] + ':' + m[5] : null; };
Views.top10 = () => {
  const f = UI.f;
  /* compact threshold: short label + input + "−N" badge; the long label stays as the tooltip */
  const thr = (key, short, long, id, step = '1', integer = true) => hoverTip(h('label', { class: 'cthr', for: id }, h('b', null, short),
    numInput(f[key], v => { UI.f[key] = v; }, { id, step, integer, key, placeholder: '—' }), filterX(key, () => { UI.f[key] = null; }), exBadge(key)), filterTip(key));
  const rng = (key, label, step = '0.1') => hoverTip(h('div', { class: 'fbox crng' }, h('div', { class: 'fl' }, h('label', null, label), exBadge(key)),
    h('div', { class: 'pair' }, numInput(f[key][0], v => { UI.f[key][0] = v; }, { id: key + 'Min', step, integer: false, key, placeholder: 'min' }), h('span', null, '–'),
      numInput(f[key][1], v => { UI.f[key][1] = v; }, { id: key + 'Max', step, integer: false, key, placeholder: 'max' }),
      filterX(key, () => { UI.f[key] = [null, null]; }))), filterTip(key));
  const toggles = (key, values) => h('div', { class: 'chips' }, values.map(v => h('span', { class: 'chip tog' + (f[key].includes(v) ? ' on' : ''), onclick: e => {
    const list = UI.f[key], i = list.indexOf(v); i < 0 ? list.push(v) : list.splice(i, 1);
    e.currentTarget.classList.toggle('on', i < 0); saveFilters(); refreshTop(); markPreset();
  } }, key === 'sectors' ? sectorIcon(v, 12) : null, h('span', { class: key === 'sectors' ? 'notr' : '' }, v))));
  const clearAll = key => f[key].length ? h('button', { type: 'button', class: 'fx', title: tr('Remove this filter'), onclick: e => { e.stopPropagation(); hideTip(); UI.f[key] = []; saveFilters(); App.render(); } }, '×') : null;
  const search = h('input', { class: 'in csearch', id: 'search', type: 'search', placeholder: 'Symbol / company', value: f.q });
  search.addEventListener('input', () => { UI.f.q = search.value; saveFilters(); refreshTop(); });
  const rank = selectEl(Object.entries(RANKINGS).map(([k, r]) => [k, r.label]), UI.ranking, v => { UI.ranking = v; saveFilters(); refreshTop(); }, 'sel csel'); rank.id = 'ranking'; rank.title = tr('Top 10 ranking');
  const advCount = ['price', 'upside', 'support', 'gap', 'consensus', 'sectors'].filter(k => CRITERIA.find(c => c.key === k).on(f)).length;
  const adv = h('details', { class: 'fadv', open: UI.adv || null, ontoggle: e => { UI.adv = e.currentTarget.open; } },
    h('summary', null, h('span', null, 'Advanced filters'), h('span', { class: 'muted' }, ' · ', 'ranges, consensus, sectors'), advCount ? h('span', { class: 'badge', style: { '--c': 'var(--accent)' } }, String(advCount)) : null),
    h('div', { class: 'fgrid4 fsec' }, rng('price', 'Price $', '0.01'), rng('upside', 'Upside %'), rng('support', 'SB+B %'), rng('gap', 'To min. %')),
    h('div', { class: 'fsec' }, hoverTip(h('div', { class: 'fl has-tip' }, h('div', { class: 'up' }, 'Consensus'), clearAll('consensus'), exBadge('consensus')), filterTip('consensus')), toggles('consensus', CONSENSUS)),
    h('div', { class: 'fsec' }, hoverTip(h('div', { class: 'fl has-tip' }, h('div', { class: 'up' }, 'Sectors'), clearAll('sectors'), exBadge('sectors')), filterTip('sectors')), toggles('sectors', sectors())));
  const researched = reportWhen();
  return h('div', null,
    researched ? h('div', { class: 'banner', id: 'researchStamp' }, icon('sched', 18), h('b', null, 'Last research run'), dataText(researched),
      h('span', { class: 'muted' }, 'The Top 10 uses this report; live prices update separately.')) : null,
    h('section', { class: 'card fbar' },
      h('div', { class: 'fbar-row' }, presetBar()),
      h('div', { class: 'fbar-row' },
        thr('distance', 'Dist% ≤', '', 'distanceMax', '0.1', false), thr('analysts', 'Anal. ≥', '', 'analystsMin'),
        thr('sell', 'Sell ≤', 'Maximum Sell ≤', 'sellExact'), thr('under', 'Und. ≤', '', 'underMax'), thr('hold', 'Hold ≤', 'Maximum Hold ≤', 'holdMax'),
        thr('positive', 'SB+B ≥', 'Strong Buy + Buy ≥', 'positiveMin'),
        h('span', { class: 'sp' }), search, rank,
        h('button', { class: 'btn sm', id: 'reset', onclick: () => { applyPreset(DEFAULT_FILTERS(), 'support'); UI.sort = { key: null, dir: 1 }; App.render(); } }, 'Reset'),
        h('button', { class: 'btn sm', id: 'csv', title: tr('Export selection CSV'), onclick: () => { const s = selection(); if (s) exportCsv(s, 'Selection'); } }, icon('dl'), h('span', null, 'CSV'))),
      adv,
      h('p', { id: 'filterError', class: 'negative', role: 'alert' }),
      DATA.fullUniverse ? null : h('p', { class: 'muted small', id: 'universeNote' }, 'Excel has no Lista_SP500 sheet. Thresholds apply only to available rows; load the full list to expand selection.')),
    h('div', { class: 'sectionhead' }, h('div', null, h('h2', null, 'Top buy stocks · price and analysts'), h('p', { class: 'muted small', id: 'method' })),
      h('div', { class: 'row' }, h('span', { class: 'badge', id: 'shown', style: { '--c': 'var(--accent)' } }),
        btn('Apply to the pages below', 'play', applyFiltered, 'sm pri'),
        btn('Save in history', 'plus', saveTop10, 'sm'), btn('History', 'sched', () => App.go('history'), 'sm ghost'))),
    appliedBanner(),
    h('div', { class: 'grid', id: 'topGrid' }));
};
function markPreset() {
  const mine = userPresets(), all = [...visiblePresets().map(p => p.f()), ...mine.map(p => cleanFilters(p.f))];
  $$('#presets .preset').forEach((el, i) => { if (i < all.length) el.classList.toggle('on', sameFilters(UI.f, all[i])); });
}
function refreshTop() {
  const sel = selection(), err = $('#filterError');
  if (!err) return;
  if (!sel) { err.textContent = 'Enter valid non-negative thresholds; analyst and recommendation counts must be integers.'; return; }
  err.textContent = '';
  const ex = excludedBy();
  $$('.ex').forEach(b => { const v = ex[b.id.slice(3)]; b.textContent = v == null ? '' : '−' + v; b.classList.toggle('hot', v > 0); });
  markPreset();
  const top = ranked(sel).slice(0, 10);
  $('#topGrid').replaceChildren(...(top.length ? top.map(stockCard) : [h('div', { class: 'card empty c12' }, 'No valid ranking values.')]));
  $('#shown').textContent = top.length + ' of ' + sel.length + ' selected';
  $('#method').textContent = UI.ranking === 'proximity' ? 'Percentage proximity to minimum target ascending; weighted score descending. The target may be below or above price.' : UI.ranking === 'support' ? 'Highest share of Buy + Strong Buy first, so stocks with no Hold, Sell or Underperform come first. Ties: larger Strong Buy share, then score.' : 'Descending order by ' + RANKINGS[UI.ranking].label;
  App.updateNav();
}

/* ---------- Full SP500 list: per-column filters (min–max for numbers, text or list for the rest) ---------- */
const COLF_KEY = 'dashivo-sp500-colfilters';
UI.cf = store.get(COLF_KEY, {}) || {};
const saveColFilters = debounce(() => store.set(COLF_KEY, UI.cf), 300);
function columnKinds(rows) {
  const kinds = {};
  for (const c of tableHeaders()) {
    const vals = rows.map(r => r[c]).filter(v => v != null && v !== '');
    const distinct = [...new Set(vals.map(String))];
    kinds[c] = vals.length && vals.every(num) ? 'num' : distinct.length && distinct.length <= 15 ? 'list' : 'text';
    if (kinds[c] === 'list') kinds[c + '\u0000opts'] = distinct.sort();
  }
  return kinds;
}
function columnTest(c, f, kind) {
  const scale = c.includes('%') ? 100 : 1;
  if (kind === 'num') { const lo = f.min, hi = f.max; if (lo == null && hi == null) return null; return r => inRange(r[c], [lo, hi], scale); }
  const t = String(f.text ?? '').trim().toLowerCase(); if (!t) return null;
  return kind === 'list' ? r => String(r[c] ?? '').toLowerCase() === t : r => String(r[c] ?? '').toLowerCase().includes(t);
}
Views.universe = () => {
  const cols = tableHeaders(), all = universe(), kinds = columnKinds(all), count = h('span', { class: 'badge' }), tbody = h('tbody', { class: 'notr' });
  for (const c of Object.keys(UI.cf)) if (!cols.includes(c)) delete UI.cf[c];
  const rowsNow = () => {
    const q = UI.uq.trim().toLowerCase();
    const tests = cols.map(c => UI.cf[c] && columnTest(c, UI.cf[c], kinds[c])).filter(Boolean);
    return all.filter(r => (!q || (r.symbol + ' ' + r.company).toLowerCase().includes(q)) && tests.every(t => t(r)));
  };
  const draw = () => {
    const rows = sortRows(rowsNow(), UI.usort), active = Object.values(UI.cf).filter(f => f && (f.min != null || f.max != null || String(f.text ?? '').trim())).length;
    count.textContent = rows.length + ' of ' + all.length + ' stocks';
    $('#colActive') && ($('#colActive').textContent = active ? active + ' column filters' : '');
    tbody.replaceChildren(...rows.map(r => h('tr', null, cols.map(c => dataCell(r, c, cols[0])))));
    $('#uEmpty') && ($('#uEmpty').hidden = rows.length > 0);
  };
  const update = (c, patch) => { UI.cf[c] = { ...(UI.cf[c] || {}), ...patch }; saveColFilters(); draw(); };
  const stop = e => e.stopPropagation();
  const colInput = c => {
    const f = UI.cf[c] || {}, kind = kinds[c];
    if (kind === 'num') {
      const box = (k, ph) => { const i = h('input', { class: 'in cf', type: 'number', step: 'any', placeholder: ph, value: f[k] ?? '', onclick: stop, onkeydown: stop });
        i.addEventListener('input', () => { const t = i.value.trim(), v = Number(t); i.classList.toggle('bad', t !== '' && !Number.isFinite(v)); if (t === '' || Number.isFinite(v)) update(c, { [k]: t === '' ? null : v }); }); return i; };
      return h('div', { class: 'cfpair' }, box('min', 'min'), box('max', 'max'));
    }
    if (kind === 'list') {
      const sel = selectEl(kinds[c + '\u0000opts'], f.text ?? '', v => update(c, { text: v }), 'sel cf', 'All'); sel.addEventListener('click', stop); return sel;
    }
    const i = h('input', { class: 'in cf', type: 'search', placeholder: 'contains…', value: f.text ?? '', onclick: stop, onkeydown: stop });
    i.addEventListener('input', () => update(c, { text: i.value })); return i;
  };
  const head = h('tr', null, cols.map(c => h('th', { class: 'srt cfh', 'aria-sort': UI.usort.key === c ? (UI.usort.dir === 1 ? 'ascending' : 'descending') : null,
    onclick: () => { toggleSort(UI.usort, c); App.render(); } }, helpHeader(h('div', { class: 'cft' }, headerLabel(c), UI.usort.key === c ? (UI.usort.dir === 1 ? ' ↑' : ' ↓') : ''), c), colInput(c))));
  const search = h('input', { class: 'in', type: 'search', placeholder: 'E.g. APTV, Cummins…', value: UI.uq });
  search.addEventListener('input', () => { UI.uq = search.value; draw(); });
  const body = h('div', null, h('div', { class: 'tbl-wrap', 'data-keep': 'utbl' }, h('table', { class: 'sp-tbl cf-tbl' }, h('thead', null, head), tbody)),
    h('div', { class: 'empty', id: 'uEmpty', hidden: true }, 'No stocks in the selection.'));
  const view = card('Full SP500 list', 'Every stock queried in the report, before any filter. Filter any column from its header: min–max for numbers, text or list for the rest.', h('div', null,
    h('div', { class: 'tools' }, field('Symbol / company', search, 'w2'), h('span', { class: 'sp' }), liveStatus(), h('span', { class: 'muted small', id: 'colActive' }), count,
      btn('Clear column filters', 'x', () => { UI.cf = {}; UI.uq = ''; saveColFilters(); App.render(); }, 'sm'),
      btn('Export list CSV', 'dl', () => exportCsv(sortRows(rowsNow(), UI.usort), 'Full_List'), 'sm')),
    DATA.fullUniverse ? null : h('div', { class: 'banner' }, icon('alert', 18), h('span', null, 'Excel has no Lista_SP500 sheet. Thresholds apply only to available rows; load the full list to expand selection.')),
    body));
  setTimeout(draw, 0); draw();
  return view;
};

/* ---------- Methodology ---------- */
Views.method = () => {
  const sel = selection() || [], issues = aggregate(sel).issues;
  return h('div', { class: 'grid' },
    card('Methodology', null, h('div', { class: 'guide' },
      h('p', null, 'Default ranking: Buy + Strong Buy share descending, then Strong Buy share, then 1.5 × Strong Buy + Buy, then symbol. Active thresholds apply to the full list without modifying the source Excel. Missing ranking values exclude a stock only from Top 10.'),
      h('p', null, 'Charts normalize each company’s price to 100. They compare targets, not historical prices. Absolute values are shown in USD (SP500 universe).'),
      h('p', null, 'Hold is read from Excel. For legacy reports without Hold, it is inferred from Total Analysts − Strong Buy − Buy − Underperform − Sell. Hold has an editable threshold, default ≤ 2. Underperform maps to Yahoo sell; Sell maps to Yahoo strongSell. Original Excel labels are preserved.'),
      h('p', null, 'Aggregated support = sum of Buy + Strong Buy / sum of Total Analysts for valid rows. Recommendations and targets may have different update times. No growth probabilities are calculated.'),
      h('p', { class: 'muted' }, 'Informational analysis, not investment advice. Excel is processed locally; only running the program requests Yahoo Finance data.')), null, 'c7'),
    card('Data quality', 'Numerical checks on the current selection', issues.length
      ? h('div', { class: 'tl' }, issues.map(([s, t]) => h('div', { class: 'ti', style: { '--c': 'var(--warn)' } }, h('b', { class: 'notr' }, s), h('span', null, t))))
      : h('p', null, 'No numerical inconsistencies detected in the selection.'), null, 'c5'),
    card('Sources', null, h('div', { class: 'srcgrid' },
      h('div', null, h('div', { class: 'up' }, 'Source Excel'), dataText(DATA.source)),
      h('div', null, h('div', { class: 'up' }, 'HTML generated'), dataText(DATA.generated)),
      h('div', null, h('div', { class: 'up' }, 'Visual reference'), dataText(DATA.styleReference))), null, 'c12'));
};

/* ---------- what every column of the report tables means (hover a header) ---------- */
const COL_SRC = { tech: 'Calculated by the dashboard from Yahoo Finance daily prices (adjusted, last 3 years)', tv: 'TradingView Technical Ratings rules, computed by the dashboard from Yahoo Finance daily prices', track: 'Calculated by the dashboard: the last year of daily verdicts and the prices that followed', list: 'S&P 500 list (Wikipedia, GICS)', yq: 'Yahoo Finance quote', ya: 'Yahoo Finance analysts', calc: 'Calculated by the dashboard from the report', live: 'Yahoo Finance, refreshed every 5 minutes' };
const COLUMN_HELP = {
  'Simbol': ['The stock\u2019s ticker on the US exchange, the short code you search it by.', null, 'list'],
  'Conpanie': ['The company\u2019s name.', null, 'list'],
  'Companie': ['The company\u2019s name.', null, 'list'],
  'Sector': ['The GICS sector the company belongs to (one of 11), so similar businesses can be compared.', null, 'list'],
  'Pret actiune': ['The share price when the research ran (the report\u2019s price). All percentages in the report use it.', null, 'yq'],
  [LIVE_COL]: ['The share price now, during or after the US session.', null, 'live'],
  [LIVE_PCT_COL]: ['How much the price has moved since the research ran.', 'Live price / Stock price − 1', 'calc'],
  'Min. 52 wk': ['The lowest price of the last 52 weeks (one year).', null, 'yq'],
  'Max.': ['The highest price of the last 52 weeks (one year).', null, 'yq'],
  'Dist. fata de min. [%]': ['How far the price is above its lowest point of the year. Small = the stock trades near its yearly low (cheap compared with the past year).', 'Stock price / 52-week low − 1', 'calc'],
  'Consens': ["BUY: positive votes are at least twice the negative ones and more than Hold. SELL: the same rule for negative votes. Otherwise HOLD. N/A: no votes. Positive = Strong Buy + Buy; negative = Underperform + Sell.", null, "Calculated by the research program from Yahoo Finance analyst votes"],
  'Strong Buy': ['How many analysts rate the stock Strong Buy: they expect it to beat the market clearly over 12 months.', null, 'ya'],
  'Buy': ['How many analysts rate the stock Buy: they expect it to do better than the market.', null, 'ya'],
  'Hold': ['How many analysts say Hold: keep it if you own it; a return roughly like the market.', null, 'ya'],
  'Underperform': ['How many analysts expect the stock to do worse than the market (Yahoo\u2019s \u201csell\u201d).', null, 'ya'],
  'Sell': ['How many analysts say Strong Sell: they expect a clearly worse result than the market (Yahoo\u2019s \u201cstrong sell\u201d).', null, 'ya'],
  'Total Analysts': ['How many analysts give a recommendation in total. More analysts = a more reliable consensus.', 'Strong Buy + Buy + Hold + Underperform + Sell', 'calc'],
  'Average Analyst Rating': ['The average recommendation on a 1–5 scale: 1 = Strong Buy, 3 = Hold, 5 = Sell. Lower is better.', '(1×SB + 2×Buy + 3×Hold + 4×Und. + 5×Sell) / Total', 'calc'],
  'Tinta medie': ['The average of the analysts\u2019 12-month price targets: where they think the price will be in a year.', null, 'ya'],
  'Tinta minima': ['The lowest 12-month price target among the analysts: the most cautious opinion.', null, 'ya'],
  'Tinta maxima': ['The highest 12-month price target among the analysts: the most optimistic opinion.', null, 'ya'],
  'Potential (%)': ['How much the price would rise if it reached the mean target. An opinion for 12 months, not a promise.', 'Mean target / Stock price − 1', 'calc'],
  'Ranking Score': ['One number for the analysts\u2019 mood: positive votes add, negative ones subtract. Higher = more optimistic.', '5×SB + 3×Buy + 1×Hold − 2×Und. − 4×Sell', 'calc'],
  'Latest Rating - Date': ['The date of the most recent rating change from an analyst firm.', null, 'ya'],
  'Latest Rating - Rating Action': ['What that firm did: up = upgrade, down = downgrade, main = maintains, init = started covering, reit = reiterates.', null, 'ya'],
  'Latest Rating - Rating': ['The grade that firm now gives (e.g. Buy, Overweight, Neutral, Underweight).', null, 'ya'],
  'Latest Rating - Price Target': ['The 12-month price target that firm set with its latest rating.', null, 'ya']
};
/* any header (or label) that explains itself on hover: help = [text, formula | null, source key or text] */
function explainHeader(el, title, help) {
  if (!help) return el;
  const [text, formula, src] = help;
  const tip = () => tipHtml(title, [formula ? tipRow('Formula', esc(tr(formula))) : '', tipRow('Source', esc(tr(COL_SRC[src] || src)))].filter(Boolean), text);
  el.classList.add('th-help');
  tipBind(el, tip);
  if (TOUCH) el.append(h('span', { class: 'th-i', role: 'button', 'aria-label': tr('What this column means'), onclick: e => { e.stopPropagation(); showTipAt(el, tip()); } }, 'ⓘ'));
  return el;
}
/* a report header cell with its explanation (and an ⓘ on phones, so a tap on the header still sorts) */
const helpHeader = (th, c) => explainHeader(th, headerLabel(c), COLUMN_HELP[c]);
