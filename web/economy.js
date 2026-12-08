'use strict';
/* ================= Economy: data, formats and the interactive charts (the pages are in economy_pages.js) ================= */
Object.assign(ICONS, { bank: '<path d="M3 9.5L12 4l9 5.5z"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20.5h18"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>' });
const ECO_URL = 'https://afilipv08.github.io/dashivo-sp500-research/data/economy.json';
const ECO_KEY = 'dashivo-sp500-economy-v2';
const ECO_MAX = 8;   // one fixed colour per compared country; more lines than this cannot be told apart
const ECO_WB = 'World Bank, World Development Indicators', ECO_IMF = 'IMF: World Economic Outlook and Historical Public Debt database';
const ECO_CALC = 'Calculated by the dashboard from World Bank GDP data';
const wbUrl = code => 'https://data.worldbank.org/indicator/' + code;
/* kind: money (US$) · count (people) · pct (percent) · rank */
const M = (key, label, kind, text, src, url, formula = null) => ({ key, label, kind, text, src, url, formula });
const ECO_METRICS = [
  M('gdp', 'Nominal GDP', 'money', 'Everything the economy produced in a year, in current US dollars (not adjusted for inflation).', ECO_WB, wbUrl('NY.GDP.MKTP.CD')),
  M('perCapita', 'GDP per capita', 'money', 'Nominal GDP divided by the population, in current US dollars.', ECO_WB, wbUrl('NY.GDP.PCAP.CD'), 'Nominal GDP / Population'),
  M('ppp', 'GDP per capita (PPP)', 'money', 'GDP per person adjusted for what money buys in each country (purchasing power parity), in international dollars.', ECO_WB, wbUrl('NY.GDP.PCAP.PP.CD')),
  M('growth', 'Economic growth', 'pct', 'How much the volume of production changed from the year before, with price changes removed.', ECO_WB, wbUrl('NY.GDP.MKTP.KD.ZG'), 'Real GDP this year / Real GDP last year − 1'),
  M('world', 'World position', 'rank', 'Place by nominal GDP among all countries with data that year; 1 is the largest. Earlier years rank fewer countries.', ECO_CALC, wbUrl('NY.GDP.MKTP.CD')),
  M('rank', 'Position in continent', 'rank', 'Place by nominal GDP among the countries of the same continent with data that year; 1 is the largest. Russia and Turkey count in Europe.', ECO_CALC, wbUrl('NY.GDP.MKTP.CD')),
  M('debt', 'Public debt (% of GDP)', 'pct', 'Gross debt of the government compared with the size of the economy. Older years come from a historical database that may define debt differently; recent years can be estimates.', ECO_IMF, 'https://www.imf.org/external/datamapper/GGXWDG_NGDP@WEO', 'Government gross debt / Nominal GDP'),
  M('balance', 'Budget balance (% of GDP)', 'pct', 'Government income minus spending. Negative means a deficit, covered by borrowing.', 'IMF: World Economic Outlook', 'https://www.imf.org/external/datamapper/GGXCNL_NGDP@WEO', '(Government revenue − Spending) / Nominal GDP'),
  M('inflation', 'Inflation', 'pct', 'How much consumer prices rose compared with the year before.', ECO_WB, wbUrl('FP.CPI.TOTL.ZG')),
  M('unemployment', 'Unemployment', 'pct', 'Share of people in the labour force who have no job but look for one (International Labour Organization estimate).', ECO_WB, wbUrl('SL.UEM.TOTL.ZS')),
  M('population', 'Population', 'count', 'All residents of the country at mid-year.', ECO_WB, wbUrl('SP.POP.TOTL')),
  M('exports', 'Exports (% of GDP)', 'pct', 'Goods and services sold abroad, compared with the size of the economy.', ECO_WB, wbUrl('NE.EXP.GNFS.ZS')),
  M('imports', 'Imports (% of GDP)', 'pct', 'Goods and services bought from abroad, compared with the size of the economy.', ECO_WB, wbUrl('NE.IMP.GNFS.ZS')),
  M('account', 'Current account (% of GDP)', 'pct', 'Money coming from abroad minus money going out through trade, income and transfers. Negative means the country relies on foreign money.', ECO_WB, wbUrl('BN.CAB.XOKA.GD.ZS')),
  M('investment', 'Investment (% of GDP)', 'pct', 'Spending on buildings, machines and stocks that serve future production.', ECO_WB, wbUrl('NE.GDI.TOTL.ZS')),
  M('fdi', 'Foreign direct investment (% of GDP)', 'pct', 'Net money foreigners put into businesses in the country.', ECO_WB, wbUrl('BX.KLT.DINV.WD.GD.ZS')),
  M('agriculture', 'Agriculture (% of GDP)', 'pct', 'Share of the economy produced by farming, forestry and fishing.', ECO_WB, wbUrl('NV.AGR.TOTL.ZS')),
  M('industry', 'Industry (% of GDP)', 'pct', 'Share of the economy produced by industry, including construction.', ECO_WB, wbUrl('NV.IND.TOTL.ZS')),
  M('services', 'Services (% of GDP)', 'pct', 'Share of the economy produced by services. The three sectors may not add up to 100% because taxes on products are counted apart.', ECO_WB, wbUrl('NV.SRV.TOTL.ZS'))
];
const ecoMetric = key => ECO_METRICS.find(m => m.key === key) || ECO_METRICS[0];
const CONTINENTS = [['eu', 'Europe'], ['as', 'Asia'], ['na', 'North America'], ['sa', 'South America'], ['af', 'Africa'], ['oc', 'Oceania']];
const contName = code => tr((CONTINENTS.find(c => c[0] === code) || ['', 'World'])[1]);
const contColor = code => `var(--eco${CONTINENTS.findIndex(c => c[0] === code) + 1})`;   // a continent keeps its colour everywhere

