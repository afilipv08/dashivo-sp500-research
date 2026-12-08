'use strict';
/* ================= SP500 list: the Top 10 card as a table row, with Excel-style filters on every column; Favorites ================= */
Object.assign(ICONS, { star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>' });
const FAV_KEY = 'dashivo-sp500-favorites';
const SCREEN_KEY = 'dashivo-sp500-screener-v2';
const favorites = () => { const f = store.get(FAV_KEY, {}); return f && typeof f === 'object' && !Array.isArray(f) ? f : {}; };
const isFavorite = sym => !!favorites()[sym];
function toggleFavorite(r) {
  const f = favorites();
  if (f[r.symbol]) delete f[r.symbol];
  else f[r.symbol] = { at: new Date().toISOString(), price: num(LIVE.prices?.[r.symbol]) ? LIVE.prices[r.symbol] : r.price };   // the price when starred, for "since added"
  store.set(FAV_KEY, f); App.updateNav();
  return !!f[r.symbol];
}
const favStar = (r, after) => {
  const on = isFavorite(r.symbol);
  return h('button', { type: 'button', class: 'fav-star' + (on ? ' on' : ''), title: tr(on ? 'Remove from favorites' : 'Add to favorites'), 'aria-pressed': String(on),
    onclick: e => { e.stopPropagation(); const now = toggleFavorite(r); e.currentTarget.classList.toggle('on', now); e.currentTarget.textContent = now ? '★' : '☆'; e.currentTarget.title = tr(now ? 'Remove from favorites' : 'Add to favorites'); if (after) after(); } }, on ? '★' : '☆');
};
/* everything the list shows about one stock, including the verdicts of the analysis pages when their data is loaded */
function screenRow(r) {
  const live = LIVE.prices?.[r.symbol], liveChg = num(live) && r.price > 0 ? live / r.price - 1 : null;
  const t = techOf(r.symbol), f = fundOf(r.symbol), v = valOf(r.symbol), price = num(live) ? live : r.price;
  return { r, symbol: r.symbol, company: r.company, sector: r.sector || 'N/A', reportPrice: r.price, live: num(live) ? live : null, price, liveChg, consensus: consensusOf(r),
    total: r.total, support: r.support, gap: r.gap, upside: r.upside, distance: r.distance, score: r.weighted, rating: r['Latest Rating - Rating'] || 'N/A',
    ratingDate: r['Latest Rating - Date'] || '', tech: t?.rating.category || 'N/A', fund: f?.category || 'N/A', fairGap: v?.median && price ? v.median / price - 1 : null, fair: v?.median ?? null,
    fav: isFavorite(r.symbol) ? 'Yes' : 'No' };
}
/* column: [key, label, kind (text | cat | num | pct | none), cell renderer, width class] */
const pctTxt = (v, signed_) => num(v) ? (signed_ ? signedPct(v) : nf(v * 100, 1) + '%') : '—';
const SCREEN_COLS = [
  ['symbol', 'Ticker', 'text', x => h('div', { class: 'sym-cell' }, logoEl(x.symbol, 30), h('b', { class: 'notr' }, x.symbol))],
  ['company', 'Company', 'text', x => h('span', { class: 'notr' }, x.company)],
  ['sector', 'Sector', 'cat', x => sectorChip(x.sector)],
  ['reportPrice', 'Report price', 'num', x => h('b', { class: 'notr' }, usd1(x.reportPrice))],
  ['live', 'Live price', 'num', x => h('div', { class: 'notr' }, h('b', { class: plClass(x.liveChg) }, num(x.live) ? usd1(x.live) : '—'), h('small', { class: 'muted' }, num(x.liveChg) ? ' ' + signedPct(x.liveChg) : ''))],
  ['range', '52-week range and targets', 'none', x => h('div', { class: 'xs-axis' }, rangeAxis(x.r))],
  ['support', 'Recommendations (Buy + SB)', 'pct', x => h('div', { class: 'xs-rec' }, recBar(x.r))],
  ['total', 'Analysts', 'num', x => h('span', { class: 'notr' }, num(x.total) ? nf(x.total) : '—')],
  ['gap', 'To min. target', 'pct', x => h('span', { class: 'notr' }, pctTxt(x.gap))],
  ['upside', 'Upside', 'pct', x => h('span', { class: 'notr ' + plClass(x.upside) }, pctTxt(x.upside, true))],
  ['distance', 'Above 52-week low', 'pct', x => h('span', { class: 'notr' }, pctTxt(x.distance))],
  ['score', 'Score', 'num', x => h('span', { class: 'notr' }, num(x.score) ? nf(x.score) : '—')],
  ['consensus', 'Consensus', 'cat', x => h('span', { class: 'notr' }, x.consensus)],
  ['rating', 'Latest rating', 'cat', x => hoverTip(h('span', { class: 'rating-link notr', onmouseenter: () => loadRatings(x.symbol) }, x.rating, h('small', { class: 'muted' }, x.ratingDate ? ' · ' + x.ratingDate : '')), () => ratingTip(x.r))],
  ['tech', 'Technical analysis', 'cat', x => x.tech !== 'N/A' ? techChip(x.tech) : h('span', { class: 'muted' }, '—')],
  ['fund', 'Fundamental analysis', 'cat', x => x.fund !== 'N/A' ? fundChip(x.fund) : h('span', { class: 'muted' }, '—')],
  ['fairGap', 'Fair value gap', 'pct', x => h('span', { class: 'notr ' + plClass(x.fairGap), title: x.fair ? tr('Median fair value') + ' ' + usd1(x.fair) : '' }, pctTxt(x.fairGap, true))],
  ['fav', 'Favorite', 'cat', null]
];
/* what every column means, how it is calculated and where it comes from (hover a header; ⓘ on phones): [text, formula | null, source] */
const SCREEN_HELP = {
  symbol: ["The stock’s ticker on the US exchange, the short code you search it by.", null, "list"],
  company: ["The company’s name.", null, "list"],
  sector: ["The GICS sector the company belongs to (one of 11), so similar businesses can be compared.", null, "list"],
  reportPrice: ["The share price when the research ran (the report’s price). All percentages in the report use it.", null, "Yahoo Finance quote, read when the daily research ran"],
  live: ["The latest price available and, next to it, the change since the research ran. A dash means no live price was received.", "Live price / Stock price − 1", "Yahoo Finance, refreshed by the site during market hours"],
  range: ["The grey band is the lowest to highest price of the last 52 weeks. The marks show the report price and the lowest, mean and highest 12-month analyst targets.", null, "Yahoo Finance: 52-week range and analyst price targets"],
  support: ["How the analysts’ votes split: Strong Buy, Buy, Hold, Underperform, Sell. Sorting and filtering use the share of Buy + Strong Buy.", "(Strong Buy + Buy) / Total Analysts", "Yahoo Finance analyst data, read when the daily research ran"],
  total: ["How many analysts give a recommendation in total. More analysts = a more reliable consensus.", "Strong Buy + Buy + Hold + Underperform + Sell", "Yahoo Finance analyst data, read when the daily research ran"],
  gap: ["How far the lowest analyst target is from the report price, in either direction: the sign is dropped, so the target can be below or above the price.", "| Minimum target / Stock price − 1 |", "Calculated by the dashboard from the report"],
  upside: ["How much the price would rise if it reached the mean target. An opinion for 12 months, not a promise.", "Mean target / Stock price − 1", "Calculated by the dashboard from the report"],
  distance: ["How far the price is above its lowest point of the year. Small = the stock trades near its yearly low (cheap compared with the past year).", "Stock price / 52-week low − 1", "Calculated by the dashboard from the report"],
  score: ["A count of positive votes, where Strong Buy weighs 1.5 and Buy weighs 1. Hold, Underperform and Sell are not subtracted. Stocks covered by more analysts can score higher. It is not the “Ranking Score” of the Excel report.", "1.5 × Strong Buy + Buy", "Calculated by the dashboard from the report"],
  consensus: ["BUY: positive votes are at least twice the negative ones and more than Hold. SELL: the same rule for negative votes. Otherwise HOLD. N/A: no votes. Positive = Strong Buy + Buy; negative = Underperform + Sell.", null, "Calculated by the research program from Yahoo Finance analyst votes"],
  rating: ["The grade from the most recent rating published by an analyst firm, with its date. It is one firm’s opinion, not the consensus. Hover the value for details.", null, "Yahoo Finance analyst page and rating changes"],
  tech: ["Each indicator votes −1, 0 or +1. The result is the average of four groups: moving averages, oscillators, volume and strength against the S&P 500. Above 0.5 Strong Buy, above 0.1 Buy, −0.1 to 0.1 Neutral, below −0.1 Sell, below −0.5 Strong Sell.", null, "tech"],
  fund: ["Each metric is ranked from −1 to +1 against companies in the same sector, then averaged into up to seven areas (profitability, growth, health, valuation and others). Score 0.35 or more Strong, 0.1 or more Good, then Mixed, Weak at −0.1 or less, Very weak at −0.35 or less. Needs at least three areas.", null, "Yahoo Finance company statistics, Equity Rank and Zyberno (CC BY 4.0)"],
  fairGap: ["How far the median of the usable fair-value estimates is from the price (live if available). Positive = the estimates are above the price. Methods unsuited to the industry are left out.", "Median fair value / Price − 1", "The dashboard’s valuation methods and external estimates; details on the Fair value page"]
};
const colOf = key => SCREEN_COLS.find(c => c[0] === key);
const SCREEN_DEFAULT = () => ({ qs: '', qn: '', cf: {}, sort: { key: 'symbol', dir: 1 } });
const SCREEN = Object.assign(SCREEN_DEFAULT(), store.get(SCREEN_KEY, {}) || {});
const saveScreen = () => store.set(SCREEN_KEY, SCREEN);
const XF = { open: null };
/* ---------- filter logic: one condition per column, all combined (like Excel's AutoFilter) ---------- */
const NUM_OPS = [['', 'All'], ['ge', 'Greater than or equal to'], ['le', 'Less than or equal to'], ['between', 'Between'], ['eq', 'Equal to'], ['top', 'Top N'], ['bottom', 'Bottom N'],
  ['above', 'Above average'], ['below', 'Below average'], ['blank', 'Empty'], ['notblank', 'Not empty']];
const TEXT_OPS = [['contains', 'Contains'], ['notcontains', 'Does not contain'], ['begins', 'Begins with'], ['equals', 'Equals']];
const isPctCol = key => colOf(key)?.[2] === 'pct';
function filterActive(f) {
  if (!f) return false;
  if (f.values) return true;
  if (f.op === 'text') return !!String(f.text || '').trim();
  return !!f.op && !(['ge', 'le', 'eq', 'between'].includes(f.op) && f.a == null && f.b == null) && !(['top', 'bottom'].includes(f.op) && !(f.n > 0));
}
/* a test for one column; `pool` = the rows the other filters leave, needed for Top N and averages */
function columnPredicate(key, f, pool) {
  const kind = colOf(key)[2], scale = isPctCol(key) ? 100 : 1;
  if (f.values) { const set = new Set(f.values); return x => set.has(String(x[key] ?? 'N/A')); }
  if (kind === 'text') {
    const t = String(f.text || '').trim().toLowerCase(), hay = x => String(x[key] ?? '').toLowerCase();
    return f.textOp === 'notcontains' ? x => !hay(x).includes(t) : f.textOp === 'begins' ? x => hay(x).startsWith(t)
      : f.textOp === 'equals' ? x => hay(x) === t : x => hay(x).includes(t);
  }
  const val = x => num(x[key]) ? x[key] * scale : null;
  if (f.op === 'blank') return x => val(x) == null;
  if (f.op === 'notblank') return x => val(x) != null;
  if (f.op === 'top' || f.op === 'bottom') {
    const vals = pool.map(val).filter(num).sort((a, b) => f.op === 'top' ? b - a : a - b), cut = vals[Math.min(vals.length, f.n) - 1];
    return x => val(x) != null && cut != null && (f.op === 'top' ? val(x) >= cut : val(x) <= cut);
  }
  if (f.op === 'above' || f.op === 'below') {
    const vals = pool.map(val).filter(num), avg = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
    return x => val(x) != null && (f.op === 'above' ? val(x) > avg : val(x) < avg);
  }
  return x => { const v = val(x); if (v == null) return false;
    if (f.op === 'ge') return f.a == null || v >= f.a; if (f.op === 'le') return f.a == null || v <= f.a;
    if (f.op === 'eq') return f.a == null || Math.abs(v - f.a) < 1e-9; if (f.op === 'between') return (f.a == null || v >= f.a) && (f.b == null || v <= f.b); return true; };
}
function applyFilters(rows, except) {
  /* the two search boxes: the ticker matches from its first letter, the company name anywhere */
  const qs = SCREEN.qs.trim().toLowerCase(), qn = SCREEN.qn.trim().toLowerCase();
  let out = rows.filter(x => (!qs || x.symbol.toLowerCase().startsWith(qs)) && (!qn || x.company.toLowerCase().includes(qn)));
  const active = Object.entries(SCREEN.cf).filter(([k, f]) => k !== except && colOf(k) && filterActive(f));
  for (const [k, f] of active.filter(([, f]) => !['top', 'bottom', 'above', 'below'].includes(f.op))) out = out.filter(columnPredicate(k, f, out));
  for (const [k, f] of active.filter(([, f]) => ['top', 'bottom', 'above', 'below'].includes(f.op))) out = out.filter(columnPredicate(k, f, out));   // relative ones last, on what is left
  return out;
}
function screenSort(rows, sort) {
  return [...rows].sort((a, b) => {
    const x = a[sort.key], y = b[sort.key];
    if (x == null || x === 'N/A') return 1; if (y == null || y === 'N/A') return -1;
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * sort.dir || a.symbol.localeCompare(b.symbol);
  });
}
const filterLabel = (key, f) => {
  const label = tr(colOf(key)[1]), unit = isPctCol(key) ? '%' : '';
  if (f.values) return label + ': ' + (f.values.length <= 3 ? f.values.map(v => tr(v)).join(', ') : f.values.length + ' ' + tr('selected'));
  if (f.op === 'text') return label + ' ' + tr((TEXT_OPS.find(o => o[0] === (f.textOp || 'contains')) || [])[1]).toLowerCase() + ' “' + f.text + '”';
  const op = { ge: '≥ ' + f.a + unit, le: '≤ ' + f.a + unit, eq: '= ' + f.a + unit, between: (f.a ?? '…') + unit + ' – ' + (f.b ?? '…') + unit, top: tr('top') + ' ' + f.n, bottom: tr('bottom') + ' ' + f.n,
    above: tr('above average'), below: tr('below average'), blank: tr('empty'), notblank: tr('not empty') }[f.op];
  return label + ' ' + op;
};
/* ---------- the Excel-style popup of one column ---------- */
function closeXf() { $('#xf')?.remove(); XF.open = null; document.removeEventListener('mousedown', xfOutside, true); }
function xfOutside(e) { if (!e.target.closest('#xf') && !e.target.closest('.xf-btn')) closeXf(); }
function openXf(key, anchor, all, redraw) {
  closeXf(); XF.open = key;
  const [, label, kind] = colOf(key), f = SCREEN.cf[key] || {};
  const set = patch => { SCREEN.cf[key] = { ...(SCREEN.cf[key] || {}), ...patch }; if (!filterActive(SCREEN.cf[key])) delete SCREEN.cf[key]; saveScreen(); redraw(); };
  const sortBtns = h('div', { class: 'xf-sort' },
    btn(tr(kind === 'cat' || kind === 'text' ? 'Sort A → Z' : 'Sort smallest to largest'), 'up', () => { SCREEN.sort = { key, dir: 1 }; saveScreen(); redraw(); closeXf(); }, 'sm ghost'),
    btn(tr(kind === 'cat' || kind === 'text' ? 'Sort Z → A' : 'Sort largest to smallest'), 'down', () => { SCREEN.sort = { key, dir: -1 }; saveScreen(); redraw(); closeXf(); }, 'sm ghost'));
  let body;
  if (kind === 'cat') {
    const pool = applyFilters(all, key), counts = {};
    pool.forEach(x => { const v = String(x[key] ?? 'N/A'); counts[v] = (counts[v] || 0) + 1; });
    const values = Object.keys(counts).sort((a, b) => a === 'N/A' ? 1 : b === 'N/A' ? -1 : a.localeCompare(b));
    const chosen = new Set(f.values || values), search = h('input', { class: 'in', type: 'search', placeholder: tr('Search') });
    const list = h('div', { class: 'xf-list' });
    const commit = () => set({ values: chosen.size === values.length ? undefined : [...chosen], op: undefined });
    const paint = () => {
      const q = search.value.trim().toLowerCase(), shown = values.filter(v => tr(v).toLowerCase().includes(q) || v.toLowerCase().includes(q));
      const allBox = h('input', { type: 'checkbox', checked: shown.every(v => chosen.has(v)) || null, onchange: e => { shown.forEach(v => e.currentTarget.checked ? chosen.add(v) : chosen.delete(v)); paint(); commit(); } });
      list.replaceChildren(h('label', { class: 'xf-opt xf-all' }, allBox, ' ', tr('(Select all)')),
        ...shown.map(v => h('label', { class: 'xf-opt' }, h('input', { type: 'checkbox', checked: chosen.has(v) || null, onchange: e => { e.currentTarget.checked ? chosen.add(v) : chosen.delete(v); paint(); commit(); } }),
          ' ', h('span', { class: key === 'sector' || key === 'rating' ? 'notr' : '' }, tr(v)), h('small', { class: 'muted' }, ' ' + counts[v]))));
    };
    search.addEventListener('input', paint); paint();
    body = h('div', null, search, list);
  } else if (kind === 'text') {
    const input = h('input', { class: 'in', type: 'search', placeholder: tr(label), value: f.text || '' });
    const op = selectEl(TEXT_OPS.map(([k, l]) => [k, tr(l)]), f.textOp || 'contains', v => set({ op: 'text', textOp: v, text: input.value }), 'sel');
    input.addEventListener('input', () => set({ op: 'text', textOp: op.value, text: input.value }));
    body = h('div', { class: 'xf-cond' }, op, input);
  } else {
    const unit = isPctCol(key) ? ' (%)' : '';
    const a = h('input', { class: 'in', type: 'number', step: 'any', placeholder: tr('value') + unit, value: f.a ?? '' }), b = h('input', { class: 'in', type: 'number', step: 'any', placeholder: tr('to') + unit, value: f.b ?? '' });
    const n = h('input', { class: 'in', type: 'number', min: '1', step: '1', placeholder: 'N', value: f.n ?? 10 });
    const read = el => el.value.trim() === '' || !Number.isFinite(Number(el.value)) ? null : Number(el.value);
    const op = selectEl(NUM_OPS.map(([k, l]) => [k, tr(l)]), f.op || '', v => { show(v); set({ op: v || undefined, a: read(a), b: read(b), n: read(n), values: undefined }); }, 'sel');
    const show = v => { a.hidden = !['ge', 'le', 'eq', 'between'].includes(v); b.hidden = v !== 'between'; n.hidden = !['top', 'bottom'].includes(v); };
    [a, b, n].forEach(el => el.addEventListener('input', () => set({ op: op.value || undefined, a: read(a), b: read(b), n: read(n) })));
    show(f.op || '');
    const pool = applyFilters(all, key).map(x => x[key]).filter(num).map(v => v * (isPctCol(key) ? 100 : 1));
    const stats = pool.length ? h('small', { class: 'muted' }, tr('In view') + ': ' + nf(Math.min(...pool), 1) + ' – ' + nf(Math.max(...pool), 1) + (isPctCol(key) ? '%' : '') + ' · ' + tr('average') + ' ' + nf(pool.reduce((s, v) => s + v, 0) / pool.length, 1) + (isPctCol(key) ? '%' : '')) : null;
    body = h('div', { class: 'xf-cond' }, op, a, b, n, stats);
  }
  const box = h('div', { class: 'xf', id: 'xf', role: 'dialog' }, h('div', { class: 'xf-head' }, h('b', null, tr(label)), h('button', { class: 'ico-btn', onclick: closeXf, html: svgIcon('x') })),
    sortBtns, body, h('div', { class: 'xf-foot' }, btn(tr('Clear filter'), 'x', () => { delete SCREEN.cf[key]; saveScreen(); redraw(); closeXf(); }, 'sm')));
  document.body.append(box);
  const r = anchor.getBoundingClientRect(), w = box.offsetWidth;
  box.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  box.style.top = (r.bottom + scrollY + 4) + 'px';
  setTimeout(() => document.addEventListener('mousedown', xfOutside, true), 0);
}
const SCREEN_PRESETS = [
  ['Undervalued quality', { fairGap: { op: 'ge', a: 20 }, fund: { values: ['Strong', 'Good'] } }],
  ['Strong momentum', { tech: { values: ['Strong Buy', 'Buy'] } }],
  ['Near 52-week low', { distance: { op: 'le', a: 5 } }],
  ['Analyst favourites', { support: { op: 'ge', a: 80 }, total: { op: 'ge', a: 15 } }],
  ['Big analyst upside', { upside: { op: 'ge', a: 25 }, total: { op: 'ge', a: 10 } }],
  ['As in Top 10 [filtered]', null]
];
Views.screener = () => {
  techLoad(); fundLoad(); ivLoad(); closeXf();
  const all = universe().map(screenRow), wrap = h('div'), count = h('span', { class: 'badge', style: { '--c': 'var(--accent)' } }), chipsBox = h('div', { class: 'xf-chips' });
  const searchBox = (key, label, id) => {
    const i = h('input', { class: 'in csearch', id, type: 'search', placeholder: tr(label), 'aria-label': tr(label), value: SCREEN[key] });
    i.addEventListener('input', () => { SCREEN[key] = i.value; saveScreen(); draw(); });
    return i;
  };
  const preset = ([label, cf]) => h('span', { class: 'chip', onclick: () => {
    if (cf) { SCREEN.cf = JSON.parse(JSON.stringify(cf)); SCREEN._top = null; }
    else { SCREEN.cf = {}; SCREEN.qs = SCREEN.qn = ''; SCREEN._top = (selection() || []).map(r => r.symbol); }   // the stocks the Top 10 filters let through
    saveScreen(); App.render(); } }, tr(label));
  const draw = () => {
    let rows = applyFilters(all);
    if (SCREEN._top) { const s = new Set(SCREEN._top); rows = rows.filter(x => s.has(x.symbol)); }
    rows = screenSort(rows, SCREEN.sort);
    count.textContent = rows.length + ' / ' + all.length + ' ' + tr('stocks');
    const active = Object.entries(SCREEN.cf).filter(([k, f]) => colOf(k) && filterActive(f));
    chipsBox.replaceChildren(...[...active.map(([k, f]) => h('span', { class: 'chip on xf-chip' }, filterLabel(k, f), h('button', { class: 'chip-x', title: tr('Clear filter'), onclick: () => { delete SCREEN.cf[k]; saveScreen(); draw(); } }, '×'))),
      SCREEN._top ? h('span', { class: 'chip on xf-chip' }, tr('As in Top 10 [filtered]'), h('button', { class: 'chip-x', onclick: () => { SCREEN._top = null; saveScreen(); draw(); } }, '×')) : null,
      active.length || SCREEN._top || SCREEN.qs || SCREEN.qn ? h('a', { href: '#', class: 'small', onclick: e => { e.preventDefault(); Object.assign(SCREEN, SCREEN_DEFAULT(), { sort: SCREEN.sort }); SCREEN._top = null; saveScreen(); App.render(); } }, tr('Clear all filters')) : null].filter(Boolean));
    const head = h('tr', null, h('th', { class: 'fav-col', title: tr('Favorites') }, '★'), ...SCREEN_COLS.filter(c => c[3]).map(([key, label, kind]) => {
      const on = filterActive(SCREEN.cf[key]), sorted = SCREEN.sort.key === key;
      return explainHeader(h('th', { class: 'xf-th' + (on ? ' filtered' : '') }, h('span', { class: 'xf-label' }, tr(label), sorted ? (SCREEN.sort.dir === 1 ? ' ↑' : ' ↓') : ''),
        kind !== 'none' ? h('button', { type: 'button', class: 'xf-btn' + (on ? ' on' : ''), title: tr('Filter and sort'), onclick: e => { e.stopPropagation(); XF.open === key ? closeXf() : openXf(key, e.currentTarget, all, draw); } }, on ? '▼' : '▾') : null), tr(label), SCREEN_HELP[key]);
    }), h('th', null, ''));
    wrap.replaceChildren(rows.length ? h('div', { class: 'tbl-wrap xs-wrap' }, h('table', { class: 'sp-tbl xs-tbl' }, h('thead', null, head),
      h('tbody', null, rows.map(x => h('tr', null, h('td', { class: 'fav-col' }, favStar(x.r, () => { if (SCREEN.cf.fav) draw(); })), ...SCREEN_COLS.filter(c => c[3]).map(c => h('td', { class: 'xs-' + c[0] }, c[3](x))),
        h('td', null, investButton(x.r)))))))
      : h('div', { class: 'empty' }, tr('No stock matches these filters.')));
  };
  draw();
  const favBtn = h('label', { class: 'sc-check' }, h('input', { type: 'checkbox', checked: SCREEN.cf.fav?.values?.length === 1 && SCREEN.cf.fav.values[0] === 'Yes' || null,
    onchange: e => { if (e.currentTarget.checked) SCREEN.cf.fav = { values: ['Yes'] }; else delete SCREEN.cf.fav; saveScreen(); draw(); } }), ' ★ ' + tr('Favorites only'));
  return h('div', null, card('SP500 list', 'Every stock of the report as a table with what the Top 10 cards show: price and live price, the 52-week range with the analyst targets, the recommendation bar, analysts, proximity to the minimum target, upside, score and rating, plus the verdicts of the analysis pages. Every column has an Excel-style filter (▾): pick values, or a condition such as greater than, between, top N or above average; filters combine. Click ☆ to add a favorite.', null, null, 'c12'),
    h('section', { class: 'card sc-bar' }, h('div', { class: 'row' }, searchBox('qn', 'Search by company name', 'scName'), searchBox('qs', 'Search by ticker', 'scTicker'), favBtn, h('span', { class: 'sp' }), count,
      btn(tr('CSV'), 'dl', () => { let rows = applyFilters(all); if (SCREEN._top) { const s = new Set(SCREEN._top); rows = rows.filter(x => s.has(x.symbol)); } exportCsv(screenSort(rows, SCREEN.sort).map(x => x.r), 'SP500_list'); }, 'sm')),
      h('div', { class: 'sc-quick' }, h('small', { class: 'muted' }, tr('Quick filters:')), h('div', { class: 'chips' }, SCREEN_PRESETS.map(preset))), chipsBox),
    card(null, null, wrap, null, 'c12'));
};
const FAV = { open: null };
Views.favorites = () => {
  techLoad(); fundLoad(); ivLoad();
  const fav = favorites(), rows = universe().filter(r => fav[r.symbol]).map(screenRow).sort((a, b) => (fav[b.symbol].at || '').localeCompare(fav[a.symbol].at || ''));
  const heading = card('Favorites', 'The stocks you starred, with today\'s view from every analysis. Click a stock for its card and verdicts; click ★ to remove it. Favorites are kept in this browser.', null, null, 'c12');
  if (!rows.length) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('No favorites yet. Open the SP500 list and click ☆ next to a stock.'), ' ', h('a', { href: '#/screener', onclick: e => { e.preventDefault(); App.go('screener'); } }, tr('Open the SP500 list') + ' →')), null, 'c12'));
  const missing = Object.keys(fav).filter(s => !universe().some(r => r.symbol === s));
  const cols = SCREEN_COLS.filter(c => c[3] && !['range', 'support', 'rating'].includes(c[0]));
  const body = [];
  rows.forEach(x => {
    const f = fav[x.symbol], since = num(f.price) && f.price > 0 && num(x.price) ? x.price / f.price - 1 : null, open = FAV.open === x.symbol;
    body.push(h('tr', { class: 'company-row' + (open ? ' selected' : ''), onclick: () => { FAV.open = open ? null : x.symbol; App.render(); } },
      h('td', { class: 'fav-col' }, favStar(x.r, () => App.render())), ...cols.map(c => h('td', null, c[3](x))),
      h('td', { class: 'notr small' }, f.at ? new Date(f.at).toLocaleDateString(I18N.locale) : '—'), h('td', { class: 'notr ' + plClass(since) }, num(since) ? signedPct(since) : '—')));
    if (open) body.push(h('tr', { class: 'company-open' }, h('td', { colspan: cols.length + 3 }, companyDetail(x.r, x.sector))));
  });
  const head = h('tr', null, h('th', { class: 'fav-col' }, '★'), ...cols.map(c => explainHeader(h('th', null, tr(c[1])), tr(c[1]), SCREEN_HELP[c[0]])), h('th', null, tr('Added')), h('th', null, tr('Since added')));
  return h('div', null, heading, h('div', { class: 'kpis' }, kpi(tr('Favorites'), String(rows.length), tr('stocks on this device'))),
    card(null, null, h('div', null, h('div', { class: 'tbl-wrap' }, h('table', { class: 'sp-tbl sc-tbl2' }, h('thead', null, head), h('tbody', null, body))),
      missing.length ? h('p', { class: 'muted small' }, tr('Not in the current report:') + ' ' + missing.join(', ')) : null), null, 'c12'));
};
