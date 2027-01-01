'use strict';
/* ================= Signals: 27 methods + the funnel score per Top 10 stock, computed once a day (signals.py → data/signals.json) ================= */
const SIG = { data: null, loading: false, error: '', open: null, extra: '', more: false };
const SIG_DECISION_CLASS = { BUY: 'good', WATCH: 'mid', PASS: 'bad', AVOID: 'bad' };
const SIG_REGIME_CLASS = { 'Risk-on': 'good', Neutral: 'mid', 'Risk-off': 'bad', Unknown: 'mid' };
async function sigLoad() {
  if (SIG.loading || SIG.data) return;
  SIG.loading = true;
  try { SIG.data = await runRequest('/api/signals'); SIG.error = ''; } catch (e) { SIG.error = e.message || 'Signals data is unavailable right now.'; }
  SIG.loading = false;
  if (['signals', 'summary'].includes(App.route())) App.render();
}
const sigOf = symbol => SIG.data?.stocks?.[symbol] || null;
const sigChip = (cls, text, title) => h('span', { class: 'tech-verdict agent-' + cls, title: title || '' }, text);
const sigVoteClass = v => v === 1 ? 'good' : v === -1 ? 'bad' : v === 0 ? 'mid' : 'na';
const sigDecision = d => d ? sigChip(SIG_DECISION_CLASS[d.decision] || 'mid', h('span', { class: 'notr' }, d.decision), d.summary) : h('span', { class: 'muted' }, '—');
const sigNum = (v, digits = 2) => num(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), digits) : '—';
/* the short verdict the Verdict page shows */
function sigVerdict(symbol) {
  const s = sigOf(symbol); if (!s) return null;
  const c = s.conclusion;
  return { vote: c.decision === 'BUY' ? 1 : c.decision === 'WATCH' ? 0 : -1, text: c.decision + ' · ' + sigNum(s.funnel.final), title: tr(c.summary) + ' ▲ ' + c.up + ' · ▼ ' + c.down };
}
function sigMarket(m) {
  const r = m.regime, fmt = (key, v) => {
    if (v == null) return h('span', { class: 'muted' }, tr('no data'));
    if (key === 'breadth') return nf(v * 100, 0) + '%';
    if (key === 'cot') return nf(v[0], 0) + ' · p' + nf(v[1], 0) + ' · ' + v[2];
    if (key === 'credit') return nf(v[0], 1) + '% · ' + tr('6-month average') + ' ' + nf(v[1], 1) + '% · ' + sigNum(v[2]) + ' ' + tr('in a month');
    return v.map(x => nf(x, 2)).join(' / ');
  };
  const rows = r.items.map(it => h('tr', null, h('td', null, tr(it.label)), h('td', { class: 'notr' }, fmt(it.key, it.value)),
    h('td', null, it.score == null ? h('span', { class: 'muted' }, '—') : sigChip(sigVoteClass(it.score), h('span', { class: 'notr' }, sigNum(it.score, 0))))));
  const dm = m.dualMomentum, fs = m.faberSpy, vx = m.vix, mc = m.macro || {}, ca = m.crossAsset || {}, se = m.seasonality || {};
  const fact = (label, value) => h('div', { class: 'tf' }, h('small', null, tr(label)), h('b', { class: 'notr small' }, value));
  return card('Market regime', 'Five market indicators, each +1 / 0 / −1. Risk-off blocks new long positions; Neutral halves the risk per trade.', h('div', null,
    h('div', { class: 'row' }, sigChip(SIG_REGIME_CLASS[r.label] || 'mid', tr(r.label)), h('b', { class: 'notr' }, tr('Score') + ' ' + sigNum(r.score, 0) + ' (' + r.known + '/5)'),
      h('span', { class: 'muted small' }, tr('Risk per trade') + ': ' + (r.risk ? nf(r.risk * 100, 1) + '%' : tr('no new longs')))),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl' }, h('thead', null, h('tr', null, [tr('Indicator'), tr('Value'), tr('Score')].map(x => h('th', null, x)))), h('tbody', null, rows))),
    h('div', { class: 'fd-facts' },
      fact('Dual momentum holds', dm ? dm.hold + ' (SPY ' + signedPct(dm.spy) + ', VEU ' + signedPct(dm.veu) + ', AGG ' + signedPct(dm.agg) + ')' : '—'),
      fact('10-month trend (SPY)', fs ? (fs.in ? tr('in') : tr('out')) + ' · ' + usd1(fs.close) + ' / ' + usd1(fs.avg10) : '—'),
      fact('VIX spike rule', vx ? (vx.buy ? tr('buy SPY') : tr('no signal')) + ' · VIX ' + nf(vx.vix, 1) + ' / ' + nf(vx.vix3m, 1) : '—'),
      fact('Business cycle', mc.phase ? tr(mc.phase) + ' · ' + (mc.favored || []).join(', ') : '—'),
      fact('Cross-asset tone', ca.tone ? tr(ca.tone) + ' · Cu/Au ' + signedPct(ca.copperGold3m) + ', USD ' + signedPct(ca.dollar3m) : '—'),
      fact('Seasonality', se.strongHalf ? tr('November–April window') : tr('May–October window')))), null, 'c12');
}
function sigDetail(sym) {
  const s = sigOf(sym); if (!s) return h('div', { class: 'empty' }, tr('Not analysed in today’s run.'));
  const c = s.conclusion, f = s.funnel, q = s.quality;
  const list = (title, items, cls) => items.length ? h('div', { class: 'tv-group' }, h('div', { class: 'tv-head' }, h('b', null, tr(title)), h('small', { class: 'muted notr' }, String(items.length))),
    h('ul', { class: 'sig-list ' + cls }, items.map(x => h('li', { class: typeof x === 'string' && cls !== 'sig-tr' ? 'notr' : '' }, x)))) : null;
  const facts = h('div', { class: 'fd-facts' },
    h('div', { class: 'tf' }, h('small', null, tr('Funnel score')), h('b', { class: 'notr' }, sigNum(f.final) + ' → ' + f.raw)),
    h('div', { class: 'tf' }, h('small', null, tr('Quality') + ' · ' + tr('Positioning') + ' · ' + tr('Timing') + ' · ' + tr('Sector')), h('b', { class: 'notr' }, [f.quality, f.positioning, f.timing, f.sector].map(x => sigNum(x, 1)).join(' · '))),
    h('div', { class: 'tf' }, h('small', null, tr('Stop')), h('b', { class: 'notr' }, usd1(c.stop) + ' (' + tr('risk per share') + ' ' + usd1(c.riskPerShare) + ')')),
    h('div', { class: 'tf' }, h('small', null, tr('Invalidation')), h('b', { class: 'small' }, c.invalidation)),
    h('div', { class: 'tf' }, h('small', null, tr('Next earnings')), h('b', { class: 'notr' }, c.nextEarnings || '—')),
    h('div', { class: 'tf' }, h('small', null, tr('Price')), h('b', { class: 'notr' }, usd1(s.price) + ' · ' + s.date)));
  const checks = q ? h('div', { class: 'tv-group' }, h('div', { class: 'tv-head' }, h('b', null, tr('Quality checks')), h('small', { class: 'muted notr' }, q.passed + ' / ' + q.known)),
    h('ul', { class: 'sig-list' }, q.items.map(i => h('li', { class: i.ok == null ? 'muted' : i.ok ? 'positive' : 'negative' }, (i.ok == null ? '○ ' : i.ok ? '✓ ' : '✗ ') + tr(i.label))))) : null;
  const methods = h('table', { class: 'pf-tbl sig-methods' }, h('thead', null, h('tr', null, ['#', tr('Method'), tr('Verdict'), tr('Data')].map(x => h('th', null, x)))),
    h('tbody', null, s.methods.map(m => h('tr', { class: m.vote == null ? 'fd-missing' : '' }, h('td', { class: 'notr muted' }, String(m.id)), h('td', null, tr(m.name)),
      h('td', null, sigChip(sigVoteClass(m.vote), h('span', { class: 'notr' }, m.verdict))), h('td', { class: 'notr small' }, m.text)))));
  return h('div', { class: 'tech-detail' },
    h('p', { class: 'tech-sum-line' }, sigDecision(c), ' ', h('b', null, tr(c.summary))),
    c.overrides.length ? h('p', { class: 'muted small' }, c.overrides.map(x => tr(x)).join(' ')) : null,
    facts,
    c.triggers.length ? list('What would change the verdict', c.triggers, 'sig-tr') : null,
    h('div', { class: 'tv-groups' }, ...[['For', c.pros, 'sig-for'], ['Against', c.cons, 'sig-against']].map(([title, ids, cls]) =>
      list(title, ids.map(id => s.methods.find(m => m.id === id)).filter(Boolean).map(m => h('span', null, h('b', null, tr(m.name)), ': ', h('span', { class: 'notr' }, m.text))), cls)), checks),
    h('div', { class: 'tbl-wrap mt' }, methods));
}
/* ---------- the page in plain words: the question, the market, then each stock and what moves its score ---------- */
const SIG_PLAIN = { BUY: ['Buy conditions met', 'good', 'Enough points and nothing blocks it. It is still your decision, with a stop.'],
  WATCH: ['Wait and watch', 'mid', 'Some conditions are met, but not enough, or a safety rule blocks buying for now.'],
  PASS: ['Do not buy now', 'bad', 'Too few conditions are met today.'], AVOID: ['Avoid', 'bad', 'A warning sign in the company accounts.'] };
