'use strict';
/* ================= Top 10 returns: one entry per day per preset (automatic), plus the user's own saves ================= */
const HIST = { data: null, market: null, error: '', preset: 'default', open: null };
const MINE_KEY = 'dashivo-sp500-top10-saved';
/* the selection strategies come with the history (top10_history.STRATEGIES); this copy only serves an older published file */
const STRATEGY_FALLBACK = [
  { id: 'default', name: 'Default Top 10', picks: 10, ranking: 'proximity', rules: { distance: 12, analysts: 12, sell: 0, under: 2, hold: 2 } },
  { id: 'excel', name: 'Excel Top 10', picks: 10, ranking: 'proximity', rules: { distance: 12, analysts: 12, sell: 0, under: 2 } },
  { id: 'top5', name: 'Top 5 Investitii', picks: 5, ranking: 'proximity', rules: { sell: 0, hold: 1, positive: 15, consensus: 'BUY', gap_min: 0 } }];
const baseStrategies = () => HIST.data?.strategies || (typeof SIM_VIEW !== 'undefined' && SIM_VIEW.history?.strategies) || STRATEGY_FALLBACK;
const strategyList = () => { const a = applied(); return a ? [...baseStrategies(), { id: 'applied', name: 'My filtered list', picks: a.items.length, ranking: a.ranking, rules: {} }] : baseStrategies(); };
const strategyOf = id => strategyList().find(s => s.id === id);
const strategyPicks = (id, items) => (items || []).slice(0, strategyOf(id)?.picks || 10);
const histKeep = r => ({ symbol: r.symbol, company: r.company, sector: r.sector, price: r.price, gap: r.gap, upside: r.upside, weighted: r.weighted, support: r.support, distance: r.distance, total: r.total });
const mySaves = () => (store.get(MINE_KEY, []) || []).filter(x => x && Array.isArray(x.items));
/* every rule of a strategy in plain words; {v} is the rule's value */
const RULE_TEXT = { distance: 'Price at most {v}% above its 52-week low', analysts: 'At least {v} analysts cover the stock', sell: 'At most {v} Sell (strong sell) recommendations',
  under: 'At most {v} Underperform recommendations', hold: 'At most {v} Hold recommendations', positive: 'At least {v} Buy + Strong Buy recommendations',
  consensus: 'Yahoo Finance consensus is {v}', gap_min: 'Minimum analyst target available (proximity at least {v}%)' };
