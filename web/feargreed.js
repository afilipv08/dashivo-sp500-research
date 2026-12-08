'use strict';
/* ================= Fear & Greed Analysis: S&P 500 after each sentiment band, computed at build time (fear_greed.py → data/fear_greed.json) =================
   Everything on this page is a historical frequency. The simulator reads the same frequencies for today's band and labels them as estimates. */
const FG = { data: null, loading: false, error: '', sample: 'long', vol: 'rv', mode: 'independent', metric: 'winRate', horizon: '90', range: 'all', whatIf: null, detail: false };
ICONS.gauge = '<path d="M3.5 17a8.5 8.5 0 0117 0"/><path d="M12 17l4-6"/><circle cx="12" cy="17" r="1.3"/>';
const FG_COLORS = { xfear: 'var(--bad)', fear: 'var(--warn)', neutral: '#9aa0a6', greed: 'color-mix(in srgb,var(--good) 65%,#9aa0a6)', xgreed: 'var(--good)' };
const FG_RANGES = [['1y', '1Y', 1], ['3y', '3Y', 3], ['5y', '5Y', 5], ['10y', '10Y', 10], ['25y', '25Y', 25], ['50y', '50Y', 50], ['all', 'All', 999]];
const FG_HZ_LABEL = { 7: '7 days', 30: '30 days', 90: '90 days', 180: '180 days', 365: '365 days' };
async function fgLoad() {
  if (FG.loading || FG.data) return;
  FG.loading = true;
  try { FG.data = await runRequest('/api/fear-greed'); FG.error = ''; } catch (e) { FG.error = e.message || 'Fear & Greed data is unavailable right now.'; }
  FG.loading = false;
  if (App.route() === 'feargreed') App.render();
}
const fgCat = key => (FG.data?.categories || []).find(c => c.key === key) || { key, label: '—', low: 0, high: 0 };
const fgCatOf = v => { if (!num(v)) return null; const r = Math.floor(v + .5); return (FG.data?.categories || []).find(c => r >= c.low && r <= c.high)?.key || null; };
const fgSample = () => FG.data.samples[FG.sample] || FG.data.samples.full;
const fgCur = () => fgSample().current || FG.data.current;      // the band of today on the same scale as the sample
/* dates are shipped as a start date plus day gaps (smaller file); decoded once */
function fgTimes() {
  if (FG._times) return FG._times;
  const ser = FG.data.series, t0 = Date.parse(ser.start + 'T00:00:00Z'), times = new Array(ser.gaps.length);
  let t = t0; ser.gaps.forEach((g, i) => { t += g * 864e5; times[i] = t; });
  return FG._times = times;
}
const fgIso = t => new Date(t).toISOString().slice(0, 10);
const fgPct = (v, d = 1) => num(v) ? nf(v * 100, d) + '%' : '—';
const fgSigned = (v, d = 1) => num(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v) * 100, d) + '%' : '—';
const fgRR = v => v === 'inf' ? '∞' : num(v) ? nf(v, 2) + '×' : '—';
const fgDate = s => s ? D.fmt(s) : '—';
const fgLow = n => n < (FG.data?.method?.lowSample || 10);

/* ---------- explanations (hover on every figure) ---------- */
const FG_HELP = {
  'Win probability': ['Share of historical trades in this band that ended with the S&P 500 higher than at entry.', 'wins ÷ trades; in brackets the 95% Wilson confidence interval: with few trades the true value can be anywhere in that range.'],
  'Mean return': ['Average S&P 500 price change over the horizon.', 'sum of returns ÷ trades. A few big moves pull it; compare it with the median.'],
  'Median return': ['The middle trade: half did better, half did worse.', 'Robust to outliers; used as the neutral scenario.'],
  'Best / worst': ['The largest gain and the largest loss of a single trade in the sample.', 'Extremes of the historical distribution, not limits for the future.'],
  'Risk (σ)': ['Standard deviation of the returns: how widely outcomes spread.', 'Sample standard deviation of the trade returns over this horizon.'],
  'Avg max drawdown': ['The average worst fall from a peak while the trade was held (close to close).', 'For each trade: min(close ÷ highest close so far − 1) between entry and exit; then the average.'],
  'Worst drawdown': ['The deepest fall from a peak that any single trade went through before its exit.', 'Minimum of the per-trade drawdowns.'],
  'Trades': ['Independent trades: a band takes a new signal only after its previous trade has exited, so windows never overlap. In brackets: every day, overlapping.', 'Below 10 independent trades the numbers are flagged as low sample.'],
  'Reward/Risk': ['How much the winning trades earned against how much the losing trades lost, weighted by how often each happened.', '(P(up) × average gain) ÷ (P(down) × average loss). Above 1 = the historical gains outweighed the losses; ∞ = no losing trade in the sample.'],
  'Opportunity score': ['0–100. 50 = history shows no edge over buying on any day; above 55 favorable, above 70 strong; below 45 unfavorable.', 'Per horizon: 40% win-probability edge (±20 pp → 0/100), 40% median-return edge (±1 σ of any-day returns → 0/100), 20% drawdown edge; shrunk toward 50 by n ÷ (n + 10). Weighted 7d 10%, 30d 20%, 90d 25%, 180d 25%, 365d 20%; horizons with fewer than 3 trades are skipped.'],
  'Pessimistic': ['10th percentile: only 1 in 10 historical trades did worse.', 'Empirical 10th percentile of the trade returns.'],
  'Neutral': ['Median: the typical historical outcome.', 'Empirical 50th percentile.'],
  'Optimistic': ['90th percentile: only 1 in 10 historical trades did better.', 'Empirical 90th percentile.']
};
const fgTip = (label, extra) => () => { const f = FG_HELP[label]; return f ? tipHtml(label, [tipRow('Formula', esc(tr(f[1])))].concat(extra || []), f[0]) : null; };
const fgHead = (label, cls) => hoverTip(h('th', { class: (cls || '') + ' th-help' }, label), fgTip(label));

