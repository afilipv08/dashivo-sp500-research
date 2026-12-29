'use strict';
/* ================= Decision pages: Today, one stock on one screen, the signal scorecard, position risk and portfolio risk =================
   They only put together data the site already has; a figure that no source returned is shown as "—". */
Object.assign(ICONS, { sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',
  sheet: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>', target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/>' });
const DEC_PAGES = ['today', 'stock', 'scorecard', 'risk', 'portrisk'];
const DEC_PUBLISHED = 'https://afilipv08.github.io/dashivo-sp500-research/data/';
const DEC_KEY = 'dashivo-sp500-decision';
const DEC = Object.assign({ symbol: 'AAPL', strategy: 'default', source: 'signals', period: 'open', pfSource: 'favorites', pfText: 'AAPL 1000, MSFT 1000, JPM 1000',
  calc: { capital: 1000, riskPct: 1, entry: '', stop: '', target: '', type: 'stock', commission: 1, fx: 0, overnight: 0, days: 5, withdraw: false } }, store.get(DEC_KEY, {}) || {});
const decSave = () => store.set(DEC_KEY, DEC);
const decChange = () => { decSave(); hideTip(); App.render(); };

/* ---------- data: each file is fetched once, then the page redraws ---------- */
const DEC_FILE = {}, DEC_STATE = {};
const decFile = name => fetch((window.dashboardStatic ? 'data/' : DEC_PUBLISHED) + name + '?t=' + Date.now(), { cache: 'no-store' }).then(r => { if (!r.ok) throw Error(String(r.status)); return r.json(); });
const DEC_SOURCES = {
  tech: [() => TECH.data, d => { TECH.data = d; }, () => runRequest('/api/technical')],
  fund: [() => FUND.data, d => { FUND.data = d; }, () => runRequest('/api/fundamentals')],
  val: [() => INTRINSIC.data, d => { INTRINSIC.data = d; INTRINSIC.loaded = true; }, () => runRequest('/api/valuation')],
  sig: [() => SIG.data, d => { SIG.data = d; }, () => runRequest('/api/signals')],
  fg: [() => FG.data, d => { FG.data = d; }, () => runRequest('/api/fear-greed')],
  market: [() => DEC_FILE.market, d => { DEC_FILE.market = d; }, () => runRequest('/api/market-history')],
  top10: [() => DEC_FILE.top10, d => { DEC_FILE.top10 = d; }, () => runRequest('/api/top10-history')],
  insights: [() => DEC_FILE.insights, d => { DEC_FILE.insights = d; }, () => decFile('stock_insights.json')],
  calendar: [() => DEC_FILE.calendar, d => { DEC_FILE.calendar = d; }, () => decFile('macro_calendar.json')],
  scorecard: [() => DEC_FILE.scorecard, d => { DEC_FILE.scorecard = d; }, () => decFile('scorecard.json')],
  portfolio: [() => PORT.data, () => { }, () => loadPortfolio()]
};
/* asks for what is missing; returns true while something is still on the way */
function decNeed(...names) {
  let waiting = false;
  for (const name of names) {
    const [get, set, load] = DEC_SOURCES[name];
    if (get() || DEC_STATE[name] === 'failed' || DEC_STATE[name] === 'done') continue;
    waiting = true;
    if (DEC_STATE[name] === 'loading') continue;
    DEC_STATE[name] = 'loading';
    Promise.resolve().then(load).then(d => { if (d) set(d); DEC_STATE[name] = 'done'; }, () => { DEC_STATE[name] = 'failed'; })
      .finally(() => { const typing = document.activeElement?.closest?.('#view') && /INPUT|TEXTAREA/.test(document.activeElement.tagName); if (DEC_PAGES.includes(App.route()) && !typing) App.render(); });
  }
  return waiting;
}
const decLoading = waiting => waiting ? h('p', { class: 'muted small' }, tr('Some figures are still loading…')) : null;
const decRow = symbol => universe().find(r => r.symbol === symbol) || null;
const decDate = s => s ? D.fmt(String(s).slice(0, 10)) : '—';
const decDays = s => s ? D.diff(String(s).slice(0, 10), D.today()) : null;
const decIn = n => n === 0 ? tr('today') : n === 1 ? tr('tomorrow') : tr('in {n} days').replace('{n}', n);
const decCloses = symbol => (DEC_FILE.market?.series?.[symbol] || []);
function decChangeOver(symbol, sessions) {
  const v = decCloses(symbol).filter(num); if (v.length < 2) return null;
  const from = v[Math.max(0, v.length - 1 - sessions)];
  return from ? v[v.length - 1] / from - 1 : null;
}
const decPct = (v, digits = 1) => num(v) ? nf(v * 100, digits) + '%' : '—';
const decSigned = v => h('span', { class: 'notr ' + plClass(v) }, num(v) ? signedPct(v) : '—');
const decOpen = symbol => { DEC.symbol = symbol; decSave(); hideTip(); App.go('stock'); scrollTo(0, 0); };
const decTicker = symbol => h('button', { type: 'button', class: 'dec-link notr', title: tr('Open the stock sheet'), onclick: e => { e.stopPropagation(); decOpen(symbol); } }, symbol);
const decFact = (label, value, sub) => h('div', { class: 'tf' }, h('small', null, tr(label)), h('b', { class: 'notr' }, value), sub ? h('small', { class: 'muted notr' }, sub) : null);
const decTable = (head, rows) => h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl dec-tbl' }, h('thead', null, h('tr', null, head.map(x => h('th', null, x ? tr(x) : '')))), h('tbody', null, rows)));
const decTone = (v, good, bad) => v == null ? 'na' : good.includes(v) ? 'good' : bad.includes(v) ? 'bad' : 'mid';

