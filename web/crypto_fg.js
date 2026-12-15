'use strict';
/* ================= Crypto Fear & Greed Analysis: Bitcoin after each level of crypto sentiment (crypto_fear_greed.py → data/crypto_fear_greed.json) =================
   Same rules and look as the S&P 500 page (feargreed.js); only the index (alternative.me, since 2018) and the price (BTC/USD) differ.
   Everything here is a historical frequency, and the page says what it means for a decision. */
const CFG = { data: null, loading: false, error: '', detail: false, range: '1y', metric: 'winRate', stocks: null, stocksAsked: false };
const CFG_RANGES = [['1y', '1Y', 1], ['3y', '3Y', 3], ['5y', '5Y', 5], ['all', 'All', 99]];
const CFG_PLAIN = {
  xfear: 'People in crypto are in panic. Many are selling.',
  fear: 'People in crypto are cautious and avoid risk.',
  neutral: 'Neither fear nor greed: the crypto market is balanced.',
  greed: 'People in crypto are optimistic and take more risk.',
  xgreed: 'People in crypto are euphoric. Many buy for fear of missing out.'
};
async function cfgLoad() {
  if (!CFG.loading && !CFG.data) {
    CFG.loading = true;
    try { CFG.data = await runRequest('/api/crypto-fear-greed'); CFG.error = ''; } catch (e) { CFG.error = e.message || 'Crypto Fear & Greed data is unavailable right now.'; }
    CFG.loading = false;
    if (App.route() === 'cfeargreed') App.render();
  }
  if (!CFG.stocksAsked) {     // the stock-market index, only to compare today's mood
    CFG.stocksAsked = true;
    runRequest('/api/fear-greed').then(d => { CFG.stocks = d; if (App.route() === 'cfeargreed') App.render(); }, () => { });
  }
}
const cfgCat = key => (CFG.data?.categories || []).find(c => c.key === key) || { key, label: '—', low: 0, high: 0 };
const cfgCatOf = v => { if (!num(v)) return null; const r = Math.floor(v + .5); return (CFG.data?.categories || []).find(c => r >= c.low && r <= c.high)?.key || null; };
const cfgDay = i => new Date(Date.parse(CFG.data.series.start + 'T00:00:00Z') + i * 864e5).toISOString().slice(0, 10);

/* ---------- what it means: read from the numbers, never from opinion ---------- */
function cfgImpact(category) {
  const smp = CFG.data.sample, lines = [];
  const s = smp.groups[category]['90'].independent, b = smp.baseline['90'].all, m = smp.groups[category]['30'].independent;
  if (!s?.n || !b?.n) return [tr('Impact: there is no past case of this mood yet, so history gives no guidance.')];
  const gap = s.winRate - b.winRate, few = s.n < CFG.data.method.lowSample;
  lines.push(tr('Impact: after moods like today’s, Bitcoin was higher 3 months later in {pct} of cases; on any day it was {base}.').replace('{pct}', fgPct(s.winRate, 0)).replace('{base}', fgPct(b.winRate, 0))
    + ' ' + tr(few ? 'Too few cases to rely on: treat it as a hint, not a rule.' : gap >= .05 ? 'That is better than usual.' : gap <= -.05 ? 'That is weaker than usual.' : 'That is about the same as usual.'));
  if (num(s.avgMdd)) lines.push(tr('On the way, Bitcoin fell {fall} from its peak on average: expect a bumpy ride and size any position so that such a fall is bearable.').replace('{fall}', fgPct(Math.abs(s.avgMdd), 0)));
  if (m?.n && m.n < CFG.data.method.lowSample) lines.push(tr('For one month there are only {n} independent cases.').replace('{n}', m.n));
  return lines;
}