const SIG_PILLARS = [['quality', 'Company quality', 0.30, 'Is the business sound? Profit, cash, debt.'], ['positioning', 'What big players do', 0.25, 'Insider purchases, short sellers, options.'],
  ['timing', 'Price timing', 0.25, 'Is the price going up in an orderly way?'], ['sector', 'Sector strength', 0.20, 'Is its industry doing better than the market?']];
const SIG_TIMING = ['Price is above its 50-day average', '50-day average is above the 200-day average', 'Fresh breakout, or a calm pullback in a rising trend', 'The move comes with high volume', 'Not overheated and not weak (RSI between 45 and 72)'];
const SIG_MARKET = { trend: ['S&P 500 trend', 'The index is above its 200-day average: buying has the wind behind it.', 'The index is below its 200-day average: most stocks struggle.'],
  vol: ['Fear level (VIX)', 'Investors are calm.', 'Investors are nervous: bigger and faster price swings.'], credit: ['Company borrowing cost', 'Lenders are relaxed.', 'Lending is getting more expensive: a warning for stocks.'],
  breadth: ['How many stocks rise', 'Most stocks are in an up-trend.', 'Only a few stocks hold the market up.'], cot: ['Futures positioning', 'Large funds are positioned in a way that usually helps.', 'Large funds are positioned in a way that has often preceded weakness.'] };