/* ================= Today ================= */
const DEC_EVENTS = {
  fed: ['Fed interest rate meeting', 'The US central bank decides on interest rates; markets often swing that day.'],
  cpi: ['US inflation (CPI)', 'Higher inflation than expected usually pushes stocks down.'],
  jobs: ['US jobs report', 'New jobs and unemployment: shows how strong the economy is.'],
  gdp: ['US GDP and consumer spending (PCE)', 'Growth of the economy and the inflation gauge the Fed watches.']
};
Views.today = () => {
  const waiting = decNeed('sig', 'fg', 'market', 'top10', 'calendar', 'insights', 'fund');
  const regime = SIG.data?.market?.regime, fear = FG.data?.current, fearCat = fear ? (FG.data.categories || []).find(c => c.key === fear.category) : null;
  const tiles = h('div', { class: 'kpis' },
    kpi(tr('Market regime'), regime ? tr(regime.label) : '—', regime ? (regime.risk ? tr('Risk per trade') + ' ' + nf(regime.risk * 100, 1) + '%' : tr('no new longs')) : ''),
    kpi('Fear & Greed', fear ? nf(fear.value, 0) : '—', fearCat ? tr(fearCat.label) : ''),
    kpi('VIX', fear?.vix ? nf(fear.vix.value, 1) : '—', tr('above 30 = fear')),
    kpi(tr('S&P 500, last session'), num(decChangeOver('^GSPC', 1)) ? signedPct(decChangeOver('^GSPC', 1)) : '—', tr('1 month') + ' ' + (num(decChangeOver('^GSPC', 21)) ? signedPct(decChangeOver('^GSPC', 21)) : '—')));
  const events = (DEC_FILE.calendar || []).filter(e => e.date >= D.today()).slice(0, 6);
  const calendar = events.length ? decTable(['Date', 'When', 'Event', 'Why it matters'], events.map(e => h('tr', null, h('td', { class: 'notr' }, decDate(e.date)), h('td', { class: 'notr' }, decIn(decDays(e.date))),
    h('td', null, h('a', { href: e.url, target: '_blank', rel: 'noopener' }, tr(DEC_EVENTS[e.key][0]))), h('td', { class: 'small muted dec-wrap' }, tr(DEC_EVENTS[e.key][1])))))
    : h('div', { class: 'empty' }, tr(DEC_FILE.calendar ? 'The calendar has no later dates; it needs updating.' : 'Loading…'));

  /* what changed in the Top 10 between the two latest research days */
  const days = [...(DEC_FILE.top10?.days || [])].sort((a, b) => a.date.localeCompare(b.date)), strategies = DEC_FILE.top10?.strategies || [];
  const strategy = strategies.some(s => s.id === DEC.strategy) ? DEC.strategy : strategies[0]?.id;
  const [prev, last] = [days[days.length - 2], days[days.length - 1]];
  let changes = h('div', { class: 'empty' }, tr(DEC_FILE.top10 ? 'Not enough research days yet.' : 'Loading…'));
  if (prev && last && strategy) {
    const picks = d => (d.presets?.[strategy]?.items || []), before = picks(prev).map(p => p.symbol), after = picks(last).map(p => p.symbol);
    const group = (label, list, cls) => h('div', { class: 'dec-group' }, h('b', { class: cls }, tr(label) + ' · ' + list.length), h('div', { class: 'chips' }, list.length ? list.map(s => h('span', { class: 'chip' }, decTicker(s))) : h('span', { class: 'muted' }, '—')));
    changes = h('div', null, h('div', { class: 'chips' }, strategies.map(s => h('button', { type: 'button', class: 'chip tog' + (s.id === strategy ? ' on' : ''), onclick: () => { DEC.strategy = s.id; decChange(); } }, tr(s.name)))),
      h('p', { class: 'muted small notr' }, decDate(prev.date) + ' → ' + decDate(last.date)),
      group('Entered', after.filter(s => !before.includes(s)), 'positive'), group('Left', before.filter(s => !after.includes(s)), 'negative'), group('Stayed', after.filter(s => before.includes(s)), ''));
  }

  const fav = Object.keys(favorites());
  const nextOf = s => [DEC_FILE.insights?.stocks?.[s]?.next, SIG.data?.stocks?.[s]?.conclusion?.nextEarnings, fundOf(s)?.nextEarnings].find(d => d && d >= D.today()) || null;
  const favRows = fav.map(s => ({ s, next: nextOf(s), day: decChangeOver(s, 1), month: decChangeOver(s, 21) })).sort((a, b) => (a.next || '9999').localeCompare(b.next || '9999'));
  const favTable = fav.length ? decTable(['Ticker', 'Last session', '1 month', 'Next earnings'], favRows.map(x => h('tr', null, h('td', null, decTicker(x.s)), h('td', null, decSigned(x.day)), h('td', null, decSigned(x.month)),
    h('td', { class: 'notr' + (x.next && decDays(x.next) <= 14 ? ' dec-warn' : '') }, x.next ? decDate(x.next) + ' · ' + decIn(decDays(x.next)) : '—'))))
    : h('div', { class: 'empty' }, tr('No favorites yet. Open the SP500 list and click ☆ next to a stock.'));

  const moves = universe().map(r => ({ s: r.symbol, name: r.company, v: decChangeOver(r.symbol, 1) })).filter(x => num(x.v)).sort((a, b) => b.v - a.v);
  const mover = list => decTable(['Ticker', 'Company', 'Change'], list.map(x => h('tr', null, h('td', null, decTicker(x.s)), h('td', { class: 'notr small' }, x.name), h('td', null, decSigned(x.v)))));
  const session = DEC_FILE.market?.dates?.slice(-1)[0];
  return h('div', null, decLoading(waiting), tiles,
    h('div', { class: 'grid mt' },
      card('Coming up in the US', 'Official release dates; the Fed marks its dates tentative until confirmed.', calendar, null, 'c12'),
      card('What changed in the Top 10', 'Between the two latest research days.', changes, null, 'c6'),
      card('Your favorites', 'Earnings within 14 days are highlighted: prices can jump on the report.', favTable, null, 'c6'),
      card('Biggest rises', session ? tr('S&P 500 stocks, session of {date}.').replace('{date}', decDate(session)) : null, moves.length ? mover(moves.slice(0, 5)) : h('div', { class: 'empty' }, '—'), null, 'c6'),
      card('Biggest falls', null, moves.length ? mover(moves.slice(-5).reverse()) : h('div', { class: 'empty' }, '—'), null, 'c6')));
};