/* ---------- gauge ---------- */
function fgGauge(value, cat) {
  const R = 80, cx = 100, cy = 96, polar = (v, r = R) => { const a = Math.PI * (1 - v / 100); return [cx + r * Math.cos(a), cy - r * Math.sin(a)]; };
  const arcs = (FG.data.categories).map(c => {
    const [x0, y0] = polar(c.low === 0 ? 0 : c.low - .5), [x1, y1] = polar(c.high === 100 ? 100 : c.high + .5);
    return `<path d="M${x0.toFixed(1)},${y0.toFixed(1)} A${R},${R} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}" stroke="${FG_COLORS[c.key]}" stroke-width="${c.key === cat ? 18 : 12}" fill="none" opacity="${c.key === cat ? 1 : .55}"/>`;
  }).join('');
  const [nx, ny] = polar(value, R - 22);
  const ticks = [0, 25, 50, 75, 100].map(v => { const [x, y] = polar(v, R + 15); return `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${v}</text>`; }).join('');
  const el = h('div', { class: 'fg-gauge notr' });
  el.innerHTML = `<svg viewBox="0 0 200 118">${arcs}${ticks}<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="var(--text)" stroke-width="3.5" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="6" fill="var(--text)"/></svg>`
    + `<div class="fg-gauge-v"><b style="color:${FG_COLORS[cat]}">${nf(value, 0)}</b></div>`;
  tipBind(el, e => {
    const r = el.querySelector('svg').getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 200 - cx, y = cy - (e.clientY - r.top) / r.height * 118;
    if (y < -8) return '';
    const v = clamp(100 - Math.atan2(y, x) / Math.PI * 100, 0, 100), c = fgCat(fgCatOf(v));
    return tipHtml(c.label + ' · ' + c.low + '–' + c.high, [tipRow('Days in this band', nf(FG.data.samples.full.counts[c.key], 0))]);
  });
  return el;
}