const SIG_REGIME_IMPACT = { 'Risk-on': 'Impact: new purchases are allowed; risk at most {risk} of your money on one trade.', Neutral: 'Impact: be careful; risk at most {risk} of your money on one trade.',
  'Risk-off': 'Impact: no new purchases. Even a good stock is only watched until the market improves.', Unknown: 'Impact: the market cannot be judged today, so be careful.' };
function sigMarketSimple(m) {
  const r = m.regime;
  return card('1. Is the market favourable?', 'Five checks on the whole market. It decides first: a weak market overrides a good stock.', h('div', null,
    h('div', { class: 'sg-verdict ' + (SIG_REGIME_CLASS[r.label] || 'mid') }, h('b', null, tr(r.label === 'Risk-on' ? 'Favourable' : r.label === 'Risk-off' ? 'Unfavourable' : r.label === 'Neutral' ? 'Mixed' : 'Unknown')),
      h('span', { class: 'notr' }, tr(SIG_REGIME_IMPACT[r.label] || SIG_REGIME_IMPACT.Unknown).replace('{risk}', nf((r.risk || 0) * 100, 1) + '%'))),
    h('div', { class: 'sg-market' }, r.items.map(it => { const t = SIG_MARKET[it.key] || [it.label, '', ''];
      return h('div', { class: 'sg-check ' + sigVoteClass(it.score) }, h('b', null, h('span', { class: 'notr' }, it.score > 0 ? '▲ ' : it.score < 0 ? '▼ ' : '● '), tr(t[0])),
        h('span', null, tr(it.score > 0 ? t[1] : it.score < 0 ? t[2] : it.score === 0 ? 'Neither helps nor hurts today.' : 'No data today.')),
        it.value != null && SIG_VALUE_TEXT[it.key] ? h('small', { class: 'notr' }, SIG_VALUE_TEXT[it.key](it.value)) : null); }))), null, 'c12');
}
/* a bar from −2 to +2 around zero */
const sigBar = (v, marks = []) => h('div', { class: 'sg-bar notr' }, h('i', { class: v > 0 ? 'good' : v < 0 ? 'bad' : 'mid', style: { left: (v < 0 ? 50 + v * 25 : 50) + '%', width: Math.max(.8, Math.abs(v) * 25) + '%' } }),
  h('u', { style: { left: '50%' } }), marks.map(m => h('u', { class: 'sg-mark', style: { left: 50 + m * 25 + '%' } })));