/* ================= One stock on one screen ================= */
function decSearch() {
  const list = h('datalist', { id: 'decSymbols' }, universe().map(r => h('option', { value: r.symbol }, r.company)));
  const input = h('input', { class: 'in dec-search', id: 'decSearch', list: 'decSymbols', placeholder: tr('Type a ticker or a company'), autocomplete: 'off', 'aria-label': tr('Type a ticker or a company') });
  const go = () => {
    const q = input.value.trim().toUpperCase(); if (!q) return;
    const hit = universe().find(r => r.symbol === q) || universe().find(r => r.company.toUpperCase().startsWith(q)) || universe().find(r => r.company.toUpperCase().includes(q));
    if (!hit) return toast(tr('No S&P 500 stock matches.'));
    DEC.symbol = hit.symbol; input.blur(); decChange();
  };
  input.addEventListener('change', go); input.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  return h('div', { class: 'row' }, input, list, btn('Show', 'play', go, 'sm'));
}
function decVerdicts(r, price) {
  const sig = sigOf(r.symbol)?.conclusion, tech = techOf(r.symbol)?.rating, fund = fundOf(r.symbol), val = valOf(r.symbol);
  const gap = val?.median && val.count >= 2 && val.confidence !== 'low' && price ? val.median / price - 1 : null;
  const rows = [
    ['Signals', sig ? sig.decision : null, sig ? sig.decision === 'BUY' ? 1 : sig.decision === 'WATCH' ? 0 : -1 : null, SIG.data && !sig ? 'Not analysed in today’s run' : 'Timing, quality, positioning and sector', 'signals'],
    ['Technical analysis', tech ? tr(tech.category) : null, tech ? Math.sign(['Strong Sell', 'Sell', 'Neutral', 'Buy', 'Strong Buy'].indexOf(tech.category) - 2) : null, 'Price trend and momentum', 'technical'],
    ['Fundamental analysis', fund ? tr(fund.category) : null, fund ? (['Strong', 'Good'].includes(fund.category) ? 1 : fund.category === 'Neutral' ? 0 : -1) : null, 'Company figures against its sector', 'fundamental'],
    ['Fair value', num(gap) ? signedPct(gap) : null, num(gap) ? (gap >= .15 ? 1 : gap <= -.15 ? -1 : 0) : null, 'Median estimate against the price', 'intrinsic']
  ];
  const known = rows.filter(x => x[2] != null), net = known.reduce((a, x) => a + x[2], 0);
  const overall = known.length < 2 ? ['Not enough signals', 'mid'] : net >= 2 ? ['Leaning positive', 'good'] : net <= -2 ? ['Leaning negative', 'bad'] : ['Mixed', 'mid'];
  return card('Verdicts', 'Same equal-weight rule as the Verdict page: +1, 0 or −1 for each, then added up.', h('div', null,
    h('div', { class: 'row' }, sigChip(overall[1], tr(overall[0])), h('span', { class: 'muted small notr' }, known.filter(x => x[2] > 0).length + ' ▲ · ' + known.filter(x => x[2] === 0).length + ' ● · ' + known.filter(x => x[2] < 0).length + ' ▼')),
    h('div', { class: 'dec-verdicts' }, rows.map(([label, value, vote, hint, route]) => h('button', { type: 'button', class: 'dec-verdict v' + (vote == null ? 'na' : vote > 0 ? 'good' : vote < 0 ? 'bad' : 'mid'), onclick: () => App.go(route) },
      h('small', null, tr(label)), h('b', { class: 'notr' }, value || '—'), h('span', null, tr(hint)))))), null, 'c12');
}
function decRisks(r, price) {
  const out = [], tech = techOf(r.symbol), sig = sigOf(r.symbol), extra = DEC_FILE.insights?.stocks?.[r.symbol];
  const next = [extra?.next, sig?.conclusion?.nextEarnings, fundOf(r.symbol)?.nextEarnings].find(d => d && d >= D.today());
  if (next && decDays(next) <= 14) out.push(tr('Earnings report {when}: the price can jump either way.').replace('{when}', decIn(decDays(next))));
  const vol = tech?.indicators?.volatility30, market = SIG.data?.market?.spyVol;
  if (num(vol) && vol >= .4) out.push(tr('Large price swings: {pct} a year (the S&P 500: {spy}).').replace('{pct}', decPct(vol, 0)).replace('{spy}', decPct(market, 0)));
  if (num(tech?.indicators?.sma200) && price < tech.indicators.sma200) out.push(tr('Price is under its 200-day average: the long trend is down.'));
  if (num(extra?.pe?.below) && extra.pe.below >= .8) out.push(tr('P/E is higher than in {pct} of the last 5 years: expensive against its own past.').replace('{pct}', decPct(extra.pe.below, 0)));
  const year = extra?.estimates?.year;
  if (year && num(year.now) && num(year.d90) && year.now < year.d90) out.push(tr('Analysts lowered this year’s earnings estimate over 90 days.'));
  if (SIG.data?.market?.regime?.label === 'Risk-off') out.push(tr('The whole market is in Risk-off mode.'));
  return card('Watch out for', 'Automatic checks on the figures below; an empty list does not mean no risk.', out.length ? h('ul', { class: 'dec-risks' }, out.map(x => h('li', { class: 'notr' }, x))) : h('div', { class: 'muted' }, tr('None of the checks fired.')), null, 'c6');
}
function decEarnings(r) {
  const extra = DEC_FILE.insights?.stocks?.[r.symbol], fund = fundOf(r.symbol);
  const rows = extra?.reports?.length ? extra.reports : (fund?.reports || []).map(x => [x.report_date, x.eps_estimate, x.eps_actual, x.surprise_pct]).sort((a, b) => a[0].localeCompare(b[0]));
  const shown = rows.slice(-8).reverse(), judged = shown.filter(x => num(x[1]) && num(x[2])), beats = judged.filter(x => x[2] > x[1]).length;
  const next = [extra?.next, sigOf(r.symbol)?.conclusion?.nextEarnings, fund?.nextEarnings].find(d => d && d >= D.today());
  return card('Earnings against expectations', 'EPS = profit per share. A beat means the company reported more than analysts expected.', h('div', null,
    h('div', { class: 'fd-facts' }, decFact('Next report', next ? decDate(next) : '—', next ? decIn(decDays(next)) : null), decFact('Beat expectations', judged.length ? beats + ' / ' + judged.length : '—', tr('latest reports'))),
    shown.length ? decTable(['Reported', 'Expected EPS', 'Actual EPS', 'Surprise'], shown.map(x => h('tr', null, h('td', { class: 'notr' }, decDate(x[0])), h('td', { class: 'notr' }, num(x[1]) ? usd(x[1]) : '—'), h('td', { class: 'notr' }, usd(x[2])),
      h('td', { class: 'notr ' + plClass(x[3]) }, num(x[3]) ? (x[3] > 0 ? '+' : '') + nf(x[3], 1) + '%' : '—')))) : h('div', { class: 'empty' }, '—'),
    h('p', { class: 'muted small' }, tr('Source') + ': Yahoo Finance')), null, 'c6');
}
function decEstimates(r) {
  const e = DEC_FILE.insights?.stocks?.[r.symbol]?.estimates, total = r.total;
  const rows = [['This year', e?.year], ['Next year', e?.next]].filter(x => x[1]);
  const money = v => num(v) ? usd(v) : '—';
  return card('Analyst expectations', 'Estimates that keep rising are a good sign; falling ones a warning.', h('div', null,
    rows.length ? decTable(['Profit per share', 'Now', '30 days ago', '90 days ago', 'Up / down'], rows.map(([label, x]) => h('tr', null, h('td', null, tr(label)), h('td', { class: 'notr' }, h('b', null, money(x.now))),
      h('td', { class: 'notr' }, money(x.d30)), h('td', { class: 'notr' }, money(x.d90)), h('td', { class: 'notr' }, num(x.up) || num(x.down) ? h('span', null, h('span', { class: 'positive' }, '▲ ' + (x.up ?? 0)), ' ', h('span', { class: 'negative' }, '▼ ' + (x.down ?? 0))) : '—'))))
      : h('p', { class: 'muted' }, tr('Yahoo Finance returned no estimate revisions for this stock yet.')),
    h('div', { class: 'fd-facts' }, decFact('Strong Buy + Buy', num(total) ? (r.sb + r.buy) + ' / ' + total : '—', tr('analysts')), decFact('Hold', num(r.hold) ? r.hold : '—'), decFact('Sell side', num(r.sell) ? r.sell + (r.under || 0) : '—'),
      decFact('Average target', num(r.meanTarget) ? usd(r.meanTarget) : '—', num(r.upside) ? signedPct(r.upside) + ' ' + tr('at report time') : null)),
    h('p', { class: 'muted small' }, tr('Source') + ': Yahoo Finance')), null, 'c6');
}
function decValuation(r, price) {
  const extra = DEC_FILE.insights?.stocks?.[r.symbol], pe = extra?.pe, val = valOf(r.symbol);
  let chart = null;
  if (pe?.series) {
    const labels = pe.series.map(x => x[0].slice(5) + '.' + x[0].slice(2, 4));
    chart = ecoTime({ label: 'P/E ratio', kind: 'price', plain: true }, labels, [{ name: 'P/E', color: 'var(--eco1)', values: pe.series.map(x => x[1]) }, { name: tr('5-year median'), color: 'var(--muted)', values: pe.series.map(() => pe.median) }], { types: ['line'], height: 200 });
  }
  return card('Price against its own past and fair value', 'P/E = price divided by one year of profit per share. Higher than usual means investors pay more than before for the same profit.', h('div', null,
    h('div', { class: 'fd-facts' }, decFact('P/E now', pe?.now ? nf(pe.now, 1) : '—'), decFact('5-year median', pe?.median ? nf(pe.median, 1) : '—'), decFact('Range', pe?.low ? nf(pe.low, 1) + ' – ' + nf(pe.high, 1) : '—'),
      decFact('Reliable fair value', val?.median ? usd(val.median) : '—', val?.median && price ? signedPct(val.median / price - 1) + ' · ' + val.count + ' ' + tr('estimates') : null),
      decFact('Fair value range', num(val?.low) ? usd(val.low) + ' – ' + usd(val.high) : '—')),
    chart || h('p', { class: 'muted' }, tr('Not enough profitable quarters to draw the 5-year P/E.')),
    h('p', { class: 'muted small' }, tr('P/E uses Yahoo’s reported (often adjusted) profit per share, so it can differ from the accounting P/E.'))), null, 'c12');
}
function decDividends(r) {
  const d = DEC_FILE.insights?.stocks?.[r.symbol]?.dividends;
  return card('Dividends', 'Cash paid to shareholders, per share, by full calendar year.', d ? h('div', null,
    h('div', { class: 'fd-facts' }, decFact('Last 12 months', usd(d.last12)), decFact('Yield', num(d.yield) ? decPct(d.yield, 2) : '—'), decFact('Latest payment', usd(d.latest[1]), decDate(d.latest[0]))),
    ecoTime({ label: 'Dividends', kind: 'price' }, Object.keys(d.years), [{ name: tr('Dividend per share'), color: 'var(--eco1)', values: Object.values(d.years) }], { type: 'bar', types: ['bar'], height: 170 }),
    h('p', { class: 'muted small' }, tr('Source') + ': Yahoo Finance')) : h('div', { class: 'muted' }, tr(DEC_FILE.insights ? 'No dividend found for this stock.' : 'Not collected yet.')), null, 'c6');
}
Views.stock = () => {
  const waiting = decNeed('tech', 'fund', 'val', 'sig', 'market', 'insights');
  const r = decRow(DEC.symbol) || universe()[0];
  const live = LIVE.prices?.[r.symbol], price = num(live) ? live : r.price, tech = techOf(r.symbol);
  const dates = DEC_FILE.market?.dates || [], closes = decCloses(r.symbol);
  const head = h('section', { class: 'card sc-bar' }, decSearch(),
    h('div', { class: 'row dec-head' }, h('div', null, h('h2', { class: 'notr' }, r.symbol + ' · ' + r.company), h('span', { class: 'muted' }, tr(r.sector || ''))), h('span', { class: 'sp' }),
      h('div', { class: 'dec-price notr' }, h('b', null, usd(price)), h('small', { class: 'muted' }, tr(num(live) ? 'Live price' : 'Report price'))), favStar(r),
      btn('Calculate the risk', 'target', () => {
        const atr = tech?.indicators?.atrPct, stop = sigOf(r.symbol)?.conclusion?.stop;
        Object.assign(DEC.calc, { entry: +price.toFixed(2), stop: num(stop) && stop < price ? stop : num(atr) ? +(price * (1 - 2 * atr)).toFixed(2) : '', target: tech?.levels?.resistance > price ? tech.levels.resistance : '' });
        decSave(); App.go('risk');
      }, 'sm')),
    h('div', { class: 'fd-facts' }, [['Last session', 1], ['1 month', 21], ['3 months', 63], ['1 year', 252]].map(([label, n]) => decFact(label, decSigned(decChangeOver(r.symbol, n)))),
      decFact('Support / resistance', tech?.levels ? usd(tech.levels.support) + ' / ' + usd(tech.levels.resistance) : '—'),
      decFact('52-week range', num(r.low) ? usd(r.low) + ' – ' + usd(r.high) : '—'),
      decFact('RSI (14 days)', num(tech?.indicators?.rsi) ? nf(tech.indicators.rsi, 0) : '—', tr('over 70 hot, under 30 weak'))));
  const priceChart = closes.length ? ecoTime({ label: 'Price', kind: 'price' }, dates.map(d => d.slice(8) + '.' + d.slice(5, 7) + '.' + d.slice(2, 4)), [{ name: r.symbol, color: 'var(--eco1)', values: closes }], { types: ['line'], height: 260 }) : h('div', { class: 'empty' }, '—');
  return h('div', null, decLoading(waiting), head,
    h('div', { class: 'grid mt' }, decVerdicts(r, price),
      card('Price, last 12 months', 'Daily closing prices.', priceChart, null, 'c6'), decRisks(r, price),
      decValuation(r, price), decEarnings(r), decEstimates(r), decDividends(r)));
};