const ECO = Object.assign({ metric: 'gdp', picked: [['ROU', 0], ['POL', 1], ['HUN', 2], ['CZE', 3], ['BGR', 4]], from: 1990, year: null, country: 'ROU', scope: 'eu', world: '', sort: { key: 'gdp', dir: -1 }, bx: 'perCapita', by: 'debt' }, store.get(ECO_KEY, {}) || {});
const ECO_DATA = { data: null, loading: false, error: '' };
const ecoSave = () => store.set(ECO_KEY, ECO);
const ECO_PAGES = ['world', 'economy', 'country'];

async function ecoLoad() {
  if (ECO_DATA.data || ECO_DATA.loading) return;
  ECO_DATA.loading = true;
  try {
    const response = await fetch((window.dashboardStatic ? 'data/economy.json' : ECO_URL) + '?t=' + Date.now(), { cache: 'no-store' });
    if (!response.ok) throw Error(String(response.status));
    const data = await response.json();
    if (data.schema !== 2) throw Error('old file');
    ECO_DATA.data = data;
  } catch (e) { ECO_DATA.error = 'Economic data is unavailable right now.'; }
  ECO_DATA.loading = false;
  if (ECO_PAGES.includes(App.route())) App.render();
}
const ECO_NAMES = new Map();
function ecoName(iso) {
  const key = I18N.locale + iso;
  if (!ECO_NAMES.has(key)) {
    const c = ECO_DATA.data.countries[iso]; let name = null;
    try { name = new Intl.DisplayNames([I18N.locale], { type: 'region', fallback: 'none' }).of(c.iso2); } catch (e) { }
    ECO_NAMES.set(key, name || c.name);
  }
  return ECO_NAMES.get(key);
}
const ecoIsos = scope => Object.keys(ECO_DATA.data.countries).filter(iso => !scope || ECO_DATA.data.countries[iso].continent === scope).sort((a, b) => ecoName(a).localeCompare(ecoName(b), I18N.locale));
const ecoValue = (iso, key, i) => ECO_DATA.data.countries[iso][key]?.[i] ?? null;
const ecoSeries = (iso, key) => ECO_DATA.data.years.map((_, i) => ecoValue(iso, key, i));

