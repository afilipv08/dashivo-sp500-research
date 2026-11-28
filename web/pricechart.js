'use strict';
/* ================= The back of a Top 10 card: an interactive price chart (TradingView Lightweight Charts) with the analysts' targets =================
   Data: /api/chart (local server, live from Yahoo) or data/charts/<SYM>.json (site build); see price_charts.py. */
Object.assign(ICONS, { flip: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.7"/><path d="M20 4v4.7h-4.7"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.3"/><path d="M4 20v-4.7h4.7"/>' });
const PCHART = { flipped: new Set(), backs: {}, data: {}, pending: {}, range: '6M', targets: true };
const PC_RANGES = [['1D', 'intraday'], ['5D', 'intraday'], ['1M', 'daily'], ['6M', 'daily'], ['YTD', 'daily'], ['1Y', 'daily'], ['5Y', 'daily'], ['Max', 'monthly']];
const PC_TARGETS = [['minTarget', 'Min', '#d9822b'], ['meanTarget', 'Mean', '#2e9e5b'], ['maxTarget', 'Max', '#2f6fd6']];   // the colours of the card's 52-week axis

function pcLoad(symbol) {
  if (PCHART.data[symbol]) return Promise.resolve(PCHART.data[symbol]);
  return PCHART.pending[symbol] || (PCHART.pending[symbol] = runRequest('/api/chart?symbol=' + encodeURIComponent(symbol))
    .then(d => (PCHART.data[symbol] = d)).finally(() => { delete PCHART.pending[symbol]; }));
}
/* New York wall-clock seconds for a UTC timestamp, so the axis reads in market time */
const NY_FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
function nyShift(t) {
  const p = Object.fromEntries(NY_FMT.formatToParts(new Date(t * 1000)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) / 1000;
}
/* the points of one range: [{time, value}], times in "wall clock as UTC" seconds */
function pcPoints(d, range, symbol) {
  const kind = PC_RANGES.find(x => x[0] === range)[1], s = d?.[kind];
  if (!s?.c?.length) return [];
  let pts = kind === 'intraday' ? s.t.map((t, i) => ({ time: nyShift(t), value: s.c[i] })) : s.d.map((day, i) => ({ time: day * 86400, value: s.c[i] }));
  /* daily ranges end at the live price when it is newer than the last close */
  const live = LIVE.prices?.[symbol];
  if (kind !== 'intraday' && num(live) && live > 0 && LIVE.at) {
    const ny = nyShift(Date.parse(LIVE.at) / 1000), day = Math.floor(ny / 86400) * 86400, last = pts[pts.length - 1];
    const trading = new Date(ny * 1000).getUTCDay() % 6 !== 0 && ny - day >= 9.5 * 3600;   // a weekday after the 9:30 open, New York time
    if (kind === 'daily') { if (day > last.time && trading) pts.push({ time: day, value: live }); else if (day === last.time) last.value = live; }
    else if (trading || day <= last.time + 31 * 86400) last.value = live;
  }
  const end = pts[pts.length - 1].time, endDate = new Date(end * 1000);
  const from = range === '1D' ? Math.floor(end / 86400) * 86400 : range === '1M' ? Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth() - 1, endDate.getUTCDate()) / 1000
    : range === '6M' ? Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth() - 6, endDate.getUTCDate()) / 1000 : range === 'YTD' ? Date.UTC(endDate.getUTCFullYear(), 0, 1) / 1000
    : range === '1Y' ? Date.UTC(endDate.getUTCFullYear() - 1, endDate.getUTCMonth(), endDate.getUTCDate()) / 1000 : -Infinity;
  pts = pts.filter(p => p.time >= from);
  return pts.filter((p, i) => i === 0 || p.time > pts[i - 1].time);
}
/* #rgb / #rrggbb / rgb() with an alpha, for the canvas */
function withAlpha(c, a) {
  let m = /^#([0-9a-f]{3})$/i.exec(c); if (m) c = '#' + [...m[1]].map(x => x + x).join('');
  m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c); if (m) return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
  m = /^rgba?\(([^,]+),([^,]+),([^,)]+)/.exec(c); return m ? `rgba(${m[1]},${m[2]},${m[3]},${a})` : `rgba(46,158,91,${a})`;
}
const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const pcTimeText = (t, intraday) => new Date(t * 1000).toLocaleString(I18N.locale, intraday ? { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

/* the back face of one stock's card; built once and kept, so a re-render (live prices every 5 minutes) keeps the zoom and range */
function pcBack(r) {
  if (PCHART.backs[r.symbol]) return PCHART.backs[r.symbol].el;
  const st = { range: PCHART.range, chart: null, series: null, lines: [], pts: [] };
  const legend = h('div', { class: 'pc-legend notr' }), host = h('div', { class: 'pc-host' }), dots = h('div', { class: 'pc-dots' });
  const note = h('div', { class: 'pc-note muted small' });
  const rangeBtns = h('div', { class: 'pc-ranges', role: 'tablist' }, PC_RANGES.map(([key]) => h('button', { type: 'button', class: 'pc-range' + (key === st.range ? ' on' : ''), 'data-r': key,
    onclick: () => { st.range = PCHART.range = key; rangeBtns.querySelectorAll('.pc-range').forEach(b => b.classList.toggle('on', b.dataset.r === key)); draw(); } }, tr(key))));
  const tgtBtn = h('button', { type: 'button', class: 'pc-tgt' + (PCHART.targets ? ' on' : ''), title: tr('Show the analysts\u2019 min / mean / max targets'),
    onclick: e => { PCHART.targets = !PCHART.targets; e.currentTarget.classList.toggle('on', PCHART.targets); drawTargets(); st.chart?.priceScale('right').applyOptions({ autoScale: true }); } }, tr('Targets'));
  const el = h('div', { class: 'flip-face flip-back' },
    h('div', { class: 'pc-head' }, logoEl(r.symbol, 28), h('div', { class: 'pc-id' }, h('b', { class: 'notr' }, r.symbol), h('div', { class: 'muted small notr' }, r.company)), legend),
    h('div', { class: 'pc-box' }, host, dots), h('div', { class: 'pc-bar' }, rangeBtns, tgtBtn), note);
  PCHART.backs[r.symbol] = { el, st };

  const showLegend = (p, first) => {
    if (!p) { legend.replaceChildren(); return; }
    const chg = first ? p.value / first.value - 1 : null, intraday = PC_RANGES.find(x => x[0] === st.range)[1] === 'intraday';
    legend.replaceChildren(h('b', null, usd(p.value)), h('span', { class: plClass(chg) }, num(chg) ? ' ' + signedPct(chg) : ''), h('small', { class: 'muted' }, pcTimeText(p.time, intraday)));
  };
  /* thin transparent dashed lines for the targets, and a pulsing dot on each at the last price point */
  function drawTargets() {
    if (!st.series) return;
    st.lines.forEach(l => st.series.removePriceLine(l)); st.lines = [];
    if (PCHART.targets) for (const [key, label, color] of PC_TARGETS) if (num(r[key]) && r[key] > 0)
      st.lines.push(st.series.createPriceLine({ price: r[key], color: color + '8c', lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dashed, axisLabelVisible: true, title: '' }));
    placeDots();
  }
  function placeDots() {
    dots.replaceChildren();
    if (!PCHART.targets || !st.series || !st.pts.length) return;
    const x = st.chart.timeScale().timeToCoordinate(st.pts[st.pts.length - 1].time);
    if (x == null) return;
    for (const [key, label, color] of PC_TARGETS) {
      const y = num(r[key]) ? st.series.priceToCoordinate(r[key]) : null;
      if (y == null || y < 0 || y > host.clientHeight) continue;
      const vs = r[key] / st.pts[st.pts.length - 1].value - 1;
      const tip = tr(label) + ': ' + usd(r[key]) + ' (' + signedPct(vs) + ')';
      const dot = h('i', { class: 'pc-dot', style: { left: x + 'px', top: y + 'px' }, title: tip }); dot.style.setProperty('--c', color);
      dots.append(dot,
        h('span', { class: 'pc-dot-lb notr', style: { right: (host.clientWidth - x + 9) + 'px', top: y + 'px', color }, title: tip }, tr(label) + ' ' + signedPct(vs)));
    }
  }
  function build() {
    const muted = cssVar('--muted', '#888'), line = cssVar('--line', '#e5e5e5');
    st.chart = LightweightCharts.createChart(host, {
      autoSize: true, layout: { background: { color: 'transparent' }, textColor: muted, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 10 },
      grid: { vertLines: { visible: false }, horzLines: { color: line } }, rightPriceScale: { borderVisible: false, scaleMargins: { top: .12, bottom: .08 } },
      timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true }, crosshair: { mode: LightweightCharts.CrosshairMode.Magnet, vertLine: { labelVisible: false } },
      handleScroll: { vertTouchDrag: false }, localization: { locale: I18N.locale, priceFormatter: p => nf(p, p < 10 ? 2 : 1) }
    });
    st.series = st.chart.addAreaSeries({ lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerRadius: 4,
      autoscaleInfoProvider: original => {   // the scale stretches so the target lines stay in view
        const res = original(); if (!res || !PCHART.targets) return res;
        const t = PC_TARGETS.map(([k]) => r[k]).filter(v => num(v) && v > 0);
        return { ...res, priceRange: { minValue: Math.min(res.priceRange.minValue, ...t), maxValue: Math.max(res.priceRange.maxValue, ...t) } };
      } });
    st.chart.subscribeCrosshairMove(p => { const v = p.time != null && p.seriesData.get(st.series); showLegend(v ? { time: p.time, value: v.value } : st.pts[st.pts.length - 1], st.pts[0]); });
    st.chart.timeScale().subscribeVisibleLogicalRangeChange(() => requestAnimationFrame(placeDots));
    new ResizeObserver(() => requestAnimationFrame(placeDots)).observe(host);
    host.addEventListener('dblclick', () => st.chart.timeScale().fitContent());
  }
  function draw() {
    const d = PCHART.data[r.symbol];
    if (!d) return;
    if (!st.chart) build();
    st.pts = pcPoints(d, st.range, r.symbol);
    const kind = PC_RANGES.find(x => x[0] === st.range)[1];
    if (!st.pts.length) { st.series.setData([]); legend.replaceChildren(); dots.replaceChildren(); note.textContent = tr('No price history for this range.'); return; }
    const up = st.pts[st.pts.length - 1].value >= st.pts[0].value, c = up ? cssVar('--good', '#1e9e57') : cssVar('--bad', '#d23b3b');
    st.series.applyOptions({ lineColor: c, topColor: withAlpha(c, .28), bottomColor: withAlpha(c, 0) });
    st.chart.applyOptions({ timeScale: { timeVisible: kind === 'intraday', secondsVisible: false } });
    st.series.setData(st.pts);
    st.chart.timeScale().fitContent();
    drawTargets(); showLegend(st.pts[st.pts.length - 1], st.pts[0]);
    const at = d[kind]?.at;
    note.textContent = tr('Yahoo Finance') + ' · ' + tr(kind === 'intraday' ? 'New York time, 5-minute prices' : kind === 'daily' ? 'daily closes' : 'monthly closes') + (at ? ' · ' + tr('updated') + ' ' + new Date(at).toLocaleString(I18N.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '') + ' · ' + tr('drag to move, scroll or pinch to zoom, double-click to reset');
  }
  st.start = () => {
    if (st.chart) return;
    note.textContent = tr('Loading…');
    pcLoad(r.symbol).then(() => requestAnimationFrame(draw)).catch(e => { note.textContent = tr('Price history is unavailable:') + ' ' + tr(e.message || 'no data'); });
  };
  return el;
}

/* wraps a Top 10 card: the small ↻ button turns it over like a page and back */
function flippable(r, card) {
  const front = h('div', { class: 'flip-face flip-front' }, ...card.childNodes);
  const back = () => pcBack(r);
  const flipped = PCHART.flipped.has(r.symbol);
  const btn = h('button', { type: 'button', class: 'flip-btn', title: tr(flipped ? 'Back to the card' : 'Turn over: price chart'), 'aria-pressed': String(flipped), html: svgIcon('flip') });
  card.classList.add('flippable');
  card.append(btn, front);
  if (flipped) { front.hidden = true; card.classList.add('is-back'); card.append(back()); back().hidden = false; card.style.minHeight = (PCHART.backs[r.symbol].h || 0) + 'px'; PCHART.backs[r.symbol].st.start(); }
  btn.addEventListener('click', e => {
    e.stopPropagation();
    if (card.classList.contains('turning')) return;
    const toBack = !card.classList.contains('is-back'), height = card.offsetHeight;
    card.classList.add('turning', 'turn-out');
    setTimeout(() => {
      const b = back();
      if (toBack) { if (b.parentNode !== card) card.append(b); b.hidden = false; front.hidden = true; card.style.minHeight = height + 'px'; PCHART.backs[r.symbol].h = height; PCHART.flipped.add(r.symbol); }
      else { b.hidden = true; front.hidden = false; card.style.minHeight = ''; PCHART.flipped.delete(r.symbol); }
      card.classList.toggle('is-back', toBack);
      btn.title = tr(toBack ? 'Back to the card' : 'Turn over: price chart'); btn.setAttribute('aria-pressed', String(toBack));
      card.classList.replace('turn-out', 'turn-in-start'); void card.offsetWidth;
      card.classList.remove('turn-in-start');
      if (toBack) PCHART.backs[r.symbol].st.start();
      setTimeout(() => card.classList.remove('turning'), 260);
    }, 230);
  });
  return card;
}