/* ================= Scorecard: did the verdicts work? ================= */
const DEC_VERDICTS = { signals: ['BUY', 'WATCH', 'PASS', 'AVOID'], technical: ['Strong Buy', 'Buy', 'Neutral', 'Sell', 'Strong Sell'], fundamental: ['Strong', 'Good', 'Neutral', 'Weak', 'Very weak'] };
const DEC_PERIODS = [['open', 'So far', 0], ['1m', 'After 1 month', 31], ['3m', 'After 3 months', 92], ['6m', 'After 6 months', 184]];
Views.scorecard = () => {
  const waiting = decNeed('scorecard'), s = DEC_FILE.scorecard;
  const intro = card('Signal scorecard', 'Every day the site writes down its verdicts. Here you see what those stocks did afterwards, next to the S&P 500 over the same days.', null, null, 'c12');
  if (!s) return h('div', null, intro, card(null, null, h('div', { class: 'empty' }, tr(waiting ? 'Loading…' : 'The scorecard is not available yet.')), null, 'c12'));
  const period = DEC_PERIODS.find(p => p[0] === DEC.period) || DEC_PERIODS[0], data = s.periods[period[0]], source = DEC_VERDICTS[DEC.source] ? DEC.source : 'signals';
  const chips = (items, current, set) => h('div', { class: 'chips' }, items.map(([k, label]) => h('button', { type: 'button', class: 'chip tog' + (k === current ? ' on' : ''), onclick: () => { set(k); decChange(); } }, tr(label))));
  const rows = DEC_VERDICTS[source].filter(v => data.sources[source][v] || s.today[source][v]).map(v => {
    const x = data.sources[source][v];
    return h('tr', null, h('td', null, h('b', null, source === 'signals' ? h('span', { class: 'notr' }, v) : tr(v))), h('td', { class: 'notr' }, String(s.today[source][v] || 0)),
      h('td', { class: 'notr' }, x ? nf(x.n, 0) : '—'), h('td', null, decSigned(x?.avg)), h('td', null, decSigned(x?.excess)), h('td', { class: 'notr' }, x ? h('b', null, decPct(x.beat, 0)) : '—'));
  });
  const first = period[2] && s.since ? D.add(s.since, period[2] + 1) : null;
  const note = !data.days ? (first ? tr('No result yet for this period. The first one is due around {date}.').replace('{date}', decDate(first)) : tr('No result yet: it appears after the first market close that follows the first logged day.'))
    : data.days < 20 ? tr('Only {n} logged days so far: far too few to judge the method.').replace('{n}', data.days) : tr('Based on {n} logged days.').replace('{n}', data.days);
  return h('div', null, intro,
    h('section', { class: 'card sc-bar' }, chips([['signals', 'Signals'], ['technical', 'Technical analysis'], ['fundamental', 'Fundamental analysis']], source, k => DEC.source = k), chips(DEC_PERIODS.map(p => [p[0], p[1]]), period[0], k => DEC.period = k),
      h('p', { class: 'muted small notr' }, tr('Recording since') + ' ' + decDate(s.since) + ' · ' + s.days + ' ' + tr('days'))),
    card('Results by verdict', null, h('div', null, h('p', { class: 'banner notr' }, note),
      decTable(['Verdict', 'Stocks today', 'Cases measured', 'Average change', 'Against S&P 500', 'Beat the S&P 500'], rows),
      h('p', { class: 'muted small' }, tr('A case is one stock on one logged day; neighbouring days overlap, so the real sample is much smaller than the count. Measured from the first close after the verdict, price only, without dividends or fees. A verdict is useful only if BUY clearly beats PASS over many months.'))), null, 'c12'));
};