const ecoShort = v => Math.abs(v) >= 1e12 ? nf(v / 1e12) + ' T' : Math.abs(v) >= 1e9 ? nf(v / 1e9, 1) + ' B' : Math.abs(v) >= 1e6 ? nf(v / 1e6, 1) + ' M' : Math.abs(v) >= 1e4 ? nf(v / 1e3, 0) + ' K' : nf(v, 0);
function ecoFmt(m, v) {
  if (!num(v)) return '—';
  if (m.kind === 'rank') return '#' + v;
  if (m.kind === 'price') return (m.plain ? '' : '$') + nf(v, 2);
  if (m.kind === 'pct') return nf(v, 1) + '%';
  if (m.kind === 'count') return ecoShort(v);
  return Math.abs(v) >= 1e6 ? '$' + ecoShort(v) : '$' + nf(v, 0);
}
const ecoAxis = (m, v) => m.kind === 'price' ? nf(v, Math.abs(v) < 10 ? 2 : 0) : m.kind === 'rank' ? '#' + v : m.kind === 'pct' ? nf(v, 1) + '%' : v === 0 ? '0' : Math.abs(v) < 1 ? nf(v, 2) : ecoShort(v);
function ecoTicks(lo, hi, rank, count = 4) {
  if (hi === lo) { hi += 1; lo -= rank ? 0 : 1; }
  const raw = (hi - lo) / count, base = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(s => s * base).find(s => s >= raw);
  const s = rank ? Math.max(1, Math.round(step)) : step, out = [];
  for (let v = Math.floor(lo / s) * s; v < hi + s - 1e-9; v += s) out.push(+v.toFixed(6));
  if (rank) { out[0] = Math.max(1, out[0]); return [...new Set(out)]; }
  return out;
}
const logTicks = (lo, hi) => { const out = []; for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) out.push(10 ** e); return out; };
const redrawOnResize = (box, draw) => { let width = 0; new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== width) { width = box.clientWidth; draw(); } }).observe(box); };
const hideTip = () => { const t = $('#tip'); if (t) t.style.opacity = 0; };
const keyDot = color => `<i class="eco-key" style="background:${color}"></i>`;
const toolBtn = (label, on, onclick, title) => h('button', { type: 'button', class: 'eco-tool' + (on ? ' on' : ''), 'aria-pressed': String(!!on), title: title ? tr(title) : null, onclick }, tr(label));

