'use strict';
/* ================= Fair value: 12 calculated methods + 5 external sources per stock (valuation.py → data/valuation.json) =================
   Every cell explains itself on hover (formula, inputs, assumptions), says when data was missing or the method does not apply,
   and whether the method suits the company's industry. Poorly suited methods are shown but left out of the median. */
const INTRINSIC = { data: null, loading: false, loaded: false, error: '' };   // kept for older callers; holds the valuation payload
const VAL = { open: null, extra: '' };
const FVC_EMBED = 'https://www.fairvalue-calculator.com/embed/{}.svg';
const ivTickerKey = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
function ivLookup(rows, symbol) {
  if (!rows) return null;
  if (rows[symbol]) return rows[symbol];
  const key = ivTickerKey(symbol);
  return Object.entries(rows).find(([ticker]) => ivTickerKey(ticker) === key)?.[1] || null;
}
function ivLink(label, href, cls = 'iv-link') { return h('a', { class: cls, href, target: '_blank', rel: 'noopener noreferrer' }, label); }
function ivLoad() {
  if (INTRINSIC.loaded || INTRINSIC.loading) return;
  INTRINSIC.loading = true;
  runRequest('/api/valuation').then(data => { INTRINSIC.data = data; INTRINSIC.error = ''; })
    .catch(error => { INTRINSIC.error = error.message || tr('Fair value data is unavailable.'); })
    .finally(() => { INTRINSIC.loading = false; INTRINSIC.loaded = true; if (['intrinsic', 'summary', 'sectors'].includes(App.route())) App.render(); });
}
const valOf = symbol => ivLookup(INTRINSIC.data?.stocks, symbol);
const valPrice = (symbol, fallback) => { const live = LIVE.prices?.[symbol]; return num(live) && live > 0 ? live : fallback; };
/* the median of the usable estimates against the current price, for Verdict and Sectors */
function ivEstimates(stock) {
  const v = valOf(stock.symbol); if (!v) return { n: 0, list: [] };
  const price = valPrice(stock.symbol, v.price || stock.price);
  const list = [...v.methods.filter(m => m.status === 'ok' && m.fit !== 'poor' && !m.superseded).map(m => ({ source: valLabel(m.key), value: m.value })),
    ...v.sources.filter(s => s.status === 'ok' && s.key !== 'analysts').map(s => ({ source: valLabel(s.key), value: s.value }))].sort((a, b) => a.value - b.value);
  return { price, list, n: v.count ?? list.length, median: v.median, confidence: v.confidence || null, upside: v.median && price ? v.median / price - 1 : null };
}
const VAL_INFO = {
  dcf10: ['DCF 10 years (3 scenarios)', 'Ten years of free cash flow per share, after stock-based pay: a typical cash flow margin applied to the revenue of the last 12 months, growth that starts at the measured revenue growth and moves to 2.5%, then a value for all later years. Bear case: half the growth and 1 point higher discount rate. Bull case: one and a half times the growth and 1 point lower rate.'],
  dcf: ['Discounted cash flow', 'What the company is worth today if it keeps producing free cash flow: five years of growth on today\'s free cash flow per share, then a perpetual value, all discounted at the required return.'],
  graham: ['Graham Number', 'Benjamin Graham\'s ceiling for a defensive investor: the price at which P/E × P/B equals 22.5 (P/E 15 × P/B 1.5).'],
  ddm: ['Dividend discount (Gordon)', 'The value of all future dividends, growing at a steady rate, discounted at the required return. Only for companies that pay a dividend.'],
  epv: ['Earnings power value', 'Bruce Greenwald\'s no-growth value: today\'s after-tax operating profit as a perpetuity, plus cash, minus debt. It shows what the business is worth without any growth.'],
  lynch: ['Peter Lynch fair value', 'Peter Lynch\'s rule that a fairly priced stock has a P/E equal to its earnings growth rate (plus its dividend yield).'],
  pe: ['Peer P/E multiple', 'What the company would cost at the median forward P/E of comparable companies (same sector; REITs among REITs).'],
  evEbitda: ['Peer EV/EBITDA multiple', 'What the shares would be worth if the whole business were valued at the median EV/EBITDA of comparable companies, after debt and cash.'],
  residual: ['Residual income (justified P/B)', 'Book value scaled by how much the company earns on it above the required return: P/B = (ROE − g) / (r − g). Suited to banks and insurers.'],
  ps: ['Peer P/S multiple', 'What the company would cost at the median price/sales of comparable companies, applied to its own revenue per share. Useful when profits are small or temporarily low.'],
  pb: ['Peer P/B multiple', 'What the company would cost at the median price/book of comparable companies, applied to its own book value per share. Suited to banks, insurers and industrial companies.'],
  fcfm: ['Peer free cash flow yield', 'Free cash flow per share divided by the median free cash flow yield of comparable companies: the price at which the company would offer the same cash return as its peers.'],
  analysts: ['Analyst target', 'The mean 12-month price target of Wall Street analysts. It is a forecast of the future price, not a fair value, so it is shown for comparison and not counted in the reliable value.'],
  equityRank: ['Equity Rank', 'Blend of 8–15 valuation models recomputed after every market close (equity-rank.com).'],
  zyberno: ['Zyberno', 'Intrinsic value from SEC filings (owner earnings and growth), published monthly under CC BY 4.0; converted here to a per-share figure with implied shares, so approximate.'],
  slate: ['Slate Finch', 'Fair value from a published formula applied to SEC filings, with a likely range (slatefinch.app). The provider withholds a value when its checks fail.'],
  sweet: ['SweetValueLab', 'Median of several models (DCF, multiples, sector-specific models for banks and REITs) from public filings, nightly, CC BY 4.0 (sweetvaluelab.com).'],
  fvc: ['Fair Value Calculator', 'Fair value from multiple models, shown with the provider\'s own badge (fairvalue-calculator.com).']
};
const VAL_CONF = { high: 'High agreement', medium: 'Medium agreement', low: 'Low agreement' };
const VAL_LINKS = { equityRank: 'https://www.equity-rank.com/', zyberno: 'https://zyberno.com/brina-gap/', slate: 'https://www.slatefinch.app/', sweet: 'https://sweetvaluelab.com/stocks', fvc: 'https://www.fairvalue-calculator.com/' };
const valLabel = key => tr((VAL_INFO[key] || [key])[0]);
const VAL_INPUT = { freeCashFlow: 'Free cash flow', shares: 'Shares', fcfPerShare: 'FCF per share', eps: 'EPS', bookValuePerShare: 'Book value per share', annualDividend: 'Annual dividend',
  payoutRatio: 'Payout ratio', operatingProfit: 'Operating profit', cash: 'Cash', debt: 'Debt', growth: 'Growth', dividendYield: 'Dividend yield', forwardEps: 'Forward EPS',
  peerMedianPE: 'Peer median P/E', ebitda: 'EBITDA', peerMedianEvEbitda: 'Peer median EV/EBITDA', roe: 'Return on equity', discountRate: 'Discount rate',
  terminalGrowth: 'Terminal growth', years: 'Years', beta: 'Beta', multiplier: 'Multiplier', dividendGrowth: 'Dividend growth', requiredReturn: 'Required return',
  taxRate: 'Tax rate', fairPE: 'Fair P/E', fcfMargin: 'Typical free cash flow margin', revenue: 'Revenue (12 months)', stockBasedCompensation: 'Stock-based pay',
  measuredGrowth: 'Measured revenue growth a year', impliedGrowth: 'Starting growth the price needs', terminalShare: 'Share of the value from after year 10', riskFree: '10-year Treasury yield' };