/* ================= Position size and every fee from opening to closing ================= */
const ETORO_FEES = 'https://www.etoro.com/trading/fees/';
/* long position only; money in US dollars */
function decPosition(c) {
  const capital = +c.capital, entry = +c.entry, stop = +c.stop, target = +c.target || null, riskPct = +c.riskPct / 100;
  if (!(capital > 0 && entry > 0 && stop > 0 && riskPct > 0)) return { error: 'Fill in the amount, the risk, the entry price and the stop price.' };
  if (stop >= entry) return { error: 'For a buy, the stop price must be below the entry price.' };
  const cfd = c.type === 'cfd', commission = cfd ? 0 : +c.commission || 0, spread = cfd ? .0015 : 0, fx = (+c.fx || 0) / 100;
  const night = cfd ? (+c.overnight || 0) / 100 * (+c.days || 0) : 0, withdraw = c.withdraw ? 5 : 0;
  const spreadPer = price => cfd && price <= 3 ? .02 : price * spread;
  const budget = capital * riskPct, fixed = 2 * commission + withdraw;
  const perShare = entry - stop + spreadPer(entry) + spreadPer(stop) + fx * (entry + stop) + night * entry;
  const wanted = (budget - fixed) / perShare;
  if (!(wanted > 0)) return { error: 'The fixed fees alone are larger than the money you accept to lose. Raise the amount or the risk.' };
  const limit = capital / (entry * (1 + fx) + spreadPer(entry)), shares = Math.min(wanted, limit);
  const fees = exit => ({ open: commission + shares * (spreadPer(entry) + fx * entry), hold: shares * entry * night, close: commission + shares * (spreadPer(exit) + fx * exit), withdraw });
  const total = f => f.open + f.hold + f.close + f.withdraw;
  const net = exit => shares * (exit - entry) - total(fees(exit));
  let low = entry, high = entry * 3;   // break-even exit: net() rises with the price
  while (net(high) < 0 && high < entry * 1000) high *= 2;
  for (let i = 0; i < 60; i++) { const mid = (low + high) / 2; net(mid) < 0 ? low = mid : high = mid; }
  const loss = -net(stop), gain = target && target > entry ? net(target) : null;
  return { shares, value: shares * entry, capped: shares < wanted - 1e-9, atStop: fees(stop), atTarget: target ? fees(target) : null, feesStop: total(fees(stop)), feesTarget: target ? total(fees(target)) : null,
    loss, lossPct: loss / capital, gain, ratio: gain != null && loss > 0 ? gain / loss : null, breakEven: high };
}
Views.risk = () => {
  const c = DEC.calc, out = h('div');
  const paint = () => {
    const p = decPosition(c);
    if (p.error) { out.replaceChildren(h('div', { class: 'empty' }, tr(p.error))); return; }
    const money = v => num(v) ? '$' + nf(v, 2) : '—';
    const feeRow = (label, a, b) => h('tr', null, h('td', null, tr(label)), h('td', { class: 'notr' }, money(a)), h('td', { class: 'notr' }, p.atTarget ? money(b) : '—'));
    out.replaceChildren(...[
      h('div', { class: 'kpis mt' }, kpi(tr('Shares to buy'), nf(p.shares, 4), tr('Position value') + ' ' + money(p.value)), kpi(tr('Most you lose at the stop'), money(p.loss), decPct(p.lossPct, 2) + ' ' + tr('of the amount')),
        kpi(tr('Break-even price'), money(p.breakEven), signedPct(p.breakEven / +c.entry - 1)), kpi(tr('Net gain at the target'), p.gain != null ? money(p.gain) : '—', p.ratio != null ? tr('Reward/Risk') + ' ' + nf(p.ratio, 2) : tr('add a target above the entry'))),
      p.capped ? h('p', { class: 'banner' }, tr('The position is limited by your amount: without leverage you cannot buy more.')) : null,
      c.type === 'cfd' && !(+c.overnight > 0) ? h('p', { class: 'banner' }, tr('CFD overnight fees are NOT included: copy the rate of your instrument from eToro into the field above.')) : null,
      h('div', { class: 'grid mt' }, card('All fees, from opening to closing', null, decTable(['Fee', 'Closing at the stop', 'Closing at the target'], [
        feeRow('Opening', p.atStop.open, p.atTarget?.open), feeRow('Overnight', p.atStop.hold, p.atTarget?.hold), feeRow('Closing', p.atStop.close, p.atTarget?.close), feeRow('Withdrawal', p.atStop.withdraw, p.atTarget?.withdraw),
        h('tr', { class: 'dec-total' }, h('td', null, tr('Total')), h('td', { class: 'notr' }, money(p.feesStop)), h('td', { class: 'notr' }, p.atTarget ? money(p.feesTarget) : '—'))]), null, 'c12'))].filter(Boolean));
  };
  const field_ = (label, key, step = '0.01') => { const i = h('input', { class: 'in', type: 'number', min: '0', step, inputmode: 'decimal', id: 'calc-' + key, value: c[key] }); i.addEventListener('input', () => { c[key] = i.value; decSave(); paint(); }); return field(label, i); };
  const select_ = (label, key, options) => { const s = selectEl(options, c[key], v => { c[key] = key === 'commission' ? +v : v; decChange(); }, 'sel csel'); s.id = 'calc-' + key; return field(label, s); };
  const withdraw = h('input', { type: 'checkbox' }); withdraw.checked = !!c.withdraw; withdraw.addEventListener('change', () => { c.withdraw = withdraw.checked; decSave(); paint(); });
  const cfd = c.type === 'cfd';
  paint();
  return h('div', null, card('Position and risk calculator', 'How many shares to buy so that a stop costs you no more than the percentage you choose, with every fee counted. Buying only; nothing is sent to any broker.', h('div', null,
    h('div', { class: 'dec-form' }, field_('Amount available ($)', 'capital', '1'), field_('Risk per trade (%)', 'riskPct', '0.1'), field_('Entry price ($)', 'entry'), field_('Stop price ($)', 'stop'), field_('Target price ($, optional)', 'target'),
      select_('Instrument', 'type', [['stock', tr('Real stock')], ['cfd', tr('CFD (no leverage)')]]),
      cfd ? field_('Overnight fee (% of value per night)', 'overnight', '0.001') : select_('Commission per order', 'commission', [[1, '$1'], [2, '$2'], [0, '$0']]),
      cfd ? field_('Nights held (count weekends three times)', 'days', '1') : null,
      field_('Currency conversion (% each way)', 'fx', '0.05')),
    h('label', { class: 'row dec-check' }, withdraw, h('span', null, tr('Add the $5 withdrawal fee (USD account, minimum withdrawal $30)'))),
    h('p', { class: 'muted small' }, tr('eToro fees as published and checked on {date}: real stocks $1 or $2 per opening and per closing (depends on country and exchange); stock CFDs 0.15% of value on each side (2 cents a share for US shares up to $3) plus overnight fees; conversion fees depend on your country. Taxes are not included. Confirm in eToro before trading.').replace('{date}', decDate('2026-12-08')), ' ', h('a', { href: ETORO_FEES, target: '_blank', rel: 'noopener' }, 'etoro.com/trading/fees'))), null, 'c12'), out);
};