/* ---------- time chart: lines, bars or stacked areas; hover reads a year, drag zooms, the legend hides or isolates series ---------- */
function ecoTime(m, years, series, opts = {}) {
  const state = { type: opts.type || 'line', log: false, from: 0, to: years.length - 1, off: new Set() };
  const plot = h('div', { class: 'eco-chart notr' }), legend = h('div', { class: 'eco-legend2' }), tools = h('div', { class: 'eco-tools' });
  const height = opts.height || 260;
  plot.style.minHeight = height + 'px';
  const visible = () => series.filter(s => !state.off.has(s.name));
  const positive = series.every(s => s.values.every(v => !num(v) || v > 0));
  const draw = () => {
    const W = plot.clientWidth; if (!W) return;
    const list = visible(), span = years.slice(state.from, state.to + 1), n = span.length, stacked = state.type === 'stack';
    const vals = s => s.values.slice(state.from, state.to + 1);
    const totals = span.map((_, i) => list.reduce((a, s) => a + (vals(s)[i] || 0), 0));
    const all = (stacked ? totals : list.flatMap(vals)).filter(num);
    if (!all.some(v => v !== 0)) { plot.replaceChildren(h('div', { class: 'empty' }, tr('No data for this period.'))); return; }
    const H = height, L = 52, R = 12, T = 10, B = 24, rank = m.kind === 'rank';
    let lo = Math.min(...all), hi = Math.max(...all), ticks;
    if (state.log) { ticks = logTicks(lo, hi); lo = ticks[0]; hi = ticks[ticks.length - 1] === lo ? lo * 10 : ticks[ticks.length - 1]; }
    else {
      if (!rank && (state.type !== 'line' || (lo >= 0 && m.kind !== 'price'))) lo = Math.min(0, lo);   // prices need not start at zero
      if (!rank) hi = Math.max(0, hi);
      ticks = ecoTicks(lo, hi, rank); lo = ticks[0]; hi = ticks[ticks.length - 1];
    }
    const part = v => state.log ? (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) : (v - lo) / (hi - lo || 1);
    const y = v => T + (rank ? part(v) : 1 - part(v)) * (H - T - B);   // rank 1 on top
    const bars = state.type === 'bar', slot = (W - L - R) / n;
    const x = i => bars ? L + slot * (i + .5) : L + (n > 1 ? i / (n - 1) : .5) * (W - L - R);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(tr(m.label))}">`;
    for (const t of ticks) svg += `<line class="${t === 0 && !rank ? 'eco-zero' : 'eco-grid'}" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${esc(ecoAxis(m, t))}</text>`;
    const wide = Math.max(56, 8 * Math.max(...span.map(v => String(v).length)) + 14);   // long date labels need more room
    const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - L) / wide))));
    span.forEach((yr, i) => { if ((n - 1 - i) % every === 0) svg += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === n - 1 && !bars ? 'end' : 'middle'}">${yr}</text>`; });
    if (bars) {
      const w = Math.max(1, Math.min(18, (slot - 2) / Math.max(1, list.length)));
      list.forEach((s, k) => vals(s).forEach((v, i) => { if (!num(v)) return; const a = y(v), z = y(rank ? hi : Math.max(lo, 0));
        svg += `<rect x="${(x(i) - w * list.length / 2 + k * w).toFixed(1)}" y="${Math.min(a, z).toFixed(1)}" width="${Math.max(1, w - 1).toFixed(1)}" height="${Math.max(1, Math.abs(z - a)).toFixed(1)}" rx="1.5" style="fill:${s.color}"/>`; }));
    } else if (stacked) {
      const base = Array(n).fill(0);
      for (const s of list) {
        const top = vals(s).map((v, i) => base[i] + (v || 0));
        const d = top.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).join('') + base.map((v, i) => 'L' + x(i).toFixed(1) + ' ' + y(v).toFixed(1)).reverse().join('') + 'Z';
        svg += `<path class="eco-area" data-s="${esc(s.name)}" d="${d}" style="fill:${s.color}"/>`;
        top.forEach((v, i) => base[i] = v);
      }
    } else {
      for (const s of list) {
        let d = '', pen = false;
        const v_ = vals(s);
        v_.forEach((v, i) => { if (!num(v)) { pen = false; return; } d += (pen ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); pen = true; });
        svg += `<path class="eco-line" data-s="${esc(s.name)}" d="${d}" style="stroke:${s.color}"/>`;
        v_.forEach((v, i) => { if (num(v) && !num(v_[i - 1]) && !num(v_[i + 1])) svg += `<circle cx="${x(i)}" cy="${y(v)}" r="3" style="fill:${s.color}"/>`; });
      }
    }
    svg += `<rect class="eco-sel" y="${T}" height="${H - T - B}" width="0"/><line class="eco-cross" y1="${T}" y2="${H - B}" visibility="hidden"/><g class="eco-dots"></g></svg>`;
    plot.innerHTML = svg;
    const el = plot.firstChild, cross = el.querySelector('.eco-cross'), dots = el.querySelector('.eco-dots'), band = el.querySelector('.eco-sel');
    const at = e => { const px = e.clientX - el.getBoundingClientRect().left; return clamp(bars ? Math.floor((px - L) / slot) : Math.round((px - L) / (W - L - R) * (n - 1)), 0, n - 1); };
    let drag = null;
    el.addEventListener('pointerdown', e => { drag = at(e); try { el.setPointerCapture(e.pointerId); } catch (err) { } });
    el.addEventListener('pointerup', e => { if (drag == null) return; const a = Math.min(drag, at(e)), b = Math.max(drag, at(e)); drag = null; band.setAttribute('width', 0);
      if (b - a >= 2) { state.to = state.from + b; state.from = state.from + a; hideTip(); render(); } });
    el.addEventListener('pointercancel', () => { drag = null; band.setAttribute('width', 0); });
    el.addEventListener('dblclick', () => { state.from = 0; state.to = years.length - 1; render(); });
    tipBind(el, e => {
      const i = at(e);
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      if (drag != null) { band.setAttribute('x', Math.min(x(drag), x(i))); band.setAttribute('width', Math.abs(x(i) - x(drag))); }
      let near = null, best = 24;
      if (state.type === 'line') {
        dots.innerHTML = list.map(s => { const v = vals(s)[i]; if (!num(v)) return ''; const dist = Math.abs(y(v) - (e.clientY - el.getBoundingClientRect().top)); if (dist < best) { best = dist; near = s.name; }
          return `<circle cx="${x(i)}" cy="${y(v)}" r="4" style="fill:${s.color}"/>`; }).join('');
        el.querySelectorAll('.eco-line').forEach(p => p.classList.toggle('faded', !!near && list.length > 1 && p.dataset.s !== near));
      }
      const rows = list.map(s => [s, vals(s)[i]]).sort((a, b) => (num(b[1]) ? (rank ? -b[1] : b[1]) : -Infinity) - (num(a[1]) ? (rank ? -a[1] : a[1]) : -Infinity))
        .map(([s, v]) => { const before = i ? vals(s)[i - 1] : null;
          const delta = num(v) && num(before) && before && (m.kind === 'money' || m.kind === 'count') ? ' <small>' + signedPct(v / before - 1) + '</small>' : '';
          return `<div class="tr${s.name === near ? ' near' : ''}"><span>${keyDot(s.color)}${esc(s.name)}</span><b>${esc(ecoFmt(m, v))}${delta}</b></div>`; });
      return `<b>${esc(tr(opts.title || m.label))} · ${span[i]}</b>` + rows.join('');
    });
    el.addEventListener('pointerleave', () => { cross.setAttribute('visibility', 'hidden'); dots.innerHTML = ''; el.querySelectorAll('.faded').forEach(p => p.classList.remove('faded')); hideTip(); });
  };
  const render = () => {
    const types = opts.types || (m.kind === 'rank' ? ['line'] : ['line', 'bar']);
    const labels = { line: 'Lines', bar: 'Bars', stack: 'Areas' };
    tools.replaceChildren(...[
      ...(types.length > 1 ? types.map(t => toolBtn(labels[t], state.type === t, () => { state.type = t; if (t !== 'line') state.log = false; render(); })) : []),
      positive && m.kind !== 'rank' && m.kind !== 'pct' && !m.plain ? toolBtn('Log scale', state.log, () => { state.log = !state.log; if (state.log) state.type = 'line'; render(); }, 'Equal distances mean equal percentage changes') : null,
      state.from > 0 || state.to < years.length - 1 ? toolBtn('Reset zoom', false, () => { state.from = 0; state.to = years.length - 1; render(); }) : null,
      h('span', { class: 'muted eco-hint' }, tr('Drag across the chart to zoom'))].filter(Boolean));
    legend.replaceChildren(...(series.length > 1 ? series.map(s => h('button', { type: 'button', class: 'eco-leg' + (state.off.has(s.name) ? ' off' : ''), title: tr('Click to hide, double-click to show only this one'),
      onclick: e => { if (e.detail > 1) return; state.off.has(s.name) ? state.off.delete(s.name) : state.off.add(s.name); if (state.off.size === series.length) state.off.clear(); render(); },
      ondblclick: () => { state.off = new Set(series.filter(o => o !== s).map(o => o.name)); render(); } }, h('i', { class: 'eco-key', style: { background: s.color } }), h('span', { class: 'notr' }, s.name))) : []));
    draw();
  };
  render(); redrawOnResize(plot, draw);
  return h('div', null, tools, plot, legend);
}

