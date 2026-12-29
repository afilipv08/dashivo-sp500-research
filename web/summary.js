'use strict';
/* ================= Verdict: every analysis of the current Top 10 side by side ================= */
const SUM = { agents: {}, loading: false, error: '', run: null, timer: null };
const SUM_PROGRAMS = ['tradingagents', 'vibe'];
async function sumLoadAgents() {
  if (SUM.loading) return;
  SUM.loading = true;
  const symbols = agentSymbols().join(',');
  try {
    for (const program of SUM_PROGRAMS) { const d = await runRequest('/api/agents?program=' + program + '&symbols=' + encodeURIComponent(symbols)); SUM.agents[program] = d.results || {}; SUM.run = d.run || null; }
    SUM.error = '';
  } catch (e) { SUM.error = e.message; SUM.agents = SUM.agents || {}; }
  SUM.loading = false; SUM.loaded = true;
  clearTimeout(SUM.timer);
  if (SUM.run?.running) SUM.timer = setTimeout(() => { if (App.route() === 'summary') sumLoadAgents(); }, 15000);   // follow the run, show answers as they are saved
  if (App.route() === 'summary') App.render();
}
/* one button: every program for the whole Top 10, one after the other, each answer saved in the platform */
async function sumRunAll(symbols) {
  if (!confirm(tr('Run the AI agents for') + ' ' + symbols.join(', ') + ' (TradingAgents, Vibe-Trading)? ' + tr('This uses your own program and AI account, takes several minutes per stock, and runs one stock at a time.'))) return;
  try { await runRequest('/api/agents/run', 'POST', { symbols, program: 'all' }); toast('AI agent run started'); } catch (e) { toast(e.message); }
  SUM.loading = false; sumLoadAgents();
}
const SUM_VALUE_STEP = 0.15;   // a median estimate 15% above / below the price counts as cheap / expensive
const sumChip = (vote, text, title) => h('span', { class: 'tech-verdict agent-' + (vote > 0 ? 'good' : vote < 0 ? 'bad' : 'mid'), title: title || '' }, text);
const sumCell = signal => h('td', null, signal ? sumChip(signal.vote, signal.text, signal.title) : h('span', { class: 'muted' }, '—'));
function sumSignals(stock) {
  const out = {};
  const tv = techVerdict(stock.symbol);
  if (tv) out.tech = tv;
  const fv = fundVerdict(stock.symbol);
  if (fv) out.fund = fv;
  const est = INTRINSIC.loaded ? ivEstimates(stock) : null;
  if (est && est.n >= 2) out.value = { vote: est.upside >= SUM_VALUE_STEP ? 1 : est.upside <= -SUM_VALUE_STEP ? -1 : 0, text: signedPct(est.upside), title: tr('Median of') + ' ' + est.n + ' ' + tr('estimates') + ': ' + usd1(est.median) };
  const ta = SUM.agents.tradingagents?.[stock.symbol];
  if (ta?.rating) out.ta = { vote: AGENT_RATING[ta.rating] === 'good' ? 1 : AGENT_RATING[ta.rating] === 'bad' ? -1 : 0, text: tr(ta.rating), title: ta.date + ' · ' + (ta.summary || '') };
  if (num(stock.support)) out.cons = { vote: stock.support >= .7 ? 1 : stock.support <= .4 ? -1 : 0, text: pctf(stock.support) + ' ' + tr('buy'), title: tr('Share of analysts saying Buy or Strong Buy.') };
  const sg = sigVerdict(stock.symbol);
  if (sg) out.sig = sg;
  const vt = SUM.agents.vibe?.[stock.symbol];
  if (vt?.rating) out.vibe = { vote: AGENT_RATING[vt.rating] === 'good' ? 1 : AGENT_RATING[vt.rating] === 'bad' ? -1 : 0, text: tr(vt.rating), title: vt.date + ' · ' + (vt.summary || '') };
  return out;
}
const SUM_COLUMNS = [['tech', 'Technical analysis'], ['fund', 'Fundamental analysis'], ['value', 'Fair value'], ['cons', 'Analysts'], ['sig', 'Signals'], ['ta', 'TradingAgents'], ['vibe', 'Vibe-Trading']];
function sumOverall(signals) {
  const votes = Object.values(signals).map(s => s.vote), up = votes.filter(v => v > 0).length, down = votes.filter(v => v < 0).length, net = up - down;
  const label = votes.length < 2 ? 'Not enough signals' : net >= 2 ? 'Leaning positive' : net <= -2 ? 'Leaning negative' : 'Mixed';
  return { up, down, n: votes.length, label, vote: label === 'Leaning positive' ? 1 : label === 'Leaning negative' ? -1 : 0 };
}
Views.summary = () => {
  techLoad(); fundLoad(); sigLoad(); if (!INTRINSIC.loaded) ivLoad(); if (!SUM.loaded) sumLoadAgents();
  const heading = card('Verdict', 'Seven checks on every stock of your Top side by side. Green is positive, grey neutral, red negative. Hover a check for the reason.', null, null, 'c12');
  const picks = topPicks(), top = picks || [];
  if (!picks) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Correct the active filters before viewing the Top 10.'))));
  if (!top.length) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('No ranked stocks in the active selection.'))));
  if (!(TECH.data || TECH.error) || !(FUND.data || FUND.error) || !(SIG.data || SIG.error) || !INTRINSIC.loaded || !SUM.loaded) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Loading…'))));
  let rows = top.map((stock, i) => { const signals = sumSignals(stock); return { stock, signals, overall: sumOverall(signals), rank: i }; });
  if (SUM.sort !== 'top') rows = rows.slice().sort((x, y) => (y.overall.up - y.overall.down) - (x.overall.up - x.overall.down) || x.rank - y.rank);
  const lbl = Object.fromEntries(SUM_COLUMNS), cnt = k => rows.filter(r => r.overall.label === k).length;
  const best = rows.filter(r => r.overall.vote > 0 && r.overall.down === 0).slice(0, 3).map(r => r.stock.symbol);
  const summary = card('In short', null, h('div', { class: 'fg-impact', style: { margin: 0 } },
    h('p', null, tr('{p} of {n} stocks lean positive, {m} are mixed, {k} lean negative.').replace('{p}', cnt('Leaning positive')).replace('{n}', rows.length).replace('{m}', cnt('Mixed') + cnt('Not enough signals')).replace('{k}', cnt('Leaning negative'))),
    h('p', null, best.length ? tr('Most agreed, with no negative check:') + ' ' + best.join(', ') + '.' : tr('No stock has all checks pointing the same way.')),
    h('p', null, tr('Impact: a stock with many green checks and no red one has several independent reasons behind it. A red check means you should understand it before buying.'))), null, 'c12');
  const cardFor = ({ stock, signals, overall }) => {
    const against = SUM_COLUMNS.filter(([k]) => signals[k]?.vote < 0).map(([k, l]) => tr(l) + ' (' + signals[k].text + ')');
    const missing = SUM_COLUMNS.filter(([k]) => !signals[k]).length;
    return h('div', { class: 'vd-card' },
      h('div', { class: 'vd-head' }, logoEl(stock.symbol, 26), h('div', { class: 'vd-name' }, h('b', { class: 'notr' }, stock.symbol), h('small', { class: 'muted notr' }, stock.company)),
        h('div', { class: 'vd-over' }, sumChip(overall.vote, tr(overall.label)), h('small', { class: 'muted notr' }, overall.up + ' / ' + overall.n + ' ' + tr('positive')))),
      h('div', { class: 'vd-rows' }, SUM_COLUMNS.map(([key, label]) => h('div', { class: 'vd-row' }, h('span', null, tr(label)), signals[key] ? sumChip(signals[key].vote, signals[key].text, signals[key].title) : h('span', { class: 'muted' }, '—')))),
      h('p', { class: 'vd-note' }, against.length ? tr('Against:') + ' ' + against.join(', ') + '.' : overall.up ? tr('No negative check.') : tr('No clear signal yet.')),
      missing ? h('small', { class: 'muted' }, tr('{n} checks have no data yet.').replace('{n}', missing)) : null);
  };
  const sorter = h('div', { class: 'row' }, h('small', { class: 'muted' }, tr('Sort by')), selectEl([['agree', tr('Most checks positive')], ['top', tr('Top order')]], SUM.sort || 'agree', v => { SUM.sort = v; App.render(); }, 'sel sm'));
  const table = h('div', null, sorter, h('div', { class: 'vd-grid mt' }, rows.map(cardFor)));
  const run = SUM.run || {}, names = { tradingagents: 'TradingAgents', vibe: 'Vibe-Trading', all: 'TradingAgents + Vibe-Trading' };
  const runBtn = btn(tr('Run all programs for the Top 10'), 'play', () => sumRunAll(top.slice(0, 10).map(r => r.symbol)), 'sm');
  if (run.running) runBtn.disabled = true;
  const status = run.running ? h('div', { class: 'banner' }, icon('sched', 18), h('b', null, tr('Running')), h('span', null, names[run.program] || ''), h('span', { class: 'notr' }, run.current || ''),
    h('span', { class: 'muted' }, tr('Waiting') + ': ' + (run.queue || []).length + ' · ' + tr('Done') + ': ' + (run.done || []).length)) : null;
  const bar = h('div', null, h('div', { class: 'row' }, pcRunButton('all', top.slice(0, 10).map(r => r.symbol), () => sumRunAll(top.slice(0, 10).map(r => r.symbol))),
    h('span', { class: 'muted small' }, PC_ON_THIS_PC() ? tr('Starts TradingAgents and Vibe-Trading on your PC for these stocks and saves every answer here.')
      : tr('Sends a request to your PC through GitHub (press “Create”); the Mac runs both programs and the answers appear here after the site updates.'))), pcRequestsCard());
  return h('div', null, heading, appliedBanner(), status, bar ? card(null, null, bar, null, 'c12') : null, summary, card(null, null, table, null, 'c12'),
    h('p', { class: 'muted small mt' }, tr('Votes: technical Buy or Strong Buy / Sell or Strong Sell; fundamentals Strong or Good / Weak or Very weak; fair value median 15% or more above / below the price (needs two estimates); program ratings Buy, Overweight, Bullish / Underweight, Sell, Bearish. Equal weights; the signals are not independent (the programs read the same market data) and thresholds are baseline choices. Not investment advice.'), ' ', tr('Signals: BUY votes positive, WATCH neutral, PASS or AVOID negative.')));
};