/* ================= Portfolio risk: concentration and stocks that move together ================= */
function decHoldings() {
  if (DEC.pfSource === 'portfolio') return (PORT.data?.positions || []).map(p => [p.symbol, p.value]);
  if (DEC.pfSource === 'favorites') return Object.keys(favorites()).map(s => [s, 1000]);
  return String(DEC.pfText).split(/[,;\n]+/).map(x => x.trim().split(/\s+/)).filter(x => x[0]).map(x => [x[0].toUpperCase(), Number(x[1] ?? 1000)]);
}
const decMean = a => a.reduce((x, y) => x + y, 0) / a.length;
function decCov(a, b) { const ma = decMean(a), mb = decMean(b); return a.reduce((s, v, i) => s + (v - ma) * (b[i] - mb), 0) / (a.length - 1); }
/* weights by value; returns of the days on which every holding and the index have a close */
function decPortfolio(holdings, market) {
  const sum = new Map();
  for (const [s, v] of holdings) if (v > 0) sum.set(s, (sum.get(s) || 0) + v);
  const known = [...sum].filter(([s]) => (market.series[s] || []).filter(num).length > 60), missing = [...sum.keys()].filter(s => !known.some(k => k[0] === s));
  const total = known.reduce((a, x) => a + x[1], 0);
  if (!total) return { missing, list: [] };
  const list = known.map(([symbol, value]) => ({ symbol, weight: value / total })).sort((a, b) => b.weight - a.weight);
  const keys = [...list.map(x => x.symbol), '^GSPC'], days = [];
  for (let i = 1; i < market.dates.length; i++) if (keys.every(k => num(market.series[k]?.[i]) && num(market.series[k]?.[i - 1]))) days.push(i);
  if (days.length < 60) return { missing, list, short: true };
  const returns = Object.fromEntries(keys.map(k => [k, days.map(i => market.series[k][i] / market.series[k][i - 1] - 1)]));
  const mix = days.map((_, d) => list.reduce((a, x) => a + x.weight * returns[x.symbol][d], 0)), index = returns['^GSPC'];
  const variance = decCov(mix, mix), vol = Math.sqrt(variance * 252), indexVol = Math.sqrt(decCov(index, index) * 252);
  const corr = (a, b) => { const d = Math.sqrt(decCov(returns[a], returns[a]) * decCov(returns[b], returns[b])); return d ? decCov(returns[a], returns[b]) / d : 0; };
  const pairs = [];
  list.forEach((a, i) => list.slice(i + 1).forEach(b => pairs.push([a.symbol, b.symbol, corr(a.symbol, b.symbol)])));
  const worst = Math.min(...mix);
  return { missing, list, days: days.length, vol, indexVol, beta: decCov(mix, index) / decCov(index, index), worst, worstDate: market.dates[days[mix.indexOf(worst)]], corr, pairs: pairs.sort((a, b) => b[2] - a[2]), effective: 1 / list.reduce((a, x) => a + x.weight ** 2, 0) };
}
Views.portrisk = () => {
  const waiting = decNeed('market', 'portfolio');
  const source = h('div', { class: 'chips' }, [['favorites', 'Favorites (equal amounts)'], ['portfolio', 'My portfolio'], ['custom', 'My own list']].map(([k, label]) => h('button', { type: 'button', class: 'chip tog' + (DEC.pfSource === k ? ' on' : ''), onclick: () => { DEC.pfSource = k; decChange(); } }, tr(label))));
  let own = null;
  if (DEC.pfSource === 'custom') {
    const area = h('textarea', { class: 'in dec-list', rows: '2', id: 'decList', 'aria-label': tr('Ticker and amount, separated by commas') }); area.value = DEC.pfText;
    own = h('div', null, h('p', { class: 'muted small' }, tr('Ticker and amount, separated by commas, for example: AAPL 1000, MSFT 500')), area, btn('Calculate', 'play', () => { DEC.pfText = area.value; decChange(); }, 'sm'));
  }
  const intro = card('Portfolio risk', 'How concentrated your money is and which stocks move together. Based on the last 12 months of daily prices.', h('div', null, source, own), null, 'c12');
  if (!DEC_FILE.market) return h('div', null, intro, card(null, null, h('div', { class: 'empty' }, tr(waiting ? 'Loading…' : 'Price history is unavailable.')), null, 'c12'));
  const p = decPortfolio(decHoldings(), DEC_FILE.market);
  const missing = p.missing.length ? h('p', { class: 'banner notr' }, tr('No price history, left out:') + ' ' + p.missing.join(', ')) : null;
  if (!p.list.length || p.short) return h('div', null, intro, missing, card(null, null, h('div', { class: 'empty' }, tr(p.short ? 'Not enough common trading days to measure.' : 'Add favorites, positions or a list to see the risk.')), null, 'c12'));
  const sectors_ = new Map(); for (const x of p.list) { const s = decRow(x.symbol)?.sector || 'N/A'; sectors_.set(s, (sectors_.get(s) || 0) + x.weight); }
  const warnings = [];
  const top = [...sectors_].sort((a, b) => b[1] - a[1])[0];
  if (top[1] > .35) warnings.push(tr('{pct} of the money is in one sector: {sector}.').replace('{pct}', decPct(top[1], 0)).replace('{sector}', tr(top[0])));
  if (p.list[0].weight > .2) warnings.push(tr('{symbol} alone is {pct} of the money.').replace('{symbol}', p.list[0].symbol).replace('{pct}', decPct(p.list[0].weight, 0)));
  const together = p.pairs.filter(x => x[2] >= .7);
  if (together.length) warnings.push(tr('{n} pairs move very much together, so they protect each other little.').replace('{n}', together.length));
  const shown = p.list.slice(0, 12).map(x => x.symbol);
  const matrix = shown.length > 1 ? h('div', { class: 'tbl-wrap' }, h('table', { class: 'dec-matrix notr' }, h('thead', null, h('tr', null, h('th'), shown.map(s => h('th', null, s)))),
    h('tbody', null, shown.map(a => h('tr', null, h('th', null, a), shown.map(b => { const v = a === b ? 1 : p.corr(a, b); return h('td', { style: { background: a === b ? 'transparent' : `color-mix(in srgb,${v >= 0 ? 'var(--bad)' : 'var(--good)'} ${Math.round(Math.min(1, Math.abs(v)) * 55)}%,transparent)` }, title: a + ' / ' + b + ': ' + nf(v, 2) }, nf(v, 2)); }))))))
    : h('div', { class: 'muted' }, tr('At least two stocks are needed.'));
  return h('div', null, intro, missing,
    h('div', { class: 'kpis mt' }, kpi(tr('Yearly swing'), decPct(p.vol, 0), 'S&P 500: ' + decPct(p.indexVol, 0)), kpi(tr('Beta against S&P 500'), nf(p.beta, 2), tr('1 = moves like the index')),
      kpi(tr('Worst day in the period'), signedPct(p.worst), decDate(p.worstDate)), kpi(tr('Really independent bets'), nf(p.effective, 1), tr('out of {n} stocks, by weight').replace('{n}', p.list.length))),
    warnings.length ? h('ul', { class: 'card dec-risks' }, warnings.map(x => h('li', { class: 'notr' }, x))) : null,
    h('div', { class: 'grid mt' },
      card('By sector', null, ecoBarList({ kind: 'pct' }, [...sectors_].map(([s, w]) => ({ label: tr(s), value: w * 100, color: 'var(--eco1)' })), 12), null, 'c6'),
      card('By stock', null, ecoBarList({ kind: 'pct' }, p.list.map(x => ({ label: x.symbol, value: x.weight * 100, color: 'var(--eco2)', onclick: () => decOpen(x.symbol) })), 12), null, 'c6'),
      card('Which move together', 'Correlation of daily changes: 1 = always together, 0 = unrelated. The 12 largest holdings.', matrix, null, 'c12')),
    h('p', { class: 'muted small notr' }, tr('Measured on {n} trading days with today’s weights held fixed; the past does not limit the future.').replace('{n}', p.days)));
};
