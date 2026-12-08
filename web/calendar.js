'use strict';
/* ================= Daily return calendar: green/red days for the rolling Top 10 selection ================= */
const CAL = { month: null, preset: 'default', selected: null };
const CAL_PRESETS = () => strategyList().map(st => [st.id, st.name]);
const CAL_SATURATION = 0.02;   // a ±2% day reaches the strongest colour

/* the selection in force on a trading day = the latest saved one made on an earlier date (a pick made on the
   day itself is taken at some hour of that day, often during or after the US session, so its first full day is the next one) */
function calSelection(history, preset, day) {
  if (preset === 'applied') { const a = applied(); return a ? { date: a.date, symbols: a.items.map(r => r.symbol) } : null; }   // fixed list over the whole period (the page says so)
  const days = (history.days || []).filter(d => d.date < day && d.presets?.[preset]?.items?.length).sort((a, b) => b.date.localeCompare(a.date));
  const entry = days[0]; if (!entry) return null;
  return { date: entry.date, symbols: entry.presets[preset].items.slice(0, strategyOf(preset)?.picks || 10).map(r => r.symbol) };
}
const calChange = (market, symbol, i) => {
  const v = market.series?.[symbol]; if (!v || !num(v[i]) || !num(v[i - 1]) || v[i] <= 0 || v[i - 1] <= 0) return null;
  return v[i] / v[i - 1] - 1;
};
/* one entry per trading day: {date, selection, picks:[{symbol, change}], portfolio, benchmark} */
function calDays(history, market, preset) {
  const dates = market.dates || [], out = {};
  for (let i = 1; i < dates.length; i++) {
    const benchmark = calChange(market, '^GSPC', i), selection = calSelection(history, preset, dates[i]);
    if (!selection) { out[dates[i]] = { date: dates[i], benchmark, selection: null, picks: [], portfolio: null }; continue; }
    const picks = selection.symbols.map(symbol => ({ symbol, change: calChange(market, symbol, i) }));
    const valid = picks.filter(p => num(p.change));
    out[dates[i]] = { date: dates[i], benchmark, selection, picks, portfolio: valid.length ? avgNumber(valid.map(p => p.change)) : null };
  }
  return out;
}
const calMonthOf = day => day.slice(0, 7);
function calShiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
}
const calTint = r => num(r) && r !== 0 ? Math.round(14 + 58 * Math.min(1, Math.abs(r) / CAL_SATURATION)) : 0;   // % of the gain/loss colour
const calCompound = list => { const v = list.filter(num); return v.length ? v.reduce((a, r) => a * (1 + r), 1) - 1 : null; };
const calDate = (day, opts) => new Date(day + 'T12:00:00').toLocaleDateString(I18N.locale, opts || { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const calPct = (v, cls = true) => h('span', { class: 'notr ' + (cls ? plClass(v) : '') }, num(v) ? signedPct(v) : '—');

function calTip(day) {
  const rows = [tipRow('Portfolio', signedPct(day.portfolio)), tipRow('S&P 500', signedPct(day.benchmark))];
  if (num(day.portfolio) && num(day.benchmark)) rows.push(tipRow('Difference', signedPct(day.portfolio - day.benchmark)));
  if (day.selection) rows.push(tipRow('Selection from', day.selection.date));
  return tipHtml(calDate(day.date), rows, day.picks.length ? day.picks.map(p => p.symbol + ' ' + signedPct(p.change)).join(' · ') : 'No selection was in force on this day.');
}
/* one weekday tile: day number, the portfolio return as the headline, the S&P 500 under it, tinted by the size of the move */
function calCell(date, info, today) {
  const n = String(Number(date.slice(8)));
  if (!info) return h('div', { class: 'cal-cell ' + (date > today ? 'future' : 'closed') }, h('span', { class: 'cal-n' }, n), h('span', { class: 'cal-tag' }, tr(date > today ? '' : 'Market closed')));
  if (!info.selection) return hoverTip(h('div', { class: 'cal-cell nosel' }, h('span', { class: 'cal-n' }, n), h('span', { class: 'cal-tag' }, tr('No selection yet'))), () => calTip(info));
  const r = info.portfolio, dir = num(r) && r !== 0 ? (r > 0 ? 'up' : 'down') : 'flat', beat = num(r) && num(info.benchmark) && r > info.benchmark;
  const cell = h('button', { type: 'button', class: 'cal-cell day ' + dir + (CAL.selected === info.date ? ' sel' : '') + (date === today ? ' today' : ''),
    onclick: () => { CAL.selected = CAL.selected === info.date ? null : info.date; App.render(); } },
    h('div', { class: 'cal-top' }, h('span', { class: 'cal-n' }, n), beat ? h('span', { class: 'cal-beat', title: tr('Ahead of the S&P 500') }, '▲') : null),
    h('b', { class: 'cal-v notr' }, num(r) ? signedPct(r) : '—'),
    h('span', { class: 'cal-spx notr' }, 'S&P ', num(info.benchmark) ? signedPct(info.benchmark) : '—'));
  cell.style.setProperty('--t', calTint(r) + '%'); if (calTint(r) >= 50) cell.classList.add('strong');
  return hoverTip(cell, () => calTip(info));
}
function calWeek(dates, days) {
  const list = dates.map(d => days[d]).filter(x => x && num(x.portfolio));
  if (!list.length) return h('div', { class: 'cal-week empty' }, h('small', null, tr('Week')), h('b', null, '—'));
  const p = calCompound(list.map(x => x.portfolio)), b = calCompound(list.map(x => x.benchmark));
  const el = h('div', { class: 'cal-week ' + (p >= 0 ? 'up' : 'down') }, h('small', null, tr('Week')), h('b', { class: 'notr' }, signedPct(p)), h('span', { class: 'cal-spx notr' }, 'S&P ', num(b) ? signedPct(b) : '—'));
  el.style.setProperty('--t', calTint(p / 2.5) + '%'); if (calTint(p / 2.5) >= 50) el.classList.add('strong');
  return hoverTip(el, () => tipHtml('Week', [tipRow('Portfolio', signedPct(p)), tipRow('S&P 500', signedPct(b)), tipRow('Trading days', String(list.length))], 'Daily returns compounded.'));
}
/* the stocks of one day, as diverging bars */
function calDayPanel(day) {
  if (!day) return card('Day', null, h('div', { class: 'empty' }, tr('Click a day to see its stocks.')), null, 'c4 cal-panel');
  const picks = [...day.picks].sort((a, b) => (b.change ?? -9) - (a.change ?? -9)), max = Math.max(0.005, ...picks.map(p => Math.abs(p.change || 0)));
  const diff = num(day.portfolio) && num(day.benchmark) ? day.portfolio - day.benchmark : null;
  return card(calDate(day.date), day.selection ? tr('Selection from') + ' ' + calDate(day.selection.date, { day: 'numeric', month: 'short' }) : tr('No selection was in force on this day.'), h('div', { class: 'cal-panel-body' },
    h('div', { class: 'cal-big' }, h('div', null, h('small', null, tr('Portfolio')), h('b', { class: 'notr ' + plClass(day.portfolio) }, num(day.portfolio) ? signedPct(day.portfolio) : '—')),
      h('div', null, h('small', null, 'S&P 500'), h('b', { class: 'notr ' + plClass(day.benchmark) }, num(day.benchmark) ? signedPct(day.benchmark) : '—')),
      h('div', null, h('small', null, tr('Difference')), h('b', { class: 'notr ' + plClass(diff) }, num(diff) ? signedPct(diff) : '—'))),
    h('div', { class: 'cal-picks' }, picks.map(p => h('div', { class: 'cal-pick' }, logoEl(p.symbol, 22), h('b', { class: 'notr' }, p.symbol),
      h('div', { class: 'cal-bar' }, num(p.change) ? h('i', { class: p.change >= 0 ? 'up' : 'down', style: { width: (Math.abs(p.change) / max * 50) + '%' } }) : null),
      h('span', { class: 'notr ' + plClass(p.change) }, num(p.change) ? signedPct(p.change) : '—'))))), null, 'c4 cal-panel');
}
/* the month's cumulative return, portfolio vs S&P 500, drawn with the same chart library as the card backs */
function calChart(list) {
  const box = h('div', { class: 'cal-chart' });
  if (list.length < 2 || typeof LightweightCharts === 'undefined') return h('div', { class: 'empty small' }, tr('The chart needs at least two trading days.'));
  requestAnimationFrame(() => {
    if (!box.isConnected) return;
    const muted = cssVar('--muted', '#888'), line = cssVar('--line', '#e5e5e5');
    const chart = LightweightCharts.createChart(box, { autoSize: true, layout: { background: { color: 'transparent' }, textColor: muted, fontFamily: getComputedStyle(document.body).fontFamily, fontSize: 10, attributionLogo: true },
      grid: { vertLines: { visible: false }, horzLines: { color: line } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, fixLeftEdge: true, fixRightEdge: true },
      handleScroll: false, handleScale: false, localization: { locale: I18N.locale, priceFormatter: v => (v >= 0 ? '+' : '−') + nf(Math.abs(v), 1) + '%' } });
    let p = 1, b = 1;
    const pts = list.map(d => { p *= 1 + d.portfolio; b *= 1 + (num(d.benchmark) ? d.benchmark : 0); const time = Date.parse(d.date + 'T00:00:00Z') / 1000; return { time, p: (p - 1) * 100, b: (b - 1) * 100 }; });
    const c = pts.at(-1).p >= 0 ? cssVar('--good', '#2b8a4b') : cssVar('--bad', '#b3261e');
    const portfolio = chart.addAreaSeries({ lineColor: c, topColor: withAlpha(c, .25), bottomColor: withAlpha(c, 0), lineWidth: 2, title: tr('Portfolio'), priceLineVisible: false });
    const spx = chart.addLineSeries({ color: withAlpha(muted, .9), lineWidth: 2, lineStyle: LightweightCharts.LineStyle.Dashed, title: 'S&P 500', priceLineVisible: false });
    portfolio.setData(pts.map(x => ({ time: x.time, value: x.p }))); spx.setData(pts.map(x => ({ time: x.time, value: x.b })));
    portfolio.createPriceLine({ price: 0, color: withAlpha(muted, .5), lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dotted, axisLabelVisible: false });
    chart.timeScale().fitContent();
  });
  return box;
}

Views.calendar = () => {
  loadSimulations();
  const heading = card('Returns calendar', 'Each trading day shows the equal-weighted price return of the strategy\u2019s selection in force that day (the latest one made on an earlier date), with the S&P 500 under it. Green for a gain, red for a loss; the stronger the colour, the bigger the move. Click a day for its stocks.',
    h('div', { class: 'seg' }, CAL_PRESETS().map(([key, label]) => h('button', { class: CAL.preset === key ? 'on' : '', onclick: () => { CAL.preset = key; CAL.selected = null; App.render(); } }, tr(label)))));
  if (SIM_VIEW.error) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, SIM_VIEW.error)));
  if (!SIM_VIEW.history || !SIM_VIEW.market) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Loading the history…'))));
  if (!CAL_PRESETS().some(([k]) => k === CAL.preset)) CAL.preset = 'default';
  const days = calDays(SIM_VIEW.history, SIM_VIEW.market, CAL.preset), dates = Object.keys(days).sort();
  if (!dates.length) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('No trading days with prices are available yet.'))));
  const withReturn = dates.filter(d => num(days[d].portfolio));
  const months = [...new Set(withReturn.map(calMonthOf))];
  const month = CAL.month && months.includes(CAL.month) ? CAL.month : (months.at(-1) || calMonthOf(dates.at(-1)));
  const today = new Date().toISOString().slice(0, 10);
  const [y, m] = month.split('-').map(Number), daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  /* weekday rows (Mon–Fri) with a weekly total; weekends carry no market close */
  const rows = []; let week = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const date = month + '-' + String(d).padStart(2, '0'), wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (wd === 0 || wd === 6) { if (wd === 0 && week.length) { rows.push(week); week = []; } continue; }
    week.push(date);
  }
  if (week.length) rows.push(week);
  const grid = h('div', { class: 'cal-grid' }, ...[1, 2, 3, 4, 5].map(i => h('div', { class: 'cal-wd' }, DAYS3[i])), h('div', { class: 'cal-wd' }, tr('Week')));
  rows.forEach((wk, k) => {
    const lead = (new Date(wk[0] + 'T12:00:00Z').getUTCDay() + 6) % 7;   // the first week starts mid-week
    for (let i = 0; i < lead; i++) grid.append(h('div', { class: 'cal-cell blank' }));
    wk.forEach(date => grid.append(calCell(date, days[date], today)));
    for (let i = lead + wk.length; i < 5; i++) grid.append(h('div', { class: 'cal-cell blank' }));
    grid.append(calWeek(wk, days));
  });
  /* the month in numbers: compounded returns over the days with a selection */
  const md = withReturn.filter(d => calMonthOf(d) === month).map(d => days[d]);
  const mP = calCompound(md.map(x => x.portfolio)), mB = calCompound(md.map(x => x.benchmark)), wins = md.filter(x => x.portfolio > 0).length;
  const best = md.reduce((a, x) => (!a || x.portfolio > a.portfolio ? x : a), null), worst = md.reduce((a, x) => (!a || x.portfolio < a.portfolio ? x : a), null);
  let streak = 0; const lastDir = md.length ? Math.sign(md.at(-1).portfolio) : 0;
  for (let i = md.length - 1; i >= 0 && Math.sign(md[i].portfolio) === lastDir && lastDir; i--) streak++;
  const monthName = new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(I18N.locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const mi = months.indexOf(month);
  const go = mo => { CAL.month = mo; CAL.selected = null; App.render(); };
  const nav = h('div', { class: 'cal-nav' },
    h('button', { class: 'btn sm ghost', disabled: mi <= 0 ? true : null, onclick: () => go(months[mi - 1]) }, icon('left', 14)),
    h('b', { class: 'notr cal-title' }, monthName.charAt(0).toUpperCase() + monthName.slice(1)),
    h('button', { class: 'btn sm ghost', disabled: mi >= months.length - 1 ? true : null, onclick: () => go(months[mi + 1]) }, icon('right', 14)),
    h('span', { class: 'sp' }),
    h('div', { class: 'cal-months' }, months.map(mo => { const r = calCompound(withReturn.filter(d => calMonthOf(d) === mo).map(d => days[d].portfolio));
      const label = new Date(mo + '-15T12:00:00Z').toLocaleDateString(I18N.locale, { month: 'short', timeZone: 'UTC' });
      return h('button', { type: 'button', class: 'cal-mo' + (mo === month ? ' on' : '') + ' ' + plClass(r), onclick: () => go(mo) }, h('span', { class: 'notr' }, label), h('b', { class: 'notr' }, signedPct(r))); })));
  const ring = (part, total) => { const f = total ? part / total : 0; return h('span', { class: 'cal-ring', style: { background: `conic-gradient(var(--good) ${f * 360}deg, color-mix(in srgb,var(--bad) 55%,transparent) 0)` } }); };
  const stat = (label, value, sub) => h('div', { class: 'cal-stat' }, h('small', null, tr(label)), h('div', { class: 'cal-stat-v' }, value), sub ? h('span', { class: 'muted small' }, sub) : null);
  const summary = h('div', { class: 'cal-summary' },
    stat('Month return', h('b', { class: 'notr ' + plClass(mP) }, num(mP) ? signedPct(mP) : '—'), h('span', null, 'S&P 500 ', calPct(mB))),
    stat('Difference', h('b', { class: 'notr ' + plClass(num(mP) && num(mB) ? mP - mB : null) }, num(mP) && num(mB) ? signedPct(mP - mB) : '—'), tr('vs the S&P 500, same days')),
    stat('Green days', h('span', { class: 'cal-ring-wrap' }, ring(wins, md.length), h('b', { class: 'notr' }, wins + ' / ' + md.length)), md.length ? nf(wins / md.length * 100, 0) + '% ' + tr('of the days') : ''),
    stat('Best day', h('b', { class: 'notr positive' }, best ? signedPct(best.portfolio) : '—'), best ? calDate(best.date, { weekday: 'short', day: 'numeric', month: 'short' }) : ''),
    stat('Worst day', h('b', { class: 'notr negative' }, worst ? signedPct(worst.portfolio) : '—'), worst ? calDate(worst.date, { weekday: 'short', day: 'numeric', month: 'short' }) : ''),
    stat('Streak', h('b', { class: 'notr ' + (lastDir > 0 ? 'positive' : lastDir < 0 ? 'negative' : '') }, streak ? streak + ' ' + tr(streak === 1 ? 'day' : 'days') : '—'), lastDir > 0 ? tr('green in a row') : lastDir < 0 ? tr('red in a row') : ''));
  const legend = h('div', { class: 'cal-legend muted small' }, h('span', null, '−2%'), h('i', { class: 'cal-scale' }), h('span', null, '+2%'),
    h('span', { class: 'sp' }), h('span', { class: 'cal-beat' }, '▲'), ' ', tr('ahead of the S&P 500'), h('span', { class: 'cal-key nosel' }), tr('no selection yet'), h('span', { class: 'cal-key closed' }), tr('market closed'));
  const selDay = (CAL.selected && days[CAL.selected]) || md.at(-1) || null;
  return h('div', null, heading, appliedBanner(),
    CAL.preset === 'applied' ? h('p', { class: 'banner' }, tr('Days before the date you applied the list show how these companies moved before you chose them: useful for behaviour, not a track record.')) : null,
    h('section', { class: 'card c12 cal-card' }, nav, summary, grid, legend),
    h('div', { class: 'grid mt' }, card('Month so far', 'Cumulative return of the daily selections, compounded, against the S&P 500 on the same days', calChart(md), null, 'c8'), calDayPanel(selDay)),
    h('p', { class: 'muted small mt' }, tr('Price return from daily closes only; days without a market close or without a prior selection are grey. Dividends, fees and taxes are excluded. Not investment advice.')));
};