/* ---------- history chart: S&P 500 (log), Fear & Greed (bands) and VIX on one time axis; hover shows what followed ---------- */
function fgForward(i, ser, times) {
  const out = {};
  const e = i + 1;   // the index is published after the close: entry at the next trading close
  for (const hz of FG.data.horizons) {
    if (e >= times.length || !num(ser.spx[e])) { out[hz] = null; continue; }
    const target = times[e] + hz * 864e5;
    let lo = e, hi = times.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] < target) lo = m + 1; else hi = m; }
    out[hz] = lo < times.length && num(ser.spx[lo]) ? ser.spx[lo] / ser.spx[e] - 1 : null;
  }
  return out;
}
function fgChart() {
  const ser = FG.data.series, times = fgTimes(), n = times.length;
  const years = FG_RANGES.find(r => r[0] === FG.range)[2], cut = times[n - 1] - years * 365.25 * 864e5;
  let start = 0; while (start < n - 1 && times[start] < cut) start++;
  const idx = []; for (let i = start; i < n; i++) idx.push(i);
  const W = 1000, L = 58, R = 52, T = 10, P1 = 190, G = 16, P2 = 120, P3 = 70, B = 24, H = T + P1 + G + P2 + G + P3 + B;
  const t0 = times[start], t1 = times[n - 1], X = t => L + (t - t0) / ((t1 - t0) || 1) * (W - L - R);
  const spxVals = idx.map(i => ser.spx[i]).filter(num), lo = Math.log(Math.min(...spxVals)), hi = Math.log(Math.max(...spxVals)), pad = (hi - lo) * .05 || .01;
  const Y1 = v => T + P1 * (1 - (Math.log(v) - lo + pad) / (hi - lo + 2 * pad));
  const top2 = T + P1 + G, Y2 = v => top2 + P2 * (1 - v / 100);
  const vixVals = idx.flatMap(i => [ser.vix[i], ser.rv[i]]).filter(num), vmax = Math.min(90, Math.max(40, ...vixVals)), top3 = top2 + P2 + G, Y3 = v => top3 + P3 * (1 - v / vmax);
  const step = Math.max(1, Math.floor(idx.length / 1400));
  const path = (key, Y) => { let d = '', pen = false; idx.forEach((i, k) => { if (k % step && k !== idx.length - 1) return; const v = ser[key][i]; if (!num(v)) { pen = false; return; } d += (pen ? 'L' : 'M') + X(times[i]).toFixed(1) + ',' + Y(v).toFixed(1); pen = true; }); return d; };
  const bands = FG.data.categories.map(c => `<rect x="${L}" width="${W - L - R}" y="${Y2(c.high === 100 ? 100 : c.high + .5).toFixed(1)}" height="${(Y2(c.low === 0 ? 0 : c.low - .5) - Y2(c.high === 100 ? 100 : c.high + .5)).toFixed(1)}" fill="${FG_COLORS[c.key]}" opacity=".13"/>`).join('');
  const grid = [0, .25, .5, .75, 1].map(k => { const v = Math.exp(lo - pad + k * (hi - lo + 2 * pad)); return `<line x1="${L}" x2="${W - R}" y1="${Y1(v).toFixed(1)}" y2="${Y1(v).toFixed(1)}" style="stroke:var(--line)"/><text x="${L - 6}" y="${(Y1(v) + 4).toFixed(1)}" text-anchor="end">${nf(v, 0)}</text>`; }).join('')
    + [0, 25, 50, 75, 100].map(v => `<text x="${L - 6}" y="${(Y2(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join('')
    + [0, 20, 40].filter(v => v <= vmax).map(v => `<line x1="${L}" x2="${W - R}" y1="${Y3(v).toFixed(1)}" y2="${Y3(v).toFixed(1)}" style="stroke:var(--line)"/><text x="${L - 6}" y="${(Y3(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join('');
  const yearsTicks = []; for (let y = new Date(t0).getUTCFullYear() + 1; y <= new Date(t1).getUTCFullYear(); y++) yearsTicks.push(Date.UTC(y, 0, 1));
  const every = Math.max(1, Math.ceil(yearsTicks.length / 12)), yStep = every <= 1 ? 1 : every <= 2 ? 2 : every <= 5 ? 5 : 10;
  const xt = yearsTicks.filter(t => new Date(t).getUTCFullYear() % yStep === 0).map(t => `<line x1="${X(t).toFixed(1)}" x2="${X(t).toFixed(1)}" y1="${T}" y2="${H - B}" style="stroke:var(--line)" stroke-dasharray="2 4"/><text x="${X(t).toFixed(1)}" y="${H - 6}" text-anchor="middle">${new Date(t).getUTCFullYear()}</text>`).join('');
  const last = n - 1;
  const el = h('div', { class: 'hchart fg-chart notr' });
  el.innerHTML = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}">${bands}${grid}${xt}
    <text x="${W - R + 6}" y="${T + 12}" class="fg-ax">S&amp;P 500</text><text x="${W - R + 6}" y="${top2 + 12}" class="fg-ax">F&amp;G</text><text x="${W - R + 6}" y="${top3 + 12}" class="fg-ax">Vol</text>
    <path d="${path('spx', Y1)}" fill="none" stroke="var(--info)" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="${path('rec', Y2)}" fill="none" stroke="var(--accent)" stroke-width="1" stroke-linejoin="round" opacity=".75"/>
    <path d="${path('fg', Y2)}" fill="none" stroke="var(--text)" stroke-width="1.1" stroke-linejoin="round" opacity=".85"/>
    <path d="${path('rv', Y3)}" fill="none" stroke="var(--violet)" stroke-width="1" stroke-linejoin="round" opacity=".45"/>
    <path d="${path('vix', Y3)}" fill="none" stroke="var(--violet)" stroke-width="1.2" stroke-linejoin="round"/>
    ${num(ser.fg[last]) ? `<circle cx="${X(times[last]).toFixed(1)}" cy="${Y2(ser.fg[last]).toFixed(1)}" r="5" fill="${FG_COLORS[fgCatOf(ser.fg[last])]}" stroke="var(--text)" stroke-width="1.5"/>` : ''}
    <line class="cx" y1="${T}" y2="${H - B}" stroke="var(--accent)" stroke-opacity=".7" style="display:none"/>
    <circle class="d1" r="4" fill="var(--info)" style="display:none"/><circle class="d2" r="4" fill="var(--text)" style="display:none"/><circle class="d3" r="3.5" fill="var(--violet)" style="display:none"/></svg>`;
  const svg = $('svg', el), cxl = $('.cx', svg), d1 = $('.d1', svg), d2 = $('.d2', svg), d3 = $('.d3', svg);
  const dot = (d, x, y) => { if (num(y)) { d.setAttribute('cx', x); d.setAttribute('cy', y); d.style.display = ''; } else d.style.display = 'none'; };
  tipBind(svg, e => {
    const r = svg.getBoundingClientRect(), t = t0 + ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (t1 - t0);
    let a = start, b = n - 1; while (a < b) { const m = (a + b) >> 1; if (times[m] < t) a = m + 1; else b = m; }
    const i = a > start && Math.abs(times[a - 1] - t) < Math.abs(times[a] - t) ? a - 1 : a, x = X(times[i]);
    cxl.setAttribute('x1', x); cxl.setAttribute('x2', x); cxl.style.display = '';
    const f = ser.fg[i], rc = ser.rec[i], s = ser.spx[i], v = ser.vix[i], rv = ser.rv[i];
    dot(d1, x, num(s) ? Y1(s) : null); dot(d2, x, num(f) ? Y2(f) : num(rc) ? Y2(rc) : null); dot(d3, x, num(v) ? Y3(v) : num(rv) ? Y3(rv) : null);
    const c = fgCatOf(f), c2 = fgCatOf(rc), fw = fgForward(i, ser, times);
    const band = (val, k) => num(val) ? `<span style="color:${FG_COLORS[k]}">${nf(val, 0)} · ${esc(tr(fgCat(k).label))}</span>` : '—';
    return `<b>${esc(D.fmt(fgIso(times[i])))}</b>`
      + tipRow('Fear & Greed (CNN)', num(f) ? band(f, c) : esc(tr('not published before 2011')))
      + tipRow('Dashivo reconstruction', band(rc, c2))
      + tipRow('S&P 500', nf(s, 2)) + tipRow('VIX', num(v) ? nf(v, 1) : esc(tr('starts in 1990'))) + tipRow('Realized volatility, 30 days', num(rv) ? nf(rv, 1) + '%' : '—')
      + `<div class="tn">${esc(tr('What followed (S&P 500, entry at the next close):'))}</div>`
      + FG.data.horizons.map(hz => tipRow(FG_HZ_LABEL[hz], num(fw[hz]) ? `<span class="${fw[hz] > 0 ? 'rt-bull' : 'rt-bear'}">${fgSigned(fw[hz])}</span>` : esc(tr('not known yet')))).join('');
  });
  svg.addEventListener('mouseleave', () => { cxl.style.display = 'none'; [d1, d2, d3].forEach(d => d.style.display = 'none'); });
  return el;
}

/* ---------- heatmap: band × horizon ---------- */
function fgCellColor(s, base) {
  if (!s?.n || !base?.n) return 'transparent';
  let edge;
  if (FG.metric === 'winRate') edge = (s.winRate - base.winRate) / .12;
  else edge = base.std ? (s.median - base.median) / base.std / .5 : 0;
  edge = clamp(edge, -1, 1);
  return `color-mix(in srgb,${edge >= 0 ? 'var(--good)' : 'var(--bad)'} ${Math.round(8 + Math.abs(edge) * 42)}%,transparent)`;
}
function fgStatTip(title, s, base) {
  if (!s?.n) return tipHtml(title, [], 'No completed trade in this band and horizon yet.');
  const rows = [tipRow('Trades', nf(s.n, 0)), tipRow('Win probability', fgPct(s.winRate) + ' [' + fgPct(s.winLo, 0) + '–' + fgPct(s.winHi, 0) + ']'),
    tipRow('Mean return', fgSigned(s.mean)), tipRow('Median return', fgSigned(s.median)), tipRow('Best / worst', fgSigned(s.max) + ' / ' + fgSigned(s.min)),
    tipRow('Risk (σ)', fgPct(s.std)), tipRow('Avg max drawdown', fgSigned(s.avgMdd)), tipRow('Worst drawdown', fgSigned(s.worstMdd)), tipRow('First / last signal', s.from + ' → ' + s.to)];
  if (base?.n) rows.push(tipRow('Any day: win · median', fgPct(base.winRate) + ' · ' + fgSigned(base.median)));
  return tipHtml(title, rows, fgLow(s.n) ? 'Low sample: fewer than 10 independent trades, treat as anecdotal.' : null);
}
function fgHeatmap() {
  const smp = fgSample(), cur = fgCur().category, hzs = FG.data.horizons;
  const baseOf = hz => smp.baseline[hz].all;
  const cell = (s, base, title) => hoverTip(h('td', { class: 'fg-cell' + (s?.n && fgLow(s.n) ? ' low' : ''), style: { background: fgCellColor(s, base) } },
    h('b', null, s?.n ? (FG.metric === 'winRate' ? fgPct(s.winRate, 0) : fgSigned(s.median)) : '—'),
    h('small', null, s?.n ? (FG.metric === 'winRate' ? fgSigned(s.median) : fgPct(s.winRate, 0)) + ' · n ' + s.n : '')), () => fgStatTip(title, s, base));
  const rows = FG.data.categories.map(c => h('tr', { class: c.key === cur ? 'fg-now' : '' },
    h('th', null, h('span', { class: 'fg-dot', style: { background: FG_COLORS[c.key] } }), h('span', null, c.label), h('small', { class: 'notr muted' }, ' ' + c.low + '–' + c.high), c.key === cur ? h('span', { class: 'fg-tag' }, 'Now') : null),
    hzs.map(hz => cell(smp.groups[c.key][hz][FG.mode], baseOf(hz), c.label + ' · ' + FG_HZ_LABEL[hz]))));
  const baseRow = h('tr', { class: 'fg-base' }, h('th', null, 'Any day (baseline)'), hzs.map(hz => cell(smp.baseline[hz][FG.mode], null, tr('Any day (baseline)') + ' · ' + tr(FG_HZ_LABEL[hz]))));
  return h('div', { class: 'tbl-wrap fg-heat-wrap' }, h('table', { class: 'fg-heat' },
    h('thead', null, h('tr', null, h('th', null, 'Band'), hzs.map(hz => h('th', null, FG_HZ_LABEL[hz])))), h('tbody', null, rows, baseRow)));
}

/* ---------- comparison table for one horizon ---------- */
function fgTable() {
  const smp = fgSample(), hz = FG.horizon, cur = fgCur().category;
  const row = (label, key, s, a, cls) => h('tr', { class: cls || '' },
    h('td', null, key ? h('span', { class: 'fg-dot', style: { background: FG_COLORS[key] } }) : null, h('b', null, label), key === cur ? h('span', { class: 'fg-tag' }, 'Now') : null),
    h('td', { class: 'notr' }, s.n ? nf(s.n, 0) : '0', h('small', { class: 'muted' }, ' (' + nf(a.n || 0, 0) + ')'), s.n && fgLow(s.n) ? h('span', { class: 'fg-low' }, 'low') : null),
    h('td', { class: 'notr' }, s.n ? h('span', null, h('b', null, fgPct(s.winRate)), h('small', { class: 'muted' }, ' [' + fgPct(s.winLo, 0) + '–' + fgPct(s.winHi, 0) + ']')) : '—'),
    h('td', { class: 'notr ' + plClass(s.mean) }, fgSigned(s.mean)), h('td', { class: 'notr ' + plClass(s.median) }, fgSigned(s.median)),
    h('td', { class: 'notr positive' }, fgSigned(s.max)), h('td', { class: 'notr ' + plClass(s.min) }, fgSigned(s.min)),
    h('td', { class: 'notr' }, fgPct(s.std)), h('td', { class: 'notr negative' }, fgSigned(s.avgMdd)), h('td', { class: 'notr negative' }, fgSigned(s.worstMdd)),
    h('td', { class: 'notr small muted' }, s.n ? s.from + ' → ' + s.to : '—'));
  return h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl fg-tbl' },
    h('thead', null, h('tr', null, h('th', null, 'Band'), fgHead('Trades'), fgHead('Win probability'), fgHead('Mean return'), fgHead('Median return'), hoverTip(h('th', { class: 'th-help' }, 'Max gain'), fgTip('Best / worst')), hoverTip(h('th', { class: 'th-help' }, 'Max loss'), fgTip('Best / worst')),
      fgHead('Risk (σ)'), fgHead('Avg max drawdown'), fgHead('Worst drawdown'), h('th', null, 'Signals'))),
    h('tbody', null, FG.data.categories.map(c => row(c.label, c.key, smp.groups[c.key][hz][FG.mode], smp.groups[c.key][hz].all, c.key === cur ? 'fg-now' : '')),
      row('Any day (baseline)', null, smp.baseline[hz][FG.mode], smp.baseline[hz].all, 'fg-base'))));
}

/* ---------- simulator ---------- */
function fgScoreBlock(opp) {
  const s = opp.score, color = s == null ? 'var(--muted)' : s >= 55 ? 'var(--good)' : s >= 45 ? 'var(--warn)' : 'var(--bad)';
  const parts = Object.entries(opp.horizons).map(([hz, p]) => p ? tipRow(FG_HZ_LABEL[hz], `${nf(p.score, 1)} <small>(${tr('win')} ${nf(p.win, 0)} · ${tr('return')} ${nf(p.ret, 0)} · ${tr('risk')} ${nf(p.risk, 0)} · n ${p.n})</small>`) : tipRow(FG_HZ_LABEL[hz], esc(tr('skipped: fewer than 3 trades')))).join('');
  return hoverTip(h('div', { class: 'fg-score' }, ring(s ?? 0, color, s == null ? '—' : nf(s, 0)), h('div', null, h('b', { style: { color } }, opp.label), h('small', { class: 'muted' }, 'Opportunity score, 0–100'))),
    () => tipHtml('Opportunity score', [parts, tipRow('Formula', esc(tr(FG_HELP['Opportunity score'][1])))], FG_HELP['Opportunity score'][0]));
}
function fgSimulator() {
  const cur = fgCur(), value = FG.whatIf ?? cur.value, catKey = fgCatOf(value) || cur.category, cat = fgCat(catKey), smp = fgSample();
  const sim = smp.simulator[catKey], opp = smp.opportunity[catKey], isNow = FG.whatIf == null || fgCatOf(FG.whatIf) === cur.category && Math.round(FG.whatIf) === Math.round(cur.value);
  const slider = h('input', { type: 'range', min: 0, max: 100, step: 1, class: 'fg-slider', 'aria-label': 'Index value to simulate' }); slider.value = Math.round(value);
  slider.addEventListener('input', () => { FG.whatIf = +slider.value; App.render(); requestAnimationFrame(() => $('.fg-slider')?.focus()); });
  const cols = FG.data.horizons.map(String);
  const r = (label, fn, cls, help) => h('tr', null, help ? hoverTip(h('th', { class: 'th-help' }, label), fgTip(help)) : h('th', null, label), cols.map(hz => { const x = sim[hz]; return h('td', { class: 'notr ' + (cls ? cls(x) : '') }, x?.n ? fn(x) : '—'); }));
  const table = h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl fg-sim' },
    h('thead', null, h('tr', null, h('th', null, 'Horizon'), cols.map(hz => h('th', null, FG_HZ_LABEL[hz], sim[hz]?.lowSample ? h('span', { class: 'fg-low' }, 'low') : null)))),
    h('tbody', null,
      r('Probability of a rise', x => h('span', null, h('b', null, fgPct(x.pUp)), h('small', { class: 'muted' }, ' [' + fgPct(x.pUpLo, 0) + '–' + fgPct(x.pUpHi, 0) + ']')), null, 'Win probability'),
      r('Probability of a fall', x => fgPct(x.pDown)),
      r('Expected return (median)', x => fgSigned(x.expMedian), x => plClass(x?.expMedian), 'Median return'),
      r('Expected return (mean)', x => fgSigned(x.expMean), x => plClass(x?.expMean), 'Mean return'),
      r('Pessimistic scenario', x => fgSigned(x.pessimistic), x => plClass(x?.pessimistic), 'Pessimistic'),
      r('Neutral scenario', x => fgSigned(x.neutral), x => plClass(x?.neutral), 'Neutral'),
      r('Optimistic scenario', x => fgSigned(x.optimistic), x => plClass(x?.optimistic), 'Optimistic'),
      r('Reward/Risk', x => fgRR(x.rewardRisk), null, 'Reward/Risk'),
      r('Avg max drawdown', x => fgSigned(x.avgMdd), () => 'negative', 'Avg max drawdown'),
      r('Trades behind it', x => nf(x.n, 0), null, 'Trades'),
      r('Any day: probability of a rise', x => fgPct(x.basePUp), null),
      r('Any day: median return', x => fgSigned(x.baseMedian), null))));
  const similar = isNow && FG.sample !== 'long' ? fgSimilar() : null;
  return card('Investment Opportunity Simulator', 'Estimates for today, read from the historical trades of the band. Not a forecast: the future can differ from every past case.', h('div', null,
    h('div', { class: 'fg-sim-head' },
      h('div', { class: 'fg-sim-pick' }, h('div', { class: 'row' }, h('b', null, isNow ? 'Today' : 'What if'), h('span', { class: 'notr fg-big', style: { color: FG_COLORS[catKey] } }, nf(value, 0)), h('span', { class: 'fg-chip', style: { '--c': FG_COLORS[catKey] } }, cat.label),
        !isNow ? btn('Back to today', 'undo', () => { FG.whatIf = null; App.render(); }, 'sm') : null), slider,
        h('small', { class: 'muted' }, 'Move the slider to see the estimates of another band.')),
      fgScoreBlock(opp)),
    table, similar), null, 'c12 mt');
}
function fgSimilar() {
  const s = FG.data.similar, cols = FG.data.horizons.map(String);
  return h('div', { class: 'fg-similar' }, h('b', null, 'Cross-check: readings close to today'), h('small', { class: 'muted notr' }, ' ' + nf(s.value - s.band, 0) + '–' + nf(s.value + s.band, 0) + ' · ' + s.signals + ' ' + tr('days')),
    h('div', { class: 'fg-sim-mini' }, cols.map(hz => { const x = s.simulator[hz]; return hoverTip(h('div', null, h('small', null, FG_HZ_LABEL[hz]), h('b', { class: 'notr' }, x?.n ? fgPct(x.pUp, 0) : '—'), h('span', { class: 'notr ' + plClass(x?.expMedian) }, x?.n ? fgSigned(x.expMedian) : '')),
      () => fgStatTip(tr('Readings within ±5 points') + ' · ' + tr(FG_HZ_LABEL[hz]), s.stats[hz]?.independent, fgSample().baseline[hz].all)); })));
}

/* ---------- volatility regimes: VIX since 1990 or realized volatility since 1928 ---------- */
function fgVix() {
  const isRv = FG.vol === 'rv', v = isRv ? FG.data.rvRegimes : FG.data.vixRegimes, buckets = isRv ? FG.data.rvBuckets : FG.data.vixBuckets;
  const cur = isRv ? v.current?.bucket : FG.data.current.vix.bucket, hzs = FG.data.horizons.map(String), metric = FG.metric;
  return h('div', { class: 'tbl-wrap fg-heat-wrap' }, h('table', { class: 'fg-heat' },
    h('thead', null, h('tr', null, h('th', null, isRv ? 'Realized volatility' : 'VIX regime'), hzs.map(hz => h('th', null, FG_HZ_LABEL[hz])))),
    h('tbody', null, buckets.map(b => h('tr', { class: b.key === cur ? 'fg-now' : '' }, h('th', { class: 'notr' }, b.label, b.key === cur ? h('span', { class: 'fg-tag' }, tr('Now')) : null),
      hzs.map(hz => { const s = v.groups[b.key][hz][FG.mode], base = v.baseline[hz].all;
        return hoverTip(h('td', { class: 'fg-cell' + (s?.n && fgLow(s.n) ? ' low' : ''), style: { background: fgCellColor(s, base) } }, h('b', null, s?.n ? (metric === 'winRate' ? fgPct(s.winRate, 0) : fgSigned(s.median)) : '—'), h('small', null, s?.n ? 'n ' + s.n : '')), () => fgStatTip(b.label + ' · ' + tr(FG_HZ_LABEL[hz]), s, base)); }))))));
}

/* ---------- long-history reconstruction: components, today's readings, agreement with CNN ---------- */
function fgReconstruction() {
  const r = FG.data.reconstruction, v = r.validation || {}, cur = r.current, cat = fgCat(cur.category);
  const vrow = (label, x) => x ? h('tr', null, h('td', null, label), h('td', { class: 'notr' }, x.from + ' → ' + x.to), h('td', { class: 'notr' }, nf(x.days, 0)),
    h('td', { class: 'notr' }, nf(x.corr, 2)), h('td', { class: 'notr' }, nf(x.mae, 1)), h('td', { class: 'notr' }, fgPct(x.sameBand, 0)), h('td', { class: 'notr' }, fgPct(x.nearBand, 0))) : null;
  return card('Long history: Dashivo reconstruction', 'CNN publishes the index only since 2011. To test 97 years, the dashboard rebuilds a Fear & Greed of its own from the components that have free data that far back.', h('div', null,
    h('div', { class: 'fg-rec-head' },
      h('div', null, h('small', { class: 'muted' }, 'Reconstruction today'), h('div', { class: 'row' }, h('b', { class: 'notr fg-big', style: { color: FG_COLORS[cur.category] } }, nf(cur.value, 0)), h('span', { class: 'fg-chip', style: { '--c': FG_COLORS[cur.category] } }, cat.label)),
        h('small', { class: 'muted notr' }, fgDate(cur.date) + ' · ' + r.from + ' → ' + r.to + ' · ' + nf(r.days, 0) + ' ' + tr('days'))),
      h('p', { class: 'muted small fg-rec-note' }, 'Each component is ranked against its own previous 3 years only (no future data), so the reconstruction reacts faster and goes to the extremes more often than CNN. Compare bands within the same index: the “Since 1929” sample uses the reconstruction for history and for today.')),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl fg-comp' },
      h('thead', null, h('tr', null, h('th', null, 'Component'), h('th', null, 'What it measures'), h('th', null, 'Data since'), h('th', null, 'Today (0 fear – 100 greed)'))),
      h('tbody', null, r.components.map(c => h('tr', { class: c.value == null ? 'muted' : '' }, h('td', null, h('b', null, c.label)), h('td', { class: 'small' }, c.what),
        h('td', { class: 'notr' }, c.from || tr('unavailable in this build')),
        h('td', null, num(c.value) ? h('div', { class: 'fg-bar' }, h('i', { style: { width: c.value + '%', background: FG_COLORS[fgCatOf(c.value)] } }), h('b', { class: 'notr' }, nf(c.value, 0))) : '—')))))),
    h('h4', { class: 'mt' }, 'Agreement with CNN where both exist'),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl' },
      h('thead', null, h('tr', null, h('th', null, 'Period'), h('th', null, 'Dates'), h('th', null, 'Days'), h('th', null, 'Correlation'), h('th', null, 'Avg gap (points)'), h('th', null, 'Same band'), h('th', null, 'Same or next band'))),
      h('tbody', null, vrow('CNN since 2011', v.full), vrow('CNN era (2021+)', v.cnn)))),
    h('p', { class: 'muted small' }, 'Not CNN’s index: CNN’s exact formula and its stock-level breadth and put/call data are not public for those decades. Components start when their data starts (volume 1950, Treasuries 1962, VIX 1990); every day uses the components available that day, at least 3.')), null, 'c12 mt');
}

/* ---------- simple view: today in plain words, what followed in the past, the last 12 months ----------
   Uses only the CNN sample, so the number on the gauge and the past cases are measured on the same scale. */
const FG_PLAIN = {
  xfear: 'Investors are very scared. Many are selling.',
  fear: 'Investors are cautious and avoid risk.',
  neutral: 'Neither fear nor greed: the market is balanced.',
  greed: 'Investors are optimistic and take more risk.',
  xgreed: 'Investors are euphoric. Many buy for fear of missing out.'
};
function fgScale(current) {
  return h('div', { class: 'fg-scale' }, FG.data.categories.map(c => h('div', { class: c.key === current ? 'on' : '', style: { '--c': FG_COLORS[c.key] } },
    h('b', null, c.label), h('small', { class: 'notr' }, c.low + '–' + c.high))));
}
function fgPast(category) {
  const smp = FG.data.samples.full;
  return h('div', { class: 'fg-past' }, [['30', 'After 1 month'], ['90', 'After 3 months'], ['365', 'After 1 year']].map(([hz, label]) => {
    const s = smp.groups[category][hz].independent, base = smp.baseline[hz].all;
    if (!s?.n) return h('div', null, h('span', null, label), h('b', null, '—'), h('p', null, 'No past case yet.'));
    const few = fgLow(s.n), gap = s.winRate - base.winRate;
    const [verdict, cls] = few ? ['Too few cases to rely on', 'warn'] : gap >= .05 ? ['Better than usual', 'positive'] : gap <= -.05 ? ['Weaker than usual', 'negative'] : ['About the same as usual', 'muted'];
    return h('div', null, h('span', null, label),
      h('b', { class: 'notr' }, fgPct(s.winRate, 0)),
      h('p', { class: 'notr' }, tr('The S&P 500 was higher in {wins} of {n} cases').replace('{wins}', Math.round(s.winRate * s.n)).replace('{n}', s.n)),
      h('p', { class: 'notr muted' }, tr('Typical change: {change}').replace('{change}', fgSigned(s.median))),
      h('p', { class: 'notr muted' }, tr('On any day: {pct}').replace('{pct}', fgPct(base.winRate, 0))),
      h('em', { class: cls }, verdict));
  }));
}
/* the index over the last 12 months on its five coloured zones */
function fgYear() {
  const ser = FG.data.series, times = fgTimes(), cut = times[times.length - 1] - 365 * 864e5;
  const pts = []; for (let i = 0; i < times.length; i++) if (times[i] >= cut && num(ser.fg[i])) pts.push([times[i], ser.fg[i]]);
  const box = h('div', { class: 'fg-year notr' });
  if (pts.length < 2) return h('div', { class: 'empty' }, '—');
  redrawOnResize(box, () => {
    const W = box.clientWidth, H = 220, L = 28, R = 8, T = 6, B = 20, t0 = pts[0][0], t1 = pts[pts.length - 1][0];
    const x = t => L + (t - t0) / (t1 - t0) * (W - L - R), y = v => T + (1 - v / 100) * (H - T - B);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
    for (const c of FG.data.categories) {
      const top = y(c.high === 100 ? 100 : c.high + .5), bottom = y(c.low === 0 ? 0 : c.low - .5);
      svg += `<rect x="${L}" y="${top}" width="${W - L - R}" height="${bottom - top}" style="fill:${FG_COLORS[c.key]}" opacity=".16"/>`;
    }
    for (const v of [0, 25, 50, 75, 100]) svg += `<text x="${L - 5}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
    for (const [t, anchor] of [[t0, 'start'], [(t0 + t1) / 2, 'middle'], [t1, 'end']]) svg += `<text x="${x(t)}" y="${H - 4}" text-anchor="${anchor}">${esc(D.fmt(fgIso(t)))}</text>`;
    const last = pts[pts.length - 1];
    svg += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + x(p[0]).toFixed(1) + ',' + y(p[1]).toFixed(1)).join('')}" fill="none" stroke="var(--text)" stroke-width="2" stroke-linejoin="round"/>`
      + `<circle cx="${x(last[0])}" cy="${y(last[1])}" r="5" style="fill:${FG_COLORS[fgCatOf(last[1])]}" stroke="var(--text)" stroke-width="1.5"/><line class="cx" y1="${T}" y2="${H - B}" stroke="var(--muted)" style="display:none"/></svg>`;
    box.innerHTML = svg;
    const el = box.firstChild, line = $('.cx', el);
    tipBind(el, e => {
      const t = t0 + (e.clientX - el.getBoundingClientRect().left - L) / (W - L - R) * (t1 - t0);
      const p = pts.reduce((best, q) => Math.abs(q[0] - t) < Math.abs(best[0] - t) ? q : best);
      line.setAttribute('x1', x(p[0])); line.setAttribute('x2', x(p[0])); line.style.display = '';
      return `<b>${esc(D.fmt(fgIso(p[0])))}</b>` + tipRow('Fear & Greed', nf(p[1], 0) + ' · ' + esc(tr(fgCat(fgCatOf(p[1])).label)));
    });
    el.addEventListener('mouseleave', () => line.style.display = 'none');
  });
  return box;
}
function fgSimple() {
  const c = FG.data.current, cat = fgCat(c.category);
  const ago = (label, old) => num(old) ? h('div', null, h('small', null, label), h('b', { class: 'notr', style: { color: FG_COLORS[fgCatOf(old)] } }, nf(old, 0)), h('span', null, fgCat(fgCatOf(old)).label)) : null;
  return h('div', { class: 'grid' },
    card('Market mood today', '0 = extreme fear, 100 = extreme greed. It measures how investors in US stocks feel, calculated by CNN.', h('div', { class: 'fg-now-box' },
      fgGauge(c.value, c.category),
      h('div', { class: 'fg-word', style: { color: FG_COLORS[c.category] } }, cat.label),
      h('p', { class: 'fg-plain' }, FG_PLAIN[c.category]),
      fgScale(c.category),
      h('div', { class: 'fg-ago' }, ago('1 week ago', c.weekAgo), ago('1 month ago', c.monthAgo), ago('1 year ago', c.yearAgo)),
      h('small', { class: 'muted notr' }, fgDate(c.date) + ' · ', h('a', { href: FG.data.sources.fearGreed.page, target: '_blank', rel: 'noopener' }, 'CNN'))), null, 'c12'),
    card('What happened next, in the past', tr('Past moments since 2011 when the mood was “{band}”, like today.').replace('{band}', tr(cat.label)), h('div', null, fgPast(c.category),
      h('p', { class: 'muted small' }, 'This is history, not a forecast and not investment advice.')), null, 'c12'),
    card('The last 12 months', 'The line is the mood; the coloured zones run from fear (bottom) to greed (top).', fgYear(), null, 'c12'));
}