function sigScoreChart(rows) {
  return card('2. How close is each stock to a buy?', 'The score goes from −2 to +2. The two dashed lines: from +0.5 watch it, from +1.2 it can be a buy.', h('div', { class: 'sg-chart' }, rows.map(([sym, s]) =>
    h('button', { type: 'button', class: 'sg-row', onclick: () => { SIG.open = SIG.open === sym ? null : sym; App.render(); } }, h('b', { class: 'notr' }, sym), sigBar(s.funnel.final, [0.5, 1.2]),
      h('span', { class: 'notr' }, sigNum(s.funnel.final)), sigChip(SIG_PLAIN[s.conclusion.decision]?.[1] || 'mid', tr(SIG_PLAIN[s.conclusion.decision]?.[0] || s.conclusion.decision))))), null, 'c12');
}

/* ---------- more data and more explanations ---------- */
function sigGuide() {
  const step = (n, text) => h('div', { class: 'sg-step' }, h('b', { class: 'notr' }, n), h('span', null, tr(text)));
  return card('How to read this page', 'Four steps, from the whole market down to a single stock.', h('div', null,
    h('div', { class: 'sg-steps' },
      step('1', 'The market comes first. If it is unfavourable, no stock gets a buy, however good it looks.'),
      step('2', 'Each stock then gets four marks from −2 to +2: company quality (30%), what big players do (25%), price timing (25%) and sector strength (20%).'),
      step('3', 'The weighted total decides: from +0.5 watch it, from +1.2 it can be a buy, below that do not buy now. A serious warning in the accounts means avoid.'),
      step('4', 'Behind the marks are 27 checks in ten families. Open a stock to see every one of them.')),
    h('div', { class: 'fg-impact mt' }, h('p', null, tr('Impact: Signals is a checklist about timing, not a prediction. Use it to avoid buying on a bad day, not to choose what to buy.')))), null, 'c12');
}
function sigKpis(m, rows) {
  const c = k => rows.filter(([, s]) => s.conclusion.decision === k).length, r = m.regime, best = rows[0];
  const word = r.label === 'Risk-on' ? 'Favourable' : r.label === 'Risk-off' ? 'Unfavourable' : r.label === 'Neutral' ? 'Mixed' : 'Unknown';
  const of = tr('of {n} stocks').replace('{n}', rows.length);
  return h('div', { class: 'kpis' }, kpi(tr('Market today'), tr(word), tr('Score') + ' ' + sigNum(r.score, 0) + ' (' + r.known + '/5)', 'sg-k-' + (SIG_REGIME_CLASS[r.label] || 'mid')),
    kpi(tr('Buy conditions met'), c('BUY'), of), kpi(tr('Wait and watch'), c('WATCH'), of), kpi(tr('Do not buy now'), c('PASS') + c('AVOID'), of),
    kpi(tr('Highest score'), best ? best[0] : '—', best ? sigNum(best[1].funnel.final) : ''));
}
const SIG_VALUE_TEXT = {
  trend: v => tr('S&P 500 (SPY) at {a}, its 200-day average is {b} ({c}).').replace('{a}', usd1(v[0])).replace('{b}', usd1(v[1])).replace('{c}', signedPct(v[0] / v[1] - 1)),
  vol: v => tr('VIX {a} against VIX3M {b}. Above 30, or above the 3-month level, means stress.').replace('{a}', nf(v[0], 1)).replace('{b}', nf(v[1], 1)),
  credit: v => tr('Spread {a}% (6-month average {b}%, {c} points change in a month).').replace('{a}', nf(v[0], 1)).replace('{b}', nf(v[1], 1)).replace('{c}', sigNum(v[2])),
  breadth: v => tr('{a}% of S&P 500 stocks are above their 200-day average.').replace('{a}', nf(v * 100, 0)),
  cot: v => tr('Leveraged funds hold {a} net contracts, at the {b}th percentile of three years ({c}).').replace('{a}', nf(v[0], 0)).replace('{b}', nf(v[1], 0)).replace('{c}', v[2])
};
function sigSectors(m) {
  const list = (m.sectors || []).slice().sort((a, b) => a.rank - b.rank); if (!list.length) return null;
  const lead = list.slice(0, 3).map(x => x.sector), lag = list.slice(-2).map(x => x.sector);
  return card('Which industries lead the market?', 'Each industry fund compared with the S&P 500 over three and six months. This is the sector mark of every stock.', h('div', null,
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl' }, h('thead', null, h('tr', null, ['#', tr('Industry'), '3 ' + tr('months'), '6 ' + tr('months'), tr('Against the market'), tr('Mark')].map(x => h('th', null, x)))),
      h('tbody', null, list.map(x => h('tr', null, h('td', { class: 'notr muted' }, String(x.rank)), h('td', null, h('b', null, tr(x.sector)), ' ', h('small', { class: 'muted notr' }, x.etf)),
        h('td', { class: 'notr ' + plClass(x.r3m) }, signedPct(x.r3m)), h('td', { class: 'notr ' + plClass(x.r6m) }, signedPct(x.r6m)), h('td', { class: 'notr ' + plClass(x.rel) }, signedPct(x.rel)),
        h('td', null, sigChip(sigVoteClass(x.score > 0 ? 1 : x.score < 0 ? -1 : 0), h('span', { class: 'notr' }, sigNum(x.score, 0))))))))),
    h('div', { class: 'fg-impact mt' }, h('p', null, tr('Impact: a stock in a leading industry gains up to +2 marks (20% of its score); one in a lagging industry loses them. Leaders today: {lead}. Laggards: {lag}.').replace('{lead}', lead.map(x => tr(x)).join(', ')).replace('{lag}', lag.map(x => tr(x)).join(', '))))), null, 'c12');
}
const SIG_KEY_NUMBERS = [
  ['Price against the 50-day average', f => f.close / f.ma50 - 1, signedPct, 'Above it: the short-term trend is up.'],
  ['Price against the 200-day average', f => f.close / f.ma200 - 1, signedPct, 'Above it: the long-term trend is up. Many buy rules require it.'],
  ['RSI (14 days)', f => f.rsi14, v => nf(v, 0), 'Above 70 the rise looks stretched; below 30 the fall looks overdone.'],
  ['From the 52-week high', f => f.close / f.high52 - 1, signedPct, 'The deeper below the high, the more the market doubts the stock.'],
  ['Above the 52-week low', f => f.close / f.low52 - 1, signedPct, 'Close to the low means little has gone right for a year.'],
  ['Return over 1 / 3 / 6 / 12 months', f => [f.r1m, f.r3m, f.r6m, f.r12m], v => v.map(x => signedPct(x)).join(' · '), 'Stocks that rose for months tend to keep rising for a while (momentum).'],
  ['Yearly volatility (60 days)', f => f.vol60, v => nf(v * 100, 0) + '%', 'The typical yearly swing. Higher means bigger swings, so a smaller position.'],
  ['Volume against its 50-day average', f => f.lastVol / f.avgVol50, v => nf(v, 2) + '×', 'Above 1.5× means unusual interest in the stock.'],
  ['Typical daily move (ATR)', f => f.atr / f.close, v => nf(v * 100, 1) + '%', 'How much the price moves in a day. The stop is set from it.']
];
function sigKeyNumbers(s) {
  const f = s.features || {};
  return h('div', null, h('h4', null, tr('Key numbers')), h('div', { class: 'fd-facts' }, SIG_KEY_NUMBERS.map(([label, get, fmt, meaning]) => {
    let v = null; try { v = get(f); } catch (e) { }
    const ok = Array.isArray(v) ? v.some(num) : num(v);
    return h('div', { class: 'tf' }, h('small', null, tr(label)), h('b', { class: 'notr' }, ok ? fmt(Array.isArray(v) ? v.map(x => num(x) ? x : null) : v) : '—'), h('small', null, tr(meaning)));
  })));
}
const SIG_GROUPS = { Market: 'How the overall market and the economy behave.', Events: 'What happens around company news such as earnings or spin-offs.', 'Smart money': 'What insiders, short sellers and big investors do.',
  Value: 'Whether the price looks cheap against what the company earns.', Quality: 'Whether the accounts look healthy and honest.', Trend: 'Whether the price is going up in an orderly way.',
  Options: 'What the options market expects.', Attention: 'How much the crowd talks about the stock.', Risk: 'How big the position should be and when to cut losses.', Model: 'A statistical model that learns from history.' };