/* ---------- gauge ---------- */
function cfgGauge(value, cat) {
  const R = 80, cx = 100, cy = 96, polar = (v, r = R) => { const a = Math.PI * (1 - v / 100); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const arcs = CFG.data.categories.map(c => {
    const [x0, y0] = polar(c.low === 0 ? 0 : c.low - .5), [x1, y1] = polar(c.high === 100 ? 100 : c.high + .5);
    return `<path d="M${x0.toFixed(1)},${y0.toFixed(1)} A${R},${R} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}" stroke="${FG_COLORS[c.key]}" stroke-width="${c.key === cat ? 18 : 12}" fill="none" opacity="${c.key === cat ? 1 : .55}"/>`;
  }).join('');
  const [nx, ny] = polar(value, R - 22);
  const ticks = [0, 25, 50, 75, 100].map(v => { const [x, y] = polar(v, R + 15); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${v}</text>`; }).join('');
  const el = h('div', { class: 'fg-gauge notr' });
  el.innerHTML = `<svg viewBox="0 0 200 118">${arcs}${ticks}<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--text)" stroke-width="3.5" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="6" fill="var(--text)"/></svg>`
    + `<div class="fg-gauge-v"><b style="color:${FG_COLORS[cat]}">${nf(value, 0)}</b></div>`;
  return el;
}
const cfgScale = current => h('div', { class: 'fg-scale' }, CFG.data.categories.map(c => h('div', { class: c.key === current ? 'on' : '', style: { '--c': FG_COLORS[c.key] } }, h('b', null, tr(c.label)), h('small', { class: 'notr' }, c.low + '–' + c.high))));

/* ---------- what happened next, for today's band ---------- */
function cfgPast(category) {
  const smp = CFG.data.sample;
  return h('div', { class: 'fg-past' }, [['30', 'After 1 month'], ['90', 'After 3 months'], ['365', 'After 1 year']].map(([hz, label]) => {
    const s = smp.groups[category][hz].independent, base = smp.baseline[hz].all;
    if (!s?.n) return h('div', null, h('span', null, tr(label)), h('b', null, '—'), h('p', null, tr('No past case yet.')));
    const few = s.n < CFG.data.method.lowSample, gap = s.winRate - base.winRate;
    const [verdict, cls] = few ? ['Too few cases to rely on', 'warn'] : gap >= .05 ? ['Better than usual', 'positive'] : gap <= -.05 ? ['Weaker than usual', 'negative'] : ['About the same as usual', 'muted'];
    return h('div', null, h('span', null, tr(label)), h('b', { class: 'notr' }, fgPct(s.winRate, 0)),
      h('p', { class: 'notr' }, tr('Bitcoin was higher in {wins} of {n} cases').replace('{wins}', Math.round(s.winRate * s.n)).replace('{n}', s.n)),
      h('p', { class: 'notr muted' }, tr('Typical change: {change}').replace('{change}', fgSigned(s.median))),
      h('p', { class: 'notr muted' }, tr('On any day: {pct}').replace('{pct}', fgPct(base.winRate, 0))),
      h('em', { class: cls }, tr(verdict)));
  }));
}

/* ---------- comparison with the stock market ---------- */
function cfgVsStocks(c) {
  const st = CFG.stocks?.current;
  if (!st) return null;
  const gap = c.value - st.value, stockCat = CFG.stocks.categories.find(x => x.key === st.category)?.label || '';
  const impact = Math.abs(gap) < 10 ? 'Impact: the mood is similar in both markets, so the fear or greed is not specific to crypto.'
    : gap < 0 ? 'Impact: crypto is clearly more fearful than stocks. The fear is mostly about crypto, not about every market.' : 'Impact: crypto is clearly greedier than stocks. The optimism is mostly about crypto, not about every market.';
  const box = (label, v, cat) => h('div', null, h('small', null, tr(label)), h('b', { class: 'notr', style: { color: FG_COLORS[cat] } }, nf(v, 0)), h('span', null, tr(cat === c.category && label === 'Crypto' ? cfgCat(cat).label : (CFG.stocks.categories.find(x => x.key === cat)?.label || ''))));
  return card('Crypto against stocks', 'Today’s mood in both markets, on the same 0–100 scale.', h('div', null, h('div', { class: 'fg-ago' }, box('Crypto', c.value, c.category), box('US stocks (CNN)', st.value, st.category)),
    h('p', { class: 'fg-plain' }, tr(impact))), null, 'c12');
}

/* ---------- chart: Bitcoin (log) over the index; hover shows what followed ---------- */
function cfgChart() {
  const ser = CFG.data.series, n = ser.btc.length, years = CFG_RANGES.find(r => r[0] === CFG.range)[2];
  const start = Math.max(0, n - 1 - Math.round(years * 365.25));
  const W = 1000, L = 58, R = 40, T = 10, P1 = 200, G = 16, P2 = 120, B = 24, H = T + P1 + G + P2 + B, span = (n - 1 - start) || 1;
  const X = i => L + (i - start) / span * (W - L - R);
  const vals = ser.btc.slice(start).filter(num), lo = Math.log(Math.min(...vals)), hi = Math.log(Math.max(...vals)), pad = (hi - lo) * .05 || .01;
  const Y1 = v => T + P1 * (1 - (Math.log(v) - lo + pad) / (hi - lo + 2 * pad)), top2 = T + P1 + G, Y2 = v => top2 + P2 * (1 - v / 100);
  const step = Math.max(1, Math.floor((n - start) / 1400));
  const path = (arr, Y) => { let d = '', pen = false; for (let i = start; i < n; i++) { if ((i - start) % step && i !== n - 1) continue; const v = arr[i]; if (!num(v)) { pen = false; continue; } d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ',' + Y(v).toFixed(1); pen = true; } return d; };
  const bands = CFG.data.categories.map(c => `<rect x="${L}" width="${W - L - R}" y="${Y2(c.high === 100 ? 100 : c.high + .5).toFixed(1)}" height="${(Y2(c.low === 0 ? 0 : c.low - .5) - Y2(c.high === 100 ? 100 : c.high + .5)).toFixed(1)}" style="fill:${FG_COLORS[c.key]}" opacity=".16"/>`).join('');
  const grid = [0, .25, .5, .75, 1].map(k => { const v = Math.exp(lo - pad + k * (hi - lo + 2 * pad)); return `<line x1="${L}" x2="${W - R}" y1="${Y1(v).toFixed(1)}" y2="${Y1(v).toFixed(1)}" style="stroke:var(--line)"/><text x="${L - 6}" y="${(Y1(v) + 4).toFixed(1)}" text-anchor="end">${v >= 1000 ? nf(v / 1000, v >= 10000 ? 0 : 1) + 'k' : nf(v, 0)}</text>`; }).join('')
    + [0, 25, 50, 75, 100].map(v => `<text x="${L - 6}" y="${(Y2(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join('');
  const labels = [start, Math.round((start + n - 1) / 2), n - 1].map((i, k) => `<text x="${X(i).toFixed(1)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === 2 ? 'end' : 'middle'}">${esc(D.fmt(cfgDay(i)))}</text>`).join('');
  const last = n - 1, lastF = ser.fg.map(num).lastIndexOf(true);
  const el = h('div', { class: 'hchart fg-chart notr' });
  el.innerHTML = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}">${bands}${grid}${labels}
    <text x="${W - R + 6}" y="${T + 12}" class="fg-ax">BTC</text><text x="${W - R + 6}" y="${top2 + 12}" class="fg-ax">F&amp;G</text>
    <path d="${path(ser.btc, Y1)}" fill="none" stroke="var(--info)" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="${path(ser.fg, Y2)}" fill="none" stroke="var(--text)" stroke-width="1.1" stroke-linejoin="round" opacity=".85"/>
    ${lastF >= start ? `<circle cx="${X(lastF).toFixed(1)}" cy="${Y2(ser.fg[lastF]).toFixed(1)}" r="5" fill="${FG_COLORS[cfgCatOf(ser.fg[lastF])]}" stroke="var(--text)" stroke-width="1.5"/>` : ''}
    <line class="cx" y1="${T}" y2="${H - B}" stroke="var(--accent)" stroke-opacity=".7" style="display:none"/></svg>`;
  const svg = $('svg', el), cxl = $('.cx', svg);
  tipBind(svg, e => {
    const r = svg.getBoundingClientRect(), i = clamp(Math.round(start + ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * span), start, last), x = X(i);
    cxl.setAttribute('x1', x); cxl.setAttribute('x2', x); cxl.style.display = '';
    const f = ser.fg[i], k = cfgCatOf(f);
    const fw = hz => { const a = ser.btc[i + 1], b = ser.btc[i + 1 + hz]; return num(a) && num(b) ? b / a - 1 : null; };
    return `<b>${esc(D.fmt(cfgDay(i)))}</b>`
      + tipRow('Crypto Fear & Greed', num(f) ? `<span style="color:${FG_COLORS[k]}">${nf(f, 0)} · ${esc(tr(cfgCat(k).label))}</span>` : '—') + tipRow('Bitcoin', num(ser.btc[i]) ? usd(ser.btc[i]) : '—')
      + `<div class="tn">${esc(tr('What followed (Bitcoin, entry at the next close):'))}</div>`
      + CFG.data.horizons.map(hz => { const v = fw(hz); return tipRow(FG_HZ_LABEL[hz], num(v) ? `<span class="${v > 0 ? 'rt-bull' : 'rt-bear'}">${fgSigned(v)}</span>` : esc(tr('not known yet'))); }).join('');
  });
  svg.addEventListener('mouseleave', () => { cxl.style.display = 'none'; });
  return el;
}

/* ---------- detailed analysis: heatmap and comparison table ---------- */
function cfgCellColor(s, base) {
  if (!s?.n || !base?.n) return 'transparent';
  const edge = clamp(CFG.metric === 'winRate' ? (s.winRate - base.winRate) / .12 : base.std ? (s.median - base.median) / base.std / .5 : 0, -1, 1);
  return `color-mix(in srgb,${edge >= 0 ? 'var(--good)' : 'var(--bad)'} ${Math.round(8 + Math.abs(edge) * 42)}%,transparent)`;
}
function cfgHeatmap() {
  const smp = CFG.data.sample, cur = CFG.data.current.category, hzs = CFG.data.horizons, low = n => n < CFG.data.method.lowSample;
  const cell = (s, base, title) => hoverTip(h('td', { class: 'fg-cell' + (s?.n && low(s.n) ? ' low' : ''), style: { background: cfgCellColor(s, base) } },
    h('b', null, s?.n ? (CFG.metric === 'winRate' ? fgPct(s.winRate, 0) : fgSigned(s.median)) : '—'),
    h('small', null, s?.n ? (CFG.metric === 'winRate' ? fgSigned(s.median) : fgPct(s.winRate, 0)) + ' · n ' + s.n : '')), () => fgStatTip(title, s, base));
  const rows = CFG.data.categories.map(c => h('tr', { class: c.key === cur ? 'fg-now' : '' },
    h('th', null, h('span', { class: 'fg-dot', style: { background: FG_COLORS[c.key] } }), h('span', null, tr(c.label)), h('small', { class: 'notr muted' }, ' ' + c.low + '–' + c.high), c.key === cur ? h('span', { class: 'fg-tag' }, tr('Now')) : null),
    hzs.map(hz => cell(smp.groups[c.key][hz].independent, smp.baseline[hz].all, tr(c.label) + ' · ' + tr(FG_HZ_LABEL[hz])))));
  const base = h('tr', { class: 'fg-base' }, h('th', null, tr('Any day (baseline)')), hzs.map(hz => cell(smp.baseline[hz].independent, null, tr('Any day (baseline)') + ' · ' + tr(FG_HZ_LABEL[hz]))));
  return h('div', { class: 'tbl-wrap fg-heat-wrap' }, h('table', { class: 'fg-heat' },
    h('thead', null, h('tr', null, h('th', null, tr('Band')), hzs.map(hz => h('th', null, tr(FG_HZ_LABEL[hz]))))), h('tbody', null, rows, base)));
}
function cfgMethod() {
  const d = CFG.data, s = d.sources, src = x => h('li', null, h('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.name), h('span', { class: 'muted notr' }, ' · ' + x.via + ' · ' + x.from + ' → ' + x.to + ' · ' + nf(x.rows, 0) + ' ' + tr('days')));
  return card('Sources and method', null, h('div', { class: 'fg-method' },
    h('div', null, h('h4', null, tr('Data')), h('ul', null, src(s.fearGreed), src(s.btc)),
      h('p', { class: 'muted small' }, tr('The index is made by alternative.me from volatility, momentum and volume, social media, surveys, Bitcoin dominance and search trends. It exists only since February 2018, so the history is short and covers few full market cycles.'))),
    h('div', null, h('h4', null, tr('How trades are counted')), h('ul', null,
      h('li', null, tr('The value is known at the start of day t, so a signal on day t enters at the Bitcoin close of the next day (no look-ahead).')),
      h('li', null, tr('Exit: the first close on or after entry + 7, 30, 90, 180 or 365 calendar days. Windows that have not ended yet are left out.')),
      h('li', null, tr('Independent trades: inside each band a new signal is taken only after the previous trade has exited, so no two trades share days.')),
      h('li', null, tr('Returns are Bitcoin price changes in US dollars, without fees or taxes; drawdowns use daily closes.')),
      h('li', null, tr('Bands are the same as on the S&P 500 page: 0–24 Extreme Fear, 25–44 Fear, 45–55 Neutral, 56–75 Greed, 76–100 Extreme Greed.')))),
    h('div', null, h('h4', null, tr('Sample in view')), h('p', { class: 'notr' }, d.sample.period.from + ' → ' + d.sample.period.to + ' · ' + nf(d.sample.period.signals, 0) + ' ' + tr('index days')),
      h('p', { class: 'muted small' }, tr('Historical results describe what happened. A band with few independent trades can mislead, and crypto markets change fast. Not investment advice.')))), null, 'c12');
}

Views.cfeargreed = () => {
  cfgLoad();
  if (CFG.error) return card('Crypto Fear & Greed Analysis', null, h('div', { class: 'empty' }, tr(CFG.error)));
  if (!CFG.data) return card('Crypto Fear & Greed Analysis', null, h('div', { class: 'empty' }, tr('Loading the Crypto Fear & Greed history…')));
  const d = CFG.data, c = d.current, cat = cfgCat(c.category);
  const ago = (label, old) => num(old) ? h('div', null, h('small', null, tr(label)), h('b', { class: 'notr', style: { color: FG_COLORS[cfgCatOf(old)] } }, nf(old, 0)), h('span', null, tr(cfgCat(cfgCatOf(old)).label))) : null;
  const now = card('Crypto mood today', '0 = extreme fear, 100 = extreme greed. It measures how investors in cryptocurrencies feel, calculated by alternative.me.', h('div', { class: 'fg-now-box' },
    cfgGauge(c.value, c.category), h('div', { class: 'fg-word', style: { color: FG_COLORS[c.category] } }, tr(cat.label)), h('p', { class: 'fg-plain' }, tr(CFG_PLAIN[c.category])),
    cfgScale(c.category),
    h('p', { class: 'notr' }, tr('In this mood for {days} days in a row.').replace('{days}', c.streak) + ' ' + tr('Bitcoin: {price}, {change} in 30 days.').replace('{price}', usd(c.btc)).replace('{change}', fgSigned(c.btc30d, 0))),
    h('div', { class: 'fg-ago' }, ago('1 week ago', c.weekAgo), ago('1 month ago', c.monthAgo), ago('1 year ago', c.yearAgo)),
    h('small', { class: 'muted notr' }, fgDate(c.date) + ' · ', h('a', { href: d.sources.fearGreed.url, target: '_blank', rel: 'noopener' }, 'alternative.me'))), null, 'c12');
  const past = card('What happened next, in the past', tr('Past moments since 2018 when the mood was “{band}”, like today.').replace('{band}', tr(cat.label)), h('div', null, cfgPast(c.category),
    h('div', { class: 'fg-impact' }, cfgImpact(c.category).map(x => h('p', { class: 'notr' }, x))),
    h('p', { class: 'muted small' }, tr('This is history, not a forecast and not investment advice.'))), null, 'c12');
  const chart = card('Bitcoin and the mood', 'Hover any day to see the index and what Bitcoin did over the next 7, 30, 90, 180 and 365 days. Coloured zones: fear at the bottom, greed at the top.', h('div', null, cfgChart(),
    h('div', { class: 'row fg-legend' }, h('span', null, h('i', { style: { background: 'var(--info)' } }), tr('Bitcoin (log scale)')), h('span', null, h('i', { style: { background: 'var(--text)' } }), tr('Crypto Fear & Greed')))),
    h('div', { class: 'seg' }, CFG_RANGES.map(([k, l]) => h('button', { class: CFG.range === k ? 'on' : '', onclick: () => { CFG.range = k; App.render(); } }, l))), 'c12');
  const toggle = h('div', { class: 'fg-more' }, btn(CFG.detail ? 'Hide the detailed analysis' : 'Show the detailed analysis', CFG.detail ? 'undo' : 'book', () => { CFG.detail = !CFG.detail; App.render(); }, 'sm'));
  const detail = CFG.detail ? h('div', { class: 'grid mt' },
    card('Heatmap', CFG.metric === 'winRate' ? 'Win probability (big) and median return by band and horizon. Green = better than any day, red = worse. Dashed = few cases. Hover a cell for every figure.' : 'Median return (big) and win probability by band and horizon. Green = better than any day, red = worse. Dashed = few cases. Hover a cell for every figure.', cfgHeatmap(),
      h('div', { class: 'seg' }, [['winRate', 'Win probability'], ['median', 'Median return']].map(([k, l]) => h('button', { class: CFG.metric === k ? 'on' : '', onclick: () => { CFG.metric = k; App.render(); } }, tr(l)))), 'c12'),
    cfgMethod()) : null;
  return h('div', { class: 'fg-page' }, h('div', { class: 'grid' }, now, past, cfgVsStocks(c), chart), toggle, detail);
};