/* ---------- page ---------- */
function fgControls() {
  const seg = (opts, cur, set) => h('div', { class: 'seg' }, opts.map(([k, l, t]) => h('button', { class: cur === k ? 'on' : '', title: t || null, onclick: () => { set(k); App.render(); } }, l)));
  return h('div', { class: 'row fg-controls' },
    h('small', { class: 'muted' }, 'Sample'), seg([['long', 'Since 1929 (reconstruction)', 'Dashivo reconstruction of the index from components with long free history; 97 years of S&P 500 trades.'], ['full', 'CNN since 2011'], ['cnn', 'CNN era (2021+)', 'Only the values CNN itself published (from 01.02.2021); fewer trades, more reliable index values.']], FG.sample, k => { FG.sample = k; FG.whatIf = null; }),
    h('small', { class: 'muted' }, 'Observations'), seg([['independent', 'Independent', 'No overlapping windows: a band waits until its previous trade has exited.'], ['all', 'All days (overlapping)', 'Every day counts; neighbouring days share most of their window, so the effective sample is much smaller.']], FG.mode, k => FG.mode = k),
    h('small', { class: 'muted' }, 'Color'), seg([['winRate', 'Win probability'], ['median', 'Median return']], FG.metric, k => FG.metric = k));
}
function fgMethod() {
  const d = FG.data, s = d.sources, smp = fgSample(), src = (x, extra) => h('li', null, h('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.name), h('span', { class: 'muted notr' }, ' · ' + x.via + ' · ' + x.from + ' → ' + x.to + ' · ' + nf(x.rows, 0) + ' ' + tr('rows')), extra || null);
  return card('Sources and method', null, h('div', { class: 'fg-method' },
    h('div', null, h('h4', null, 'Data'), h('ul', null,
      src(s.fearGreed, h('span', null, ' · ', h('a', { href: s.fearGreed.page, target: '_blank', rel: 'noopener' }, 'CNN page'))), src(s.spx), src(s.vix), s.tnx ? src(s.tnx) : null, s.credit ? src(s.credit) : null),
      h('p', { class: 'muted small' }, h('span', null, 'CNN blocks automated reads of its own endpoint, so the page uses a public archive rebuilt every US trading day from that endpoint. The archive says values before 01.02.2021 come from older third-party collections and are less accurate: use “CNN era” to exclude them. Updated automatically with the site, every 6 hours at most.'), ' ', h('span', null, 'Last computed'), ': ', h('span', { class: 'notr' }, when(d.at)))),
    h('div', null, h('h4', null, 'How trades are counted'), h('ul', null,
      h('li', null, 'The index is published after the close, so a signal on day t enters at the S&P 500 close of the next trading day (no look-ahead).'),
      h('li', null, 'Exit: the first close on or after entry + 7, 30, 90, 180 or 365 calendar days. Windows that have not ended yet are left out.'),
      h('li', null, 'Independent trades: inside each band a new signal is taken only after the previous trade has exited, so no two trades share days.'),
      h('li', null, 'Returns are S&P 500 price changes without dividends, fees or taxes; drawdowns use daily closes.'),
      h('li', null, 'Bands: 0–24 Extreme Fear, 25–44 Fear, 45–55 Neutral, 56–75 Greed, 76–100 Extreme Greed (on the value rounded to a whole point).'))),
    h('div', null, h('h4', null, 'Sample in view'), h('p', { class: 'notr' }, smp.period.from + ' → ' + smp.period.to + ' · ' + nf(smp.period.signals, 0) + ' ' + tr('index days')),
      h('p', { class: 'muted small' }, 'Historical results describe what happened. The simulator and the score turn them into estimates for today; markets change, and a band with few trades can mislead. Not investment advice.'))), null, 'c12 mt');
}
Views.feargreed = () => {
  fgLoad();
  if (FG.error) return card('Fear & Greed Analysis', null, h('div', { class: 'empty' }, FG.error));
  if (!FG.data) return card('Fear & Greed Analysis', null, h('div', { class: 'empty' }, 'Loading the Fear & Greed history…'));
  const d = FG.data, c = d.current, v = c.vix, cat = fgCat(c.category), smp = fgSample(), sc = fgCur(), opp = smp.opportunity[sc.category];
  const delta = (label, old) => num(old) ? h('div', null, h('small', null, label), h('b', { class: 'notr' }, nf(old, 0), ' ', h('span', { class: c.value - old >= 0 ? 'positive' : 'negative' }, (c.value - old >= 0 ? '▲' : '▼') + nf(Math.abs(c.value - old), 1)))) : null;
  const best = FG.data.horizons.map(String).map(hz => ({ hz, s: smp.groups[sc.category][hz].independent, b: smp.baseline[hz].all })).filter(x => x.s.n);
  const verdict = best.length ? best.map(x => h('span', { class: 'fg-pill notr ' + (x.s.winRate >= x.b.winRate ? 'positive' : 'negative') }, tr(FG_HZ_LABEL[x.hz]) + ' ' + fgPct(x.s.winRate, 0) + ' vs ' + fgPct(x.b.winRate, 0))) : null;
  const toggle = h('div', { class: 'fg-more' }, btn(FG.detail ? 'Hide the detailed analysis' : 'Show the detailed analysis', FG.detail ? 'undo' : 'book', () => { FG.detail = !FG.detail; App.render(); }, 'sm'));
  if (!FG.detail) return h('div', { class: 'fg-page' }, fgSimple(), toggle);
  return h('div', { class: 'fg-page' }, fgSimple(), toggle,
    h('div', { class: 'banner mt' }, icon('book', 16), h('span', null, h('b', null, 'Historical statistics, not forecasts.'), ' ', h('span', null, 'Index'), ' ', h('span', { class: 'notr' }, fgDate(c.date) + ' · S&P 500 ' + fgDate(c.spxDate) + ' · ' + smp.period.from + ' → ' + smp.period.to + ' · ' + nf(smp.period.signals, 0)), ' ', h('span', null, 'index days'))),
    fgControls(),
    h('div', { class: 'grid mt' },
      card('Fear & Greed Index', 'CNN Business · 0 = extreme fear, 100 = extreme greed', h('div', null, fgGauge(c.value, c.category),
        h('div', { class: 'fg-cat' }, h('span', { class: 'fg-chip', style: { '--c': FG_COLORS[c.category] } }, cat.label), h('small', { class: 'muted notr' }, ' ' + fgDate(c.date))),
        hoverTip(h('div', { class: 'fg-cat fg-rec-line' }, h('small', { class: 'muted' }, 'Dashivo reconstruction'), ' ', h('b', { class: 'notr', style: { color: FG_COLORS[d.reconstruction.current.category] } }, nf(d.reconstruction.current.value, 0)), ' ', h('small', null, fgCat(d.reconstruction.current.category).label)),
          () => tipHtml('Dashivo reconstruction', [tipRow('Since', d.reconstruction.from)], 'Our own long-history version of the index (see the card below). Used by the “Since 1929” sample, so history and today are measured on the same scale.')),
        h('div', { class: 'ind-grid mt' }, delta('1 week ago', c.weekAgo), delta('1 month ago', c.monthAgo), delta('1 year ago', c.yearAgo),
          hoverTip(h('div', null, h('small', null, 'Lower than today'), h('b', { class: 'notr' }, fgPct(c.percentile, 0))), () => tipHtml('Percentile since 2011', [], 'Share of all index days since 2011 with a lower reading than today.')))), null, 'c4'),
      card('VIX', 'Cboe volatility index · expected S&P 500 swing over 30 days, annualized', h('div', null,
        h('div', { class: 'fg-vix' }, h('b', { class: 'notr', style: { color: v.value >= 30 ? 'var(--bad)' : v.value >= 20 ? 'var(--warn)' : 'var(--good)' } }, nf(v.value, 2)), h('small', { class: 'muted notr' }, fgDate(v.date))),
        h('div', { class: 'ind-grid mt' },
          hoverTip(h('div', null, h('small', null, 'Higher than'), h('b', { class: 'notr' }, fgPct(v.percentile, 0))), () => tipHtml('VIX percentile', [tipRow('Since', v.since), tipRow('Median', nf(v.median, 1))], 'Share of all trading days since 1990 with a lower VIX than today.')),
          h('div', null, h('small', null, 'Change, 1 month'), h('b', { class: 'notr ' + (v.change1m > 0 ? 'negative' : 'positive') }, fgSigned(v.change1m))),
          h('div', null, h('small', null, '1-year range'), h('b', { class: 'notr' }, nf(v.yearLow, 1) + ' – ' + nf(v.yearHigh, 1))),
          h('div', null, h('small', null, 'Long-run median'), h('b', { class: 'notr' }, nf(v.median, 1)))),
        h('p', { class: 'muted small' }, 'Below 15 calm, 20–30 nervous, above 30 fear. VIX rises when investors pay up for protection.')), null, 'c4'),
      card('Is now an opportunity?', 'Today’s band against buying on any day, from history', h('div', null, h('small', { class: 'muted' }, FG.sample === 'long' ? 'Band today on the reconstruction:' : 'Band today on the CNN index:'), ' ', h('span', { class: 'fg-chip', style: { '--c': FG_COLORS[sc.category] } }, fgCat(sc.category).label), h('div', { class: 'mt' }), fgScoreBlock(opp),
        h('div', { class: 'fg-verdict mt' }, h('small', { class: 'muted' }, 'Win probability: today\u2019s band vs any day'), h('div', { class: 'row' }, verdict))), null, 'c4'),
      card('Fear & Greed vs S&P 500', 'Daily history since 1928. Hover any day to see the index and what the S&P 500 did over the next 7, 30, 90, 180 and 365 days.', h('div', null, fgChart(),
        h('div', { class: 'row fg-legend' }, h('span', null, h('i', { style: { background: 'var(--info)' } }), 'S&P 500 (log scale)'), h('span', null, h('i', { style: { background: 'var(--text)' } }), 'Fear & Greed (CNN, 2011+)'), h('span', null, h('i', { style: { background: 'var(--accent)' } }), 'Dashivo reconstruction (1929+)'), h('span', null, h('i', { style: { background: 'var(--violet)' } }), 'VIX (1990+)'), h('span', null, h('i', { style: { background: 'var(--violet)', opacity: .45 } }), 'Realized volatility (1928+)'),
          FG.data.categories.map(k => h('span', null, h('i', { style: { background: FG_COLORS[k.key], opacity: .5 } }), k.label)))),
        h('div', { class: 'seg' }, FG_RANGES.map(([k, l]) => h('button', { class: FG.range === k ? 'on' : '', onclick: () => { FG.range = k; App.render(); } }, l))), 'c12'),
      card('Heatmap', FG.metric === 'winRate' ? 'Win probability (big) and median return by band and horizon. Green = better than any day, red = worse. Hover a cell for every figure.' : 'Median return (big) and win probability by band and horizon. Green = better than any day, red = worse. Hover a cell for every figure.', fgHeatmap(), null, 'c12'),
      card('Comparison by horizon', 'Every statistic for the chosen horizon; hover the column titles for the formulas.', fgTable(),
        h('div', { class: 'seg' }, FG.data.horizons.map(String).map(hz => h('button', { class: FG.horizon === hz ? 'on' : '', onclick: () => { FG.horizon = hz; App.render(); } }, FG_HZ_LABEL[hz]))), 'c12')),
    h('div', { class: 'grid' }, fgSimulator(),
      card('Volatility regimes', FG.vol === 'rv' ? tr('S&P 500 after each level of its own 30-day realized volatility since {year} (same rules, same colors).').replace('{year}', d.rvRegimes.period.from.slice(0, 4)) : tr('Cross-check on a longer history: S&P 500 after each VIX level since {year} (same rules, same colors).').replace('{year}', d.vixRegimes.period.from.slice(0, 4)), fgVix(),
        h('div', { class: 'seg' }, [['rv', 'Realized volatility (1928+)'], ['vix', 'VIX (1990+)']].map(([k, l]) => h('button', { class: FG.vol === k ? 'on' : '', onclick: () => { FG.vol = k; App.render(); } }, l))), 'c12 mt'),
      fgReconstruction(),
      fgMethod()));
};