const VAL_PCT = new Set(['growth', 'dividendYield', 'roe', 'discountRate', 'terminalGrowth', 'dividendGrowth', 'requiredReturn', 'taxRate', 'payoutRatio', 'fcfMargin', 'measuredGrowth', 'impliedGrowth', 'terminalShare', 'riskFree']);
function valFmt(key, v) {
  if (!num(v)) return '—';
  if (VAL_PCT.has(key)) return nf(v * 100, 1) + '%';
  if (['freeCashFlow', 'operatingProfit', 'cash', 'debt', 'ebitda', 'revenue', 'stockBasedCompensation'].includes(key)) return fundBig(v);
  if (key === 'shares') return nf(v / 1e6, 1) + ' M';
  if (['eps', 'bookValuePerShare', 'annualDividend', 'forwardEps', 'fcfPerShare'].includes(key)) return usd(v);
  return nf(v, 2);
}
const VAL_FIT = { good: ['✓', 'Suited to this industry'], limited: ['⚠', 'Limited fit for this industry'], poor: ['✕', 'Not suited to this industry'] };
/* the full explanation of one cell, as tooltip HTML */
function valTip(m, stock) {
  const [label, about] = VAL_INFO[m.key] || [m.key, ''], rows = [];
  const price = valPrice(stock.symbol, stock.v.price);
  if (m.status === 'ok') {
    rows.push(tipRow('Fair value', '<b>' + esc(usd1(m.value)) + '</b>'));
    if (num(price)) rows.push(tipRow('vs price', esc(signedPct(m.value / price - 1)) + ' (' + esc(usd1(price)) + ')'));
    if (m.low && m.high) rows.push(tipRow('Range', esc(usd1(m.low) + ' – ' + usd1(m.high))));
  } else rows.push(tipRow(m.status === 'na' ? 'Not applicable' : 'Missing data', esc(tr(m.reason || ''))));
  if (m.formula) rows.push(tipRow('Formula', esc(m.formula)));
  Object.entries(m.inputs || {}).forEach(([k, v]) => rows.push(tipRow(VAL_INPUT[k] || k, esc(valFmt(k, v)))));
  Object.entries(m.assumptions || {}).forEach(([k, v]) => rows.push(tipRow(tr(VAL_INPUT[k] || k) + ' (' + tr('assumption') + ')', esc(valFmt(k, v)))));
  if (m.asOf) rows.push(tipRow('Source date', esc(String(m.asOf).slice(0, 10))));
  if (m.note) rows.push(tipRow('Note', esc(tr(m.note))));
  if (m.fit) rows.push(tipRow(VAL_FIT[m.fit][1], esc(m.fitReason ? tr(m.fitReason) : tr('Commonly used for companies like this one.'))));
  if (m.status === 'ok') rows.push(tipRow('In the median', m.fit === 'poor' ? tr('No — not suited to this industry') : m.superseded ? tr('No — counted through the 10-year DCF') : tr('Yes')));
  return tipHtml(label, rows, about);
}
function valCell(m, stock) {
  const price = valPrice(stock.symbol, stock.v.price);
  const body = m.status === 'ok'
    ? [h('b', { class: 'iv-value notr' }, usd1(m.value)), num(price) ? h('small', { class: 'iv-delta notr ' + plClass(m.value / price - 1) }, signedPct(m.value / price - 1)) : null]
    : [h('span', { class: 'iv-state' }, m.status === 'na' ? tr('Not applicable') : tr('No data'))];
  const fit = m.fit ? h('small', { class: 'iv-fit fit-' + m.fit }, VAL_FIT[m.fit][0] + ' ' + tr(m.fit === 'good' ? 'suited' : m.fit === 'limited' ? 'limited fit' : 'not suited')) : null;
  const out = m.status === 'ok' && stock.v?.dropped?.includes(m.key);
  const twin = m.status === 'ok' && m.superseded ? h('small', { class: 'iv-fit' }, tr('Counted in the 10-year DCF')) : null;
  return h('td', { class: 'iv-cell iv-' + m.status + (m.fit === 'poor' ? ' iv-poor' : '') + (out ? ' iv-out' : '') }, hoverTip(h('div', { class: 'has-tip' }, ...body, fit, twin, out ? h('small', { class: 'iv-fit' }, tr('Left out as an outlier')) : null), () => valTip(m, stock)));
}
function valFvcCell(symbol) {
  const url = FVC_EMBED.replace('{}', encodeURIComponent(symbol)), page = 'https://www.fairvalue-calculator.com/stock/' + encodeURIComponent(symbol) + '?utm_source=embed&utm_medium=badge';
  const image = h('img', { class: 'iv-fvc', src: url, alt: tr('Fair Value Calculator per-share estimate for') + ' ' + symbol, loading: 'lazy', referrerpolicy: 'no-referrer' });
  image.addEventListener('error', () => image.replaceWith(h('span', { class: 'iv-state' }, tr('No data'))), { once: true });
  return h('td', { class: 'iv-cell' }, hoverTip(h('div', { class: 'has-tip' }, ivLink(image, page, 'iv-fvc-link')), () => tipHtml(VAL_INFO.fvc[0], [tipRow('Source', 'fairvalue-calculator.com')], VAL_INFO.fvc[1])));
}
function valMedianCell(stock) {
  const v = stock.v, price = valPrice(stock.symbol, v.price);
  if (!v.median) return h('td', null, h('span', { class: 'iv-state' }, tr('No data')));
  const up = num(price) ? v.median / price - 1 : null;
  return h('td', { class: 'iv-cell iv-median' }, hoverTip(h('div', { class: 'has-tip' }, h('b', { class: 'iv-value notr' }, usd1(v.median)), h('small', { class: 'iv-delta notr ' + plClass(up) }, signedPct(up)),
    v.confidence ? h('small', { class: 'iv-conf conf-' + v.confidence }, tr(VAL_CONF[v.confidence])) : null,
    h('small', { class: 'iv-fit notr' }, v.count + ' ' + tr('estimates'))),
    () => tipHtml('Reliable fair value', [tipRow('Reliable value', esc(usd1(v.median))), tipRow('Typical range', num(v.rangeLow) ? esc(usd1(v.rangeLow) + ' – ' + usd1(v.rangeHigh)) : '—'), tipRow('Estimates used', String(v.count) + (v.dropped?.length ? ' · ' + tr('left out') + ' ' + v.dropped.length : '')),
      tipRow('vs price', esc(signedPct(up)))], 'The middle of all estimates, where sources that usually agree with the others count more, and extreme values are left out. Trust it more when the agreement is high.')));
}
function valDetail(stock) {
  const v = stock.v, all = [...v.sources.map(s => ({ ...s, kind: 'source' })), ...v.methods.map(m => ({ ...m, kind: 'method' }))];
  return h('div', { class: 'val-detail' }, all.map(m => {
    const holder = h('div', { class: 'val-item iv-' + m.status });
    holder.innerHTML = valTip(m, stock);
    return holder;
  }));
}
/* the 10-year DCF in plain words: the three scenarios, the growth today's price needs and what that means */
function valExpects(symbols) {
  const rows = symbols.map(sym => {
    const v = valOf(sym), m = v?.methods.find(x => x.key === 'dcf10'); if (!m) return null;
    const stock = { ...(universe().find(x => x.symbol === sym) || { symbol: sym, price: null }), v }, price = valPrice(sym, v.price || stock.price);
    const name = h('td', null, h('b', { class: 'notr' }, sym));
    if (m.status !== 'ok' || m.fit === 'poor') return h('tr', null, name, h('td', { class: 'notr' }, usd1(price)), h('td', { colspan: 5, class: 'muted', style: { whiteSpace: 'normal' } }, tr(m.fit === 'poor' ? m.fitReason : m.reason)));
    const i = m.inputs || {}, pct = x => num(x) ? nf(x * 100, 1) + '%' : '—';
    const needs = num(i.impliedGrowth) ? pct(i.impliedGrowth) : !num(price) ? '—' : price > m.value ? '> 40%' : '< −20%';
    const meaning = !num(price) ? '—' : price < m.low ? tr('Below even the bear case: cheap compared with past cash flows.')
      : price > m.high ? tr('Above the bull case: the price counts on faster growth than the past figures show.')
        : tr('Inside the model\'s range: past cash flows support a price like this one.');
    const cell = x => h('td', { class: 'notr' }, hoverTip(h('div', { class: 'has-tip' }, h('b', null, usd1(x)), num(price) ? h('small', { class: 'iv-delta ' + plClass(x / price - 1) }, signedPct(x / price - 1)) : null), () => valTip(m, stock)));
    return h('tr', null, name, h('td', { class: 'notr' }, usd1(price)), cell(m.low), cell(m.value), cell(m.high),
      h('td', { class: 'notr' }, hoverTip(h('div', { class: 'has-tip' }, h('b', null, needs), h('small', { class: 'iv-fit' }, tr('measured') + ' ' + pct(i.measuredGrowth))), () => valTip(m, stock))),
      h('td', { style: { whiteSpace: 'normal', minWidth: '230px' } }, meaning));
  }).filter(Boolean);
  if (!rows.length) return null;
  return card('What today\'s price expects', 'The 10-year DCF, calculated automatically from each company\'s financial statements (Yahoo Finance) and the current 10-year Treasury yield.', h('div', null,
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'sp-tbl' }, h('thead', null, h('tr', null, ['Stock', 'Price', 'Bear case', 'Base case', 'Bull case', 'Growth the price needs', 'What it means'].map(x => h('th', null, tr(x))))), h('tbody', null, rows))),
    h('div', { class: 'fg-impact mt' }, h('p', null, tr('Impact: a value far below the price does not mean the stock will fall. It means the price relies on growth that the past figures do not show yet, so results that disappoint would hit it harder.')))), null, 'c12');
}
Views.intrinsic = () => {
  ivLoad();
  const heading = card('Fair value', 'For the current Top 10: twelve calculated methods, four external sources and the analysts\' mean target for comparison (plus the Fair Value Calculator badge). Hover any cell to see the formula, the inputs and assumptions, whether data was missing or the method does not apply, and whether the method suits this industry. Methods that do not suit the industry stay visible but are left out of the median. Estimates, not price targets or investment advice.', null, null, 'c12');
  if (INTRINSIC.error && !INTRINSIC.data) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, INTRINSIC.error)));
  if (!INTRINSIC.data) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Loading…'))));
  const picks = topPicks(), selected = picks, top = picks || [];   // the applied list, otherwise the Top of the live filters
  if (!selected) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Correct the active filters before viewing the Top 10.'))));
  const symbols = top.map(r => r.symbol);
  if (VAL.extra && !symbols.includes(VAL.extra)) symbols.push(VAL.extra);
  const D = INTRINSIC.data, srcKeys = D.sources.map(s => s.key).filter(k => k !== 'fvc'), methodKeys = D.methods.map(m => m.key);
  const head = h('thead', null,
    h('tr', { class: 'iv-groups' }, h('th', { rowspan: 2 }, tr('Stock')), h('th', { rowspan: 2 }, tr('Price')), h('th', { colspan: srcKeys.length + 1 }, tr('External sources')),
      h('th', { colspan: methodKeys.length }, tr('Calculated methods')), h('th', { rowspan: 2 }, tr('Reliable value'))),
    h('tr', null, ...srcKeys.map(k => h('th', null, ivLink(valLabel(k), VAL_LINKS[k], 'iv-head-link'))), h('th', null, ivLink(valLabel('fvc'), VAL_LINKS.fvc, 'iv-head-link')),
      ...methodKeys.map(k => h('th', { title: tr(VAL_INFO[k][1]) }, valLabel(k)))));
  const body = symbols.map(sym => {
    const v = valOf(sym), stock = universe().find(x => x.symbol === sym) || { symbol: sym, company: '', price: null }, open = VAL.open === sym;
    if (!v) return h('tr', null, h('td', null, h('b', { class: 'notr' }, sym)), h('td', { colspan: srcKeys.length + methodKeys.length + 3, class: 'muted' }, tr('No fair value data for this stock.')));
    const s = { ...stock, v }, price = valPrice(sym, v.price || stock.price);
    return h('tr', { class: 'company-row' + (open ? ' selected' : ''), onclick: e => { if (e.target.closest('a')) return; VAL.open = open ? null : sym; App.render(); } },
      h('td', null, h('div', { class: 'sym-cell' }, logoEl(sym, 22), h('div', null, h('b', { class: 'notr' }, sym), h('div', { class: 'muted small notr' }, (stock.company || '') + (top.some(r => r.symbol === sym) ? '' : ' · ' + tr('added'))),
        h('div', { class: 'muted small notr' }, v.industry || v.sector || '')))),
      h('td', { class: 'notr' }, h('b', null, usd1(price)), h('small', { class: 'iv-fit' }, num(LIVE.prices?.[sym]) ? tr('Live') : tr('Report price'))),
      ...srcKeys.map(k => valCell(v.sources.find(x => x.key === k) || { key: k, status: 'missing', reason: 'Not covered.' }, s)), valFvcCell(sym),
      ...methodKeys.map(k => valCell(v.methods.find(x => x.key === k), s)), valMedianCell(s));
  });
  const options = universe().map(r => r.symbol).filter(s => valOf(s)).sort();
  const picker = h('div', { class: 'row' }, h('span', { class: 'muted small' }, tr('Analyse another stock:')),
    selectEl([['', '—'], ...options.map(s => [s, s])], VAL.extra, val => { VAL.extra = val; VAL.open = val || VAL.open; App.render(); }, 'sel csel'),
    h('span', { class: 'sp' }), h('span', { class: 'muted small notr' }, tr('Computed') + ' ' + new Date(D.at).toLocaleString(I18N.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })));
  const legend = h('div', { class: 'iv-legend' }, ...Object.entries(VAL_FIT).map(([k, [icon_, text]]) => h('span', { class: 'iv-fit fit-' + k }, icon_ + ' ' + tr(text))),
    h('span', { class: 'iv-state' }, tr('No data') + ' = ' + tr('an input is missing')), h('span', { class: 'iv-state' }, tr('Not applicable') + ' = ' + tr('the method does not apply to this company (for example no dividend)')));
  const openStock = VAL.open && symbols.includes(VAL.open) && valOf(VAL.open) ? VAL.open : null;
  const detail = openStock ? card(openStock + ' · ' + tr('every estimate explained'), tr('The same explanations as on hover, all at once; click the row again to close.'),
    valDetail({ ...(universe().find(x => x.symbol === openStock) || { symbol: openStock }), v: valOf(openStock) }), null, 'c12') : null;
  const expects = valExpects(symbols);
  const rel = Object.entries(D.reliability || {}).map(([k, x]) => ({ k, ...x })).sort((p1, p2) => p2.weight - p1.weight), maxW = Math.max(1, ...rel.map(x => x.weight));
  const trust = rel.length ? card('Which source can you trust?', 'Measured on the whole S&P 500: how far each source usually is from the middle of all the other estimates of the same stock. The closer, the more weight it gets in the reliable fair value.', h('div', null,
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'sp-tbl' }, h('thead', null, h('tr', null, [tr('Source'), tr('Stocks covered'), tr('Usual gap from the others'), tr('Weight in the fair value')].map(x => h('th', null, x)))),
      h('tbody', null, rel.map(x => h('tr', null, h('td', null, valLabel(x.k)), h('td', { class: 'notr' }, x.coverage), h('td', { class: 'notr' }, '±' + nf((Math.exp(x.deviation) - 1) * 100, 0) + '%'),
        h('td', null, h('div', { class: 'pbar', style: { minWidth: '90px' } }, h('i', { style: { width: Math.round(x.weight / maxW * 100) + '%' } })))))))),
    h('div', { class: 'fg-impact mt' }, h('p', null, tr('Impact: the fair value shown is the weighted middle of the estimates, after leaving out extreme ones. Trust it more when the agreement is high. With low agreement, read it as a rough area, not as a price target.')))), null, 'c12') : null;
  const a = D.assumptions;
  const guide = card('Assumptions', null, h('div', null, h('p', { class: 'muted small' }, tr('Required return = risk-free rate') + ' ' + nf(a.riskFree * 100, 1) + '% + beta × ' + nf(a.equityPremium * 100, 1) + '% ' +
    tr('(held between 7% and 13%); terminal growth') + ' ' + nf(a.terminalGrowth * 100, 1) + '%; ' + tr('tax rate') + ' ' + nf(a.taxRate * 100, 0) + '%; ' +
    tr('DCF growth = revenue growth held between 0% and 12% for five years.')),
    h('p', { class: 'muted small' }, tr('10-year DCF: the risk-free rate is the current 10-year Treasury yield') + ' ' + (num(a.riskFreeNow) ? nf(a.riskFreeNow * 100, 1) + '% (' + a.riskFreeDate + ')' : '—') + '. ' +
      tr('Growth is the measured revenue growth (per share when that is lower), held between 0% and 15%. Company data: Yahoo Finance financial statements; beta from one year of daily prices. These are baseline choices, not forecasts.'))), null, 'c12');
  const credits = h('p', { class: 'muted small mt' }, tr('Sources:'), ' ', ivLink('Equity Rank', VAL_LINKS.equityRank), ' · ', ivLink('Zyberno', VAL_LINKS.zyberno), ' (CC BY 4.0) · ',
    ivLink('Slate Finch', VAL_LINKS.slate), ' · ', ivLink('SweetValueLab', VAL_LINKS.sweet), ' (CC BY 4.0) · ', ivLink('Fair Value Calculator', VAL_LINKS.fvc), ' · Yahoo Finance. ',
    D.external?.slate?.notice ? tr('Slate Finch:') + ' ' + D.external.slate.notice + ' ' : '', tr('Not investment advice.'));
  return h('div', null, heading, appliedBanner(), card(null, null, h('div', null, picker, legend, h('div', { class: 'tbl-wrap' }, h('table', { class: 'iv-table' }, head, h('tbody', null, body))),
    openStock ? null : h('p', { class: 'muted small' }, tr('Click a stock to read every estimate explained.'))), null, 'c12'), detail, expects, trust, guide, credits);
};