function sigGroups(s) {
  const order = Object.keys(SIG_GROUPS), by = {};
  s.methods.forEach(m => (by[m.group] = by[m.group] || []).push(m));
  return h('div', null, h('h4', null, tr('All 27 checks, by family')), h('p', { class: 'muted small' }, tr('Green helps, red hurts, grey is neutral or not applicable today. Open a family for each check and its data (data texts in English).')),
    order.filter(g => by[g]).map(g => {
      const ms = by[g], up = ms.filter(m => m.vote > 0).length, down = ms.filter(m => m.vote < 0).length, na = ms.filter(m => m.vote == null).length;
      return h('details', { class: 'sg-group' }, h('summary', null, h('b', null, tr(g)), h('span', { class: 'muted small' }, tr(SIG_GROUPS[g])), h('span', { class: 'sp' }),
        h('span', { class: 'notr small' }, '▲ ' + up + ' · ▼ ' + down + ' · ○ ' + na)),
        h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl sig-methods' }, h('tbody', null, ms.map(m => h('tr', { class: m.vote == null ? 'fd-missing' : '' }, h('td', null, tr(m.name)),
          h('td', null, sigChip(sigVoteClass(m.vote), h('span', { class: 'notr' }, m.verdict))), h('td', { class: 'notr small' }, m.text)))))));
    }));
}
function sigReasons(s) {
  const c = s.conclusion, pick = ids => ids.map(id => s.methods.find(m => m.id === id)).filter(Boolean);
  const col = (title, ids, cls) => pick(ids).length ? h('div', { class: 'tv-group' }, h('div', { class: 'tv-head' }, h('b', null, tr(title)), h('small', { class: 'muted notr' }, String(pick(ids).length))),
    h('ul', { class: 'sig-list ' + cls }, pick(ids).map(m => h('li', null, h('b', null, tr(m.name)), ': ', h('span', { class: 'notr' }, m.text))))) : null;
  return h('div', null, h('h4', null, tr('Reasons for and against')), h('div', { class: 'tv-groups' }, col('For', c.pros, 'sig-for'), col('Against', c.cons, 'sig-against')),
    h('p', { class: 'muted small' }, tr('Impact: reasons against matter most when they are about the company or the market. Look first at what would change the verdict below.')));
}
function sigStock(sym) {
  const s = sigOf(sym), c = s.conclusion, f = s.funnel, plain = SIG_PLAIN[c.decision] || SIG_PLAIN.PASS, company = universe().find(x => x.symbol === sym)?.company || '';
  const pillars = SIG_PILLARS.map(([key, name, weight, question]) => {
    const unknown = key === 'quality' && !f.qualityKnown, points = weight * f[key];
    return h('div', { class: 'sg-pillar' }, h('div', null, h('b', null, tr(name)), h('small', { class: 'muted' }, tr(question))),
      unknown ? h('span', { class: 'muted small' }, tr('Not checked (data missing)')) : sigBar(f[key]),
      h('div', { class: 'sg-points' }, h('b', { class: 'notr ' + plClass(points) }, unknown ? '—' : sigNum(points)), h('small', { class: 'muted notr' }, tr('weight') + ' ' + nf(weight * 100, 0) + '%')));
  });
  const nextDays = c.nextEarnings ? D.diff(c.nextEarnings, D.today()) : null;
  const blocked = c.overrides.map(x => tr(x));
  return h('div', null,
    h('div', { class: 'sg-verdict ' + plain[1] }, h('b', null, tr(plain[0])), h('span', null, tr(plain[2]))),
    blocked.length ? h('p', { class: 'banner notr' }, blocked.join(' ')) : null,
    h('h4', null, tr('What moves the score')), pillars,
    h('p', { class: 'sg-total' }, h('b', null, tr('Total score') + ': '), h('span', { class: 'notr' }, sigNum(f.final)), ' · ', tr('needs +1.2 for a buy')),
    h('h4', null, tr('Price timing, check by check')), h('ul', { class: 'sg-list' }, SIG_TIMING.map((text, i) => h('li', { class: f.timingChecks[i] ? 'positive' : 'negative' }, h('span', { class: 'notr' }, f.timingChecks[i] ? '✓ ' : '✗ '), tr(text)))),
    h('div', { class: 'fd-facts' },
      h('div', { class: 'tf' }, h('small', null, tr('Suggested stop')), h('b', { class: 'notr' }, usd(c.stop)), h('small', null, tr('If you buy, this is where you admit you were wrong and sell.'))),
      h('div', { class: 'tf' }, h('small', null, tr('Next earnings')), h('b', { class: 'notr' }, c.nextEarnings ? D.fmt(c.nextEarnings) : '—'),
        h('small', null, tr(nextDays != null && nextDays >= 0 && nextDays <= 14 ? 'Very close: the price can jump either way.' : 'The price can jump on that day.')))),
    sigKeyNumbers(s), sigReasons(s), sigGroups(s),
    c.triggers?.length ? h('div', null, h('h4', null, tr('What would change the verdict')), h('ul', { class: 'sig-list sig-tr' }, c.triggers.map(x => h('li', null, tr(x))))) : null,
    h('div', { class: 'row' }, btn('Open the stock sheet', 'sheet', () => decOpen(sym), 'sm ghost')),
    h('details', { class: 'sg-more', open: SIG.more || null, ontoggle: e => { SIG.more = e.currentTarget.open; } }, h('summary', null, tr('For experts: market details and all 27 methods (data texts in English)')), sigMarket(SIG.data.market), sigDetail(sym)));
}
Views.signals = () => {
  sigLoad();
  const heading = card('Signals', 'One question: is today a good day to buy these stocks? First the market, then each stock. Recalculated once a day. It is a checklist, not a prediction, and these rules have not yet been tested here: see Signal scorecard.', null, null, 'c12');
  if (SIG.error && !SIG.data) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Signals data is not published yet. It appears after the next daily build.'))));
  if (!SIG.data) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Loading…'))));
  const picks = topPicks(), top = picks || [];
  if (!picks) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Correct the active filters before viewing the Top 10.'))));
  const symbols = top.map(r => r.symbol);
  if (SIG.extra && !symbols.includes(SIG.extra)) symbols.push(SIG.extra);
  const rows = symbols.map(sym => [sym, sigOf(sym)]).filter(x => x[1]).sort((a, b) => b[1].funnel.final - a[1].funnel.final);
  const absent = symbols.filter(sym => !sigOf(sym));
  const all = Object.values(SIG.data.stocks || {}), unchecked = all.length && all.every(x => !x.funnel.qualityKnown);
  const open = rows.some(x => x[0] === SIG.open) ? SIG.open : rows[0]?.[0] || null;
  const picker = h('div', { class: 'row' }, h('span', { class: 'muted small' }, tr('Analyse another stock:')),
    selectEl([['', '—'], ...Object.keys(SIG.data.stocks || {}).sort().map(s => [s, s])], SIG.extra, v => { SIG.extra = v; SIG.open = v || null; App.render(); }, 'sel csel'),
    h('span', { class: 'sp' }), h('span', { class: 'muted small notr' }, tr('Computed') + ' ' + new Date(SIG.data.at).toLocaleString(I18N.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })));
  return h('div', { class: 'sg-wrap' }, heading, appliedBanner(),
    unchecked ? h('div', { class: 'banner' }, icon('alert', 18), h('span', null, tr('Important: company quality (30% of the score) is not being checked for any stock, because the SEC data needs a contact e-mail that is not set. Impact: no stock can receive “Buy” until this is fixed.'))) : null,
    sigGuide(),
    rows.length ? sigKpis(SIG.data.market, rows) : null,
    sigMarketSimple(SIG.data.market),
    sigSectors(SIG.data.market),
    rows.length ? sigScoreChart(rows) : null,
    card(null, null, h('div', null, picker, absent.length ? h('p', { class: 'muted small notr' }, tr('Not analysed in today’s run.') + ' ' + absent.join(', ')) : null), null, 'c12'),
    open ? card(tr('3. Why: {symbol}').replace('{symbol}', open) + ' · ' + (universe().find(x => x.symbol === open)?.company || ''), 'Click another stock in the chart above to see its reasons.', sigStock(open), null, 'c12') : null,
    h('p', { class: 'muted small mt' }, tr('Sources:'), ' SEC EDGAR · Yahoo Finance · FRED · CFTC · ApeWisdom. ', tr('Rules are starting points that have not been backtested here. Missing data is shown as missing and scored 0, never estimated. Research, not investment advice.')));
};