/* ---------- horizontal bars: items = [{ label, value, color, onclick, mark }] ---------- */
function ecoBarList(m, items, limit = 15) {
  const box = h('div', { class: 'eco-bars notr' });
  box.paint = list => {
    const sorted = list.filter(r => num(r.value)).sort((a, b) => m.kind === 'rank' ? a.value - b.value : b.value - a.value);   // position 1 comes first
    let shown = sorted.slice(0, limit);
    for (const r of sorted.slice(limit)) if (r.mark) shown.push(r);   // the compared country stays visible even outside the top
    const max = Math.max(...shown.map(r => Math.abs(r.value)), 1e-9), neg = shown.some(r => r.value < 0);
    box.replaceChildren(...(shown.length ? shown.map(r => h('button', { type: 'button', class: 'eco-bar' + (r.mark ? ' mark' : ''), onclick: r.onclick || null },
      h('span', { class: 'eco-bar-n' }, (sorted.indexOf(r) + 1) + '. ' + r.label),
      h('span', { class: 'eco-bar-t' + (neg ? ' both' : '') }, h('i', { style: { width: (Math.abs(r.value) / max * (neg ? 50 : 100)) + '%', left: neg ? (r.value < 0 ? 50 - Math.abs(r.value) / max * 50 : 50) + '%' : '0', background: r.color } })),
      h('b', null, ecoFmt(m, r.value)))) : [h('div', { class: 'empty' }, tr('No data for this period.'))]));
  };
  box.paint(items);
  return box;
}