const RANKING_TEXT = { proximity: 'Ranked by proximity to the lowest analyst target (closest first), then by the weighted score 1.5 × Strong Buy + Buy, then by the distance from the 52-week low.' };
const ruleText = (key, v) => key === 'sell' && v === 0 ? tr('No Sell (strong sell) recommendation') : tr(RULE_TEXT[key] || key + ' {v}').replace('{v}', v);
/* save the Top 10 of the current filters on this device */
function saveTop10() {
  const sel = selection(); if (!sel) return;
  const top = ranked(sel).slice(0, 10);
  if (!top.length) { toast('No valid ranking values.'); return; }
  const label = activeCriteria().filter(c => c.chip).map(c => { const [l, v] = c.chip(UI.f); return tr(l) + ' ' + v; }).join(' · ');   // saved in the current language
  const now = new Date();
  store.set(MINE_KEY, [{ date: now.toISOString().slice(0, 10), at: now.toISOString(), report: DATA.source, label, ranking: UI.ranking, matches: sel.length, items: top.map(histKeep) }, ...mySaves()].slice(0, 200));
  toast('Top 10 saved in the history');
}
async function loadHistory() {
  if (HIST.data || HIST.loading) return;
  HIST.loading = true;
  const market = window.dashboardRunToken ? runRequest('/api/market-history').catch(() => null) : Promise.resolve(null);   // only for the S&P 500 comparison; fetched in parallel
  try { HIST.data = window.dashboardRunToken ? await runRequest('/api/top10-history') : { days: [] }; } catch (e) { HIST.error = e.message; HIST.data = { days: [] }; }
  if (App.route() === 'history') App.render();   // the strategies show at once, the S&P 500 columns when the closes arrive
  HIST.market = await market;
  HIST.loading = false;
  if (App.route() === 'history') App.render();
}
/* entries of one strategy, newest first: [{date, at, report, matches, universe, label?, items}]; items = the strategy's picks only */
function histEntries(id = HIST.preset) {
  if (id === 'mine') return mySaves().map(x => ({ ...x, own: true }));
  if (id === 'applied') return applied() ? [applied()] : [];
  return (HIST.data?.days || []).filter(d => d.presets?.[id]).map(d => ({ date: d.date, at: d.at, report: d.report, universe: d.universe, ...d.presets[id], items: strategyPicks(id, d.presets[id].items) }));
}
const sinceThen = r => { const live = LIVE.prices[r.symbol]; return num(live) && r.price > 0 ? live / r.price - 1 : null; };
const avg = list => { const v = list.filter(num); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const weekday = d => new Date(d + 'T12:00:00').toLocaleDateString(I18N.locale, { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' });

/* S&P 500 since a selection day: latest close / close on or before that day − 1 (as the simulations) */
function spxSince(day) {
  const m = HIST.market, v = m?.series?.['^GSPC'], d = m?.dates; if (!v || !d) return null;
  let start = null, end = null;
  for (let i = d.length - 1; i >= 0; i--) { if (end == null && num(v[i]) && v[i] > 0) end = v[i]; if (d[i] <= day && num(v[i]) && v[i] > 0) { start = v[i]; break; } }
  return start && end ? end / start - 1 : null;
}
/* one strategy's record since it started: day averages, the S&P 500 over the same days, hit rates */
function strategyStats(id) {
  const entries = histEntries(id).filter(e => e.items.length);
  const days = entries.map(e => ({ e, avg: avg(e.items.map(sinceThen)), spx: spxSince(e.date) }));
  const picks = entries.flatMap(e => e.items.map(sinceThen)).filter(num);
  const both = days.filter(x => num(x.avg) && num(x.spx));
  const a = avg(days.map(x => x.avg)), sp = both.length ? avg(both.map(x => x.spx)) : null;
  return { id, entries, days, avg: a, spx: sp, diff: both.length ? avg(both.map(x => x.avg - x.spx)) : null, beat: both.filter(x => x.avg > x.spx).length, compared: both.length,
    profit: picks.length ? picks.filter(c => c > 0).length / picks.length : null, latest: days[0] || null };
}
function strategyCriteria(id, entries) {
  if (id === 'applied') return card('How the stocks are chosen', 'The companies that passed your filters when you pressed the button on Top. They stay fixed until you press it again; results count from that day.',
    applied()?.label ? h('p', { class: 'notr' }, applied().label) : null, null, 'c12');
  if (id === 'mine') return card('How the stocks are chosen', 'Each save keeps the filters that were active on Top when you saved it; they are written above its stocks below.', null, null, 'c12');
  const s = strategyOf(id), universe = entries.find(e => num(e.universe))?.universe;
  const preset = typeof PRESETS !== 'undefined' && PRESETS.find(p => p.id === id);
  return card('How the stocks are chosen', null, h('div', { class: 'strat-how' },
    h('ol', { class: 'strat-rules' }, Object.entries(s.rules || {}).map(([k, v]) => h('li', null, ruleText(k, v)))),
    h('p', null, icon('trend', 14), ' ', tr(RANKING_TEXT[s.ranking] || s.ranking)),
    h('p', null, icon('check', 14), ' ', tr('The first {n} stocks of the ranking are the picks of the day.').replace('{n}', s.picks)),
    h('p', { class: 'muted small' }, tr('Applied after every research run to the whole S&P 500 report of that day') + (universe ? ' (' + universe + ' ' + tr('stocks') + ')' : '') + '. ' + tr('The day\u2019s last run is kept.')),
    preset ? btn('Apply these filters on Top', 'filter', () => { applyPreset(preset.f(), preset.ranking); App.go('top10'); }, 'sm ghost') : null), null, 'c12');
}

Views.history = () => {
  loadHistory();
  const groups = [...strategyList().map(s => [s.id, s.name]), ['mine', 'My saves']];
  if (!groups.some(([k]) => k === HIST.preset)) HIST.preset = groups[0][0];
  const head = card('Top returns', 'Every selection strategy, how it chooses its stocks and how its picks have done since the day they were chosen. Recorded automatically after every research run (once a day online); “My saves” are the lists you saved on this device.',
    h('div', { class: 'row' }, h('span', { class: 'sp' }), btn('Simulation results', 'trend', () => App.go('simulations'), 'sm ghost'), btn('Save current Top 10', 'plus', () => { saveTop10(); App.render(); }, 'sm')));
  if (!HIST.data) return h('div', null, head, card(null, null, h('div', { class: 'empty' }, 'Loading the history…')));
  /* comparison of all strategies; a row opens that strategy below */
  const stats = groups.map(([id, name]) => ({ name, ...strategyStats(id) }));
  const pct = (v, cls) => h('span', { class: 'notr ' + (cls ? plClass(v) : '') }, num(v) ? signedPct(v) : '—');
  const cmp = card('Strategies compared', 'Average change since selection of each strategy\u2019s daily picks (live price vs the price that day), against the S&P 500 over the same days. Click a strategy for its criteria and days.',
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'sp-tbl strat-tbl' },
      h('thead', null, h('tr', null, ['Strategy', 'Picks a day', 'Days', 'Average since selection', 'S&P 500 same days', 'Difference', 'Days ahead of the S&P 500', 'Picks in profit', 'Latest day'].map(t => h('th', null, tr(t))))),
      h('tbody', null, stats.map(st => h('tr', { class: 'company-row' + (st.id === HIST.preset ? ' selected' : ''), onclick: () => { HIST.preset = st.id; HIST.open = null; App.render(); } },
        h('td', null, h('b', null, tr(st.name)), st.id === HIST.preset ? h('span', { class: 'badge strat-open', style: { '--c': 'var(--accent)' } }, tr('open')) : null),
        h('td', { class: 'notr' }, st.id === 'mine' ? '≤ 10' : String(strategyOf(st.id)?.picks ?? '—')), h('td', { class: 'notr' }, String(st.entries.length)),
        h('td', null, pct(st.avg, true)), h('td', null, pct(st.spx, true)), h('td', null, h('b', null, pct(st.diff, true))),
        h('td', { class: 'notr' }, st.compared ? st.beat + ' / ' + st.compared : '—'), h('td', { class: 'notr' }, num(st.profit) ? nf(st.profit * 100, 0) + '%' : '—'),
        h('td', null, st.latest ? h('span', null, pct(st.latest.avg, true), h('small', { class: 'muted notr' }, ' · ' + st.latest.e.date)) : '—'))))),
      h('p', { class: 'muted small' }, tr('A new strategy appears here automatically once it is added to the research.'))), null, 'c12');

  const entries = histEntries(), sel = stats.find(st => st.id === HIST.preset);
  const how = strategyCriteria(HIST.preset, entries);
  if (!entries.length) return h('div', null, head, cmp, how, card(null, null, h('div', { class: 'empty' }, HIST.preset === 'mine' ? 'No saved Top 10 yet. Use “Save current Top 10” here or on Top.' : 'No days recorded yet.')));
  /* the open strategy: how its picks did since the day they were selected (live price now vs price that day) */
  const dayAvg = entries.map(e => avg(e.items.map(sinceThen)));
  const all = entries.flatMap(e => e.items.map(r => ({ ...r, date: e.date, chg: sinceThen(r) }))).filter(r => num(r.chg));
  const best = all.reduce((a, r) => (!a || r.chg > a.chg ? r : a), null), worst = all.reduce((a, r) => (!a || r.chg < a.chg ? r : a), null);
  const freq = {}; entries.forEach(e => e.items.forEach(r => { (freq[r.symbol] = freq[r.symbol] || []).push(e.date); }));
  const topFreq = Object.entries(freq).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, 10);
  const name = tr(groups.find(([k]) => k === HIST.preset)[1]);
  const kpis = h('div', { class: 'kpis' },
    kpi(tr('Days recorded'), String(entries.length), h('span', { class: 'notr' }, entries[entries.length - 1].date + ' → ' + entries[0].date)),
    kpi(tr('Average since selection'), h('span', { class: plClass(avg(dayAvg)) }, signedPct(avg(dayAvg))), num(sel?.spx) ? h('span', null, tr('S&P 500 same days') + ' ', h('b', { class: 'notr ' + plClass(sel.spx) }, signedPct(sel.spx))) : tr('live price vs price on the day')),
    kpi(tr('Best pick'), best ? best.symbol : '—', best ? h('span', null, h('span', { class: 'positive notr' }, signedPct(best.chg)), ' · ', h('span', { class: 'notr' }, best.date)) : '—'),
    kpi(tr('Weakest pick'), worst ? worst.symbol : '—', worst ? h('span', null, h('span', { class: 'negative notr' }, signedPct(worst.chg)), ' · ', h('span', { class: 'notr' }, worst.date)) : '—'),
    kpi(tr('Distinct stocks'), String(Object.keys(freq).length), tr('across all recorded days')));
  const freqCard = card('Most frequent', 'Hover a bar for the days', barList(topFreq.map(([sym, days]) => ({ label: sym, logo: true, value: days.length,
    tip: tipHtml(sym, [tipRow('Days in the Top 10', String(days.length)), tipRow('Since then', signedPct(sinceThen({ symbol: sym, price: entries.find(e => e.date === days[days.length - 1]).items.find(r => r.symbol === sym).price })))], days.join(', ')) })),
    { fmt: v => v + ' ' + tr(v === 1 ? 'one day' : 'days') }), null, 'c5');
  const trend = card('Change since selection', 'Each bar = the stocks selected that day, live price now vs their price then', barList(entries.slice(0, 15).map((e, i) => { const sp = spxSince(e.date); return {
    label: e.date.slice(5), value: (dayAvg[i] ?? 0) * 100, color: dayAvg[i] < 0 ? 'var(--bad)' : 'var(--good)',
    tip: tipHtml(weekday(e.date), [tipRow('Stocks', String(e.items.length)), tipRow('Average since selection', signedPct(dayAvg[i])), tipRow('S&P 500 same days', signedPct(sp))], e.items.map(r => r.symbol).join(', ')) }; }), { fmt: v => (v >= 0 ? '+' : '−') + nf(Math.abs(v), 1) + '%' }), null, 'c7');
  const dayCard = (e, i) => {
    const key = e.at || e.date, open = HIST.open === key, sp = e.own ? spxSince(e.date) : spxSince(e.date);
    const chips = h('div', { class: 'hist-chips' }, e.items.map((r, k) => { const c = sinceThen(r);
      return hoverTip(h('span', { class: 'hist-chip ' + plClass(c) }, h('b', null, k + 1), logoEl(r.symbol, 18), h('span', { class: 'notr' }, r.symbol)),
        () => tipHtml(r.symbol + ' · ' + r.company, [tipRow('Price that day', usd(r.price)), tipRow('Live price', usd(LIVE.prices[r.symbol])), tipRow('Since then', signedPct(c)), tipRow('Min. target proximity', pctf(r.gap))])); }));
    const table = open ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl' },
      h('thead', null, h('tr', null, ['#', 'Symbol', 'Sector', 'Price that day', 'Live price', 'Since then', 'Min. target proximity', 'Upside', 'Score'].map(t => h('th', null, t)))),
      h('tbody', null, e.items.map((r, k) => { const c = sinceThen(r);
        return h('tr', null, h('td', null, String(k + 1)), h('td', null, h('div', { class: 'sym-cell' }, logoEl(r.symbol, 22), h('div', null, h('b', { class: 'notr' }, r.symbol), h('div', { class: 'muted small notr' }, r.company)))),
          h('td', null, sectorIcon(r.sector, 13), ' ', h('span', { class: 'notr' }, r.sector)), h('td', { class: 'notr' }, usd(r.price)), h('td', { class: 'notr' }, usd(LIVE.prices[r.symbol])),
          h('td', { class: 'notr' }, h('span', { class: 'plpill ' + plClass(c) }, signedPct(c))), h('td', { class: 'notr' }, pctf(r.gap)), h('td', { class: 'notr' }, pctf(r.upside)), h('td', { class: 'notr' }, nf(r.weighted))); })))) : null;
    return h('article', { class: 'card hist-day' + (open ? ' open' : '') },
      h('div', { class: 'hist-head', onclick: () => { HIST.open = open ? null : key; App.render(); } },
        h('div', null, h('b', { class: 'notr hist-date' }, weekday(e.date)), h('div', { class: 'muted small notr' }, (e.own ? new Date(e.at).toLocaleTimeString(I18N.locale, { hour: '2-digit', minute: '2-digit' }) + ' · ' : '') + (e.report || '') + ' · ' + e.matches + ' ' + tr('matches'))),
        h('span', { class: 'sp' }), num(sp) ? h('div', { class: 'hist-avg' }, h('small', null, 'S&P 500'), h('b', { class: 'notr ' + plClass(sp) }, signedPct(sp))) : null,
        h('div', { class: 'hist-avg' }, h('small', null, 'Since selection'), h('b', { class: 'notr ' + plClass(dayAvg[i]) }, signedPct(dayAvg[i]))),
        e.own ? h('button', { class: 'chip-x', title: tr('Delete'), onclick: ev => { ev.stopPropagation(); store.set(MINE_KEY, mySaves().filter(x => x.at !== e.at)); App.render(); } }, '×') : null,
        icon(open ? 'up' : 'down', 16)),
      e.label ? h('p', { class: 'muted small notr' }, e.label) : null, chips, table);
  };
  return h('div', null, head, appliedBanner(), cmp, h('h3', { class: 'strat-title mt' }, name), how, kpis, h('div', { class: 'grid mt' }, trend, freqCard), h('div', { class: 'hist-list mt' }, entries.map(dayCard)),
    h('p', { class: 'muted small mt' }, 'Prices “that day” are the report prices; “since then” compares them with the current live price. The S&P 500 uses daily closes from the close on or before the selection day to the latest close. Informational, not investment advice.'));
};