/* ---------- bubbles: one dot per country, two indicators as axes, size = GDP ---------- */
function ecoBubbles() {
  const box = h('div', { class: 'eco-chart notr' });
  let last = null;
  const draw = () => {
    const W = box.clientWidth; if (!W || !last) return;
    const { points, mx, my, onclick } = last;
    if (!points.length) { box.replaceChildren(h('div', { class: 'empty' }, tr('No data for this period.'))); return; }
    const H = 400, L = 56, R = 16, T = 12, B = 38;
    const axis = (m, values) => {
      const log = m.kind === 'money' || m.kind === 'count';
      let lo = Math.min(...values), hi = Math.max(...values), ticks;
      if (log) { lo = Math.max(lo, 1) / 1.15; hi *= 1.15; ticks = logTicks(lo, hi).filter(t => t >= lo && t <= hi); }
      else { ticks = ecoTicks(lo, hi, false, 5); lo = ticks[0]; hi = ticks[ticks.length - 1]; }
      return { ticks, pos: v => log ? (Math.log10(Math.max(v, 1)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) : (v - lo) / (hi - lo || 1) };
    };
    const ax = axis(mx, points.map(p => p.x)), ay = axis(my, points.map(p => p.y));
    const x = v => L + ax.pos(v) * (W - L - R), y = v => T + (1 - ay.pos(v)) * (H - T - B);
    const max = Math.max(...points.map(p => p.size), 1);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`;
    for (const t of ay.ticks) svg += `<line class="eco-grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 6}" y="${y(t) + 3.5}" text-anchor="end">${esc(ecoAxis(my, t))}</text>`;
    for (const t of ax.ticks) svg += `<line class="eco-grid" y1="${T}" y2="${H - B}" x1="${x(t)}" x2="${x(t)}"/><text x="${x(t)}" y="${H - B + 14}" text-anchor="middle">${esc(ecoAxis(mx, t))}</text>`;
    svg += `<text class="eco-axis-t" x="${W - R}" y="${H - 6}" text-anchor="end">${esc(tr(mx.label))} →</text><text class="eco-axis-t" x="${L + 4}" y="${T + 8}">↑ ${esc(tr(my.label))}</text>`;
    const ordered = [...points].sort((a, b) => b.size - a.size);
    ordered.forEach((p, i) => { const r = 4 + Math.sqrt(p.size / max) * (W < 600 ? 18 : 30); svg += `<circle class="eco-bubble${p.mark ? ' mark' : ''}" data-i="${i}" cx="${x(p.x)}" cy="${y(p.y)}" r="${r.toFixed(1)}" style="fill:${p.color}"/>`; });
    ordered.forEach((p, i) => { if (p.mark || i < 6) svg += `<text class="eco-bubble-l" x="${x(p.x)}" y="${y(p.y) + 3.5}" text-anchor="middle">${esc(p.label)}</text>`; });
    box.innerHTML = svg + '</svg>';
    const el = box.firstChild;
    tipBind(el, e => { const c = e.target.closest('circle[data-i]'); if (!c) return ''; const p = ordered[+c.dataset.i];
      return `<b>${esc(p.label)}</b>` + tipRow(mx.label, esc(ecoFmt(mx, p.x))) + tipRow(my.label, esc(ecoFmt(my, p.y))) + tipRow('Nominal GDP', esc(ecoFmt(ecoMetric('gdp'), p.size))); });
    el.addEventListener('click', e => { const c = e.target.closest('circle[data-i]'); if (c) { hideTip(); onclick(ordered[+c.dataset.i].iso); } });
  };
  box.style.minHeight = '400px';
  box.paint = data => { last = data; draw(); };
  redrawOnResize(box, draw);
  return box;
}

/* ---------- treemap: items = [{ label, value, color, tip, onclick }], rectangles sized by value (squarified) ---------- */
function squarify(items, x, y, w, h_) {
  const out = [], total = items.reduce((a, r) => a + r.value, 0);
  let rest = items.map(r => ({ ...r, area: r.value / total * w * h_ }));
  const worst = (row, side) => { const sum = row.reduce((a, r) => a + r.area, 0); return Math.max(...row.map(r => Math.max(side * side * r.area / (sum * sum), sum * sum / (side * side * r.area)))); };
  while (rest.length) {
    const side = Math.min(w, h_), row = [rest.shift()];
    while (rest.length && worst([...row, rest[0]], side) <= worst(row, side)) row.push(rest.shift());
    const thick = row.reduce((a, r) => a + r.area, 0) / side;
    let off = 0;
    for (const r of row) {
      const len = r.area / thick;
      out.push(w >= h_ ? { ...r, x, y: y + off, w: thick, h: len } : { ...r, x: x + off, y, w: len, h: thick });
      off += len;
    }
    if (w >= h_) { x += thick; w -= thick; } else { y += thick; h_ -= thick; }
  }
  return out;
}
function ecoTreemap(height = 420) {
  const box = h('div', { class: 'eco-tree notr' });
  let items = [];
  const draw = () => {
    const W = box.clientWidth; if (!W) return;
    const list = items.filter(r => r.value > 0).sort((a, b) => b.value - a.value), total = list.reduce((a, r) => a + r.value, 0);
    if (!list.length) { box.replaceChildren(h('div', { class: 'empty' }, tr('No data for this period.'))); return; }
    box.replaceChildren(...squarify(list, 0, 0, W, height).map(r => {
      const share = nf(r.value / total * 100, 1) + '%';
      const el = h('button', { type: 'button', class: 'eco-cell', style: { left: r.x + 'px', top: r.y + 'px', width: Math.max(0, r.w - 2) + 'px', height: Math.max(0, r.h - 2) + 'px', background: r.color }, onclick: () => { hideTip(); r.onclick(); } },
        r.w > 46 && r.h > 28 ? h('span', null, h('b', null, r.label), h('small', null, share)) : null);
      tipBind(el, () => `<b>${esc(r.label)}</b>` + tipRow('Nominal GDP', esc(ecoFmt(ecoMetric('gdp'), r.value))) + tipRow('Share', share));
      return el;
    }));
  };
  box.style.height = height + 'px';
  box.paint = list => { items = list; draw(); };
  redrawOnResize(box, draw);
  return box;
}

/* ---------- year slider with a play button: calls paint(index) without redrawing the page ---------- */
function ecoPlayer(paint, startIndex) {
  const years = ECO_DATA.data.years;
  let timer = null;
  const label = h('b', { class: 'eco-year-now notr' }), range = h('input', { type: 'range', class: 'eco-range', min: '0', max: String(years.length - 1), step: '1', 'aria-label': tr('Year') });
  const set = i => { range.value = String(i); label.textContent = years[i]; ECO.year = years[i]; paint(i); };
  const stop = () => { clearInterval(timer); timer = null; play.textContent = '▶'; ecoSave(); };
  const play = h('button', { type: 'button', class: 'btn sm eco-play', title: tr('Play through the years'), onclick: () => {
    if (timer) return stop();
    let i = +range.value >= years.length - 1 ? 0 : +range.value;
    play.textContent = '❚❚'; set(i);
    timer = setInterval(() => { if (!range.isConnected || i >= years.length - 1) return stop(); set(++i); }, 450);
  } }, '▶');
  range.addEventListener('input', () => { if (timer) stop(); set(+range.value); });
  range.addEventListener('change', ecoSave);
  const row = h('div', { class: 'eco-player' }, play, range, label);
  row.set = set;
  setTimeout(() => set(startIndex), 0);
  return row;
}
const ecoSourceLine = (...metrics) => h('p', { class: 'muted small' }, tr('Sources:') + ' ', [...new Map(metrics.map(m => [m.src, m])).values()].flatMap((m, i) => [i ? ' · ' : '', h('a', { href: m.url, target: '_blank', rel: 'noopener' }, tr(m.src))]));
