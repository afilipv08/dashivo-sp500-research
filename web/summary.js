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
  if (est && est.n >= 2) { const low = est.confidence === 'low'; out.value = { vote: low ? 0 : est.upside >= SUM_VALUE_STEP ? 1 : est.upside <= -SUM_VALUE_STEP ? -1 : 0, text: signedPct(est.upside), title: tr('Reliable fair value') + ' ' + usd1(est.median) + ' · ' + est.n + ' ' + tr('estimates') + (est.confidence ? ' · ' + tr(VAL_CONF[est.confidence]) : '') + (low ? ' · ' + tr('the sources disagree too much to vote') : '') }; }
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

/* ---- click a check: what it measures, why it voted so, the rule and the impact ---- */
const SUM_WHAT = {
  tech: 'Reads the price chart: 15 moving averages, 11 oscillators such as RSI, 4 volume checks and 3 relative-strength checks. Each votes buy, neutral or sell, and the votes are averaged into one score from −1 to +1.',
  fund: 'Judges the company itself: growth, profitability, financial health and valuation, compared with the median of its sector.',
  value: 'Compares the price with a reliable fair value: the middle of several estimates, where sources that usually agree with the others count more and extreme values are left out.',
  cons: 'Counts how many Wall Street analysts rate the stock Buy or Strong Buy.',
  sig: 'Combines the market regime, the technical trend, the company quality and the valuation into one BUY, WATCH, PASS or AVOID decision.',
  agent: 'An AI agent program running on your PC reads data and news and gives its own rating.'
};
const SUM_RULE = {
  tech: 'Strong Buy above +0.5, Buy above +0.1, Neutral in between, Sell below −0.1, Strong Sell below −0.5. Buy and Strong Buy count as positive, Sell and Strong Sell as negative.',
  fund: 'Positive when the score is +0.1 or higher, negative at −0.1 or lower, neutral in between.',
  value: 'Positive when the fair value is 15% or more above the price, negative when it is 15% or more below. When the sources disagree too much (low agreement) the vote stays neutral.',
  cons: 'Positive at 70% or more Buy + Strong Buy, negative at 40% or less.',
  sig: 'BUY is positive, WATCH neutral, PASS and AVOID negative.',
  agent: 'Buy, Overweight and Bullish are positive; Underweight, Sell and Bearish negative; the rest neutral.'
};
const SUM_SCALE = {
  tech: [[1, 'Score above +0.1 (Strong Buy above +0.5)'], [0, 'Score between −0.1 and +0.1 (Neutral)'], [-1, 'Score below −0.1 (Strong Sell below −0.5)']],
  fund: [[1, 'Score +0.1 or higher'], [0, 'Score between −0.1 and +0.1'], [-1, 'Score −0.1 or lower']],
  value: [[1, 'Fair value at least 15% above the price'], [0, 'Within 15% of the price, or the sources disagree too much'], [-1, 'Fair value at least 15% below the price']],
  cons: [[1, '70% or more of analysts say Buy or Strong Buy'], [0, 'Between 40% and 70%'], [-1, '40% or less say Buy or Strong Buy']],
  sig: [[1, 'BUY'], [0, 'WATCH'], [-1, 'PASS or AVOID']],
  agent: [[1, 'Buy, Overweight or Bullish'], [0, 'Hold, Neutral and anything else'], [-1, 'Underweight, Sell or Bearish']]
};
const SUM_USE = {
  tech: 'Use it for timing: it tells you whether the price trend and momentum are with you today, not whether the company is good.',
  fund: 'Use it to judge the business itself: a good score means a healthy company compared with its sector, whatever the price does this week.',
  value: 'Use it to avoid overpaying: a positive vote means the price is below what several estimates say it is worth.',
  cons: 'Use it as a sign of agreement: many Buy ratings mean the professionals broadly share the view. It is a crowd, so it can be wrong together.',
  sig: 'Use it as the decision about the right day to buy: it checks the market, the company and the price together.',
  agent: 'Use it as a second opinion: an AI agent reads data and news independently of the other checks.'
};
const SUM_LIMIT = {
  tech: 'It looks only at past prices and does not know about news or results.',
  fund: 'The accounts are published with a delay, so recent changes in the business may not show yet.',
  value: 'Fair value is an estimate. When the sources disagree the vote stays neutral.',
  cons: 'Analysts are far more often positive than negative, so compare stocks with each other.',
  sig: 'It is a timing checklist, not a prediction of the price.',
  agent: 'AI ratings can be wrong and change from one run to the next. Check the date of the run.'
};
const SUM_VOTE = { 1: 'Positive', 0: 'Neutral', '-1': 'Negative' };
const SUM_ROUTE = { tech: 'technical', fund: 'fundamental', value: 'intrinsic', sig: 'signals', ta: 'agents', vibe: 'agents' };
function sumDetails(key, stock, signal) {
  const out = [], sym = stock.symbol;
  if (key === 'tech') {
    const t = techOf(sym); if (!t) return out;
    out.push(h('p', { class: 'muted small' }, tr('Technical score (from −1 all sell to +1 all buy), with its groups:')),
      h('div', { class: 'vd-gauges' }, h('div', null, h('span', null, tr('Overall')), techGauge(t.rating.composite)), ...TECH_GROUPS.map(([k, l]) => h('div', null, h('span', null, tr(l)), techGauge(t.rating[k])))));
    const rsi = t.indicators.rsi;
    if (rsi != null) out.push(h('p', { class: 'vd-line' }, tr(rsi >= 70 ? 'RSI {v}: a 0–100 gauge of how fast the price rose lately. Above 70 means a strong run that may be stretched (overbought), so a pause or pullback becomes more likely. Patience can pay even when the overall verdict is Buy.' : rsi <= 30 ? 'RSI {v}: a 0–100 gauge of how fast the price rose lately. Below 30 means a sharp fall that may be overdone (oversold), so a bounce becomes more likely. It can still keep falling.' : 'RSI {v}: a 0–100 gauge of how fast the price rose lately. Between 30 and 70 is the normal zone: neither stretched nor overdone.').replace('{v}', nf(rsi, 0)), ' ', tr('RSI alone is not the verdict; it is one of the 11 oscillators.')));
    if (t.indicators.adx != null) out.push(h('p', { class: 'vd-line' }, tr('ADX {v}: strength of the trend, whatever its direction. Above 25 is a strong trend, below 20 a weak one.').replace('{v}', nf(t.indicators.adx, 0))));
    if (t.levels?.support || t.levels?.resistance) out.push(h('p', { class: 'vd-line' }, tr('Support {s} · resistance {r}: the nearest recent low and high. Near support the price has less room to fall; near resistance, less room to rise.').replace('{s}', t.levels.support ? usd1(t.levels.support) : '—').replace('{r}', t.levels.resistance ? usd1(t.levels.resistance) : '—')));
  } else if (key === 'fund') {
    const f = fundOf(sym); if (!f) return out;
    out.push(h('p', { class: 'muted small' }, tr('Fundamental score (from −1 very weak to +1 very strong), with its pillars:')),
      h('div', { class: 'vd-gauges' }, h('div', null, h('span', null, tr('Overall')), techGauge(f.score)), ...FUND.data.pillars.map(pl => h('div', null, h('span', null, tr(pl.label)), techGauge(f.pillars[pl.key])))));
    if (num(f.metrics.forwardPE)) out.push(h('p', { class: 'vd-line' }, tr('Forward P/E {v}: the price divided by next year’s expected profit per share. Lower means cheaper, but compare it with the sector.').replace('{v}', nf(f.metrics.forwardPE, 1))));
  } else if (key === 'value') {
    const est = INTRINSIC.loaded ? ivEstimates(stock) : null;
    if (est) out.push(h('p', { class: 'vd-line' }, tr('Reliable fair value from {n} estimates: {m}, versus a price of {p} ({u}).').replace('{n}', est.n).replace('{m}', usd1(est.median)).replace('{p}', usd1(num(stock[LIVE_COL]) ? stock[LIVE_COL] : stock.price)).replace('{u}', signedPct(est.upside))));
  } else if (key === 'cons') {
    out.push(recBar(stock));
  } else if (key === 'sig') {
    const sg = sigOf(sym);
    if (sg) out.push(h('p', { class: 'vd-line' }, tr(sg.conclusion.summary), ' ▲ ' + sg.conclusion.up + ' · ▼ ' + sg.conclusion.down + ' · ' + tr('Score') + ' ' + sigNum(sg.funnel.final)));
  }
  return out;
}
function sumPanel(key, label, stock, signal) {
  const kind = key === 'ta' || key === 'vibe' ? 'agent' : key;
  const impact = signal.vote > 0 ? 'Impact: this check supports buying.' : signal.vote < 0 ? 'Impact: this check argues against buying. Understand why before you buy.' : 'Impact: this check neither supports nor argues against buying.';
  const route = SUM_ROUTE[key];
  const block = (n, title, ...body) => h('div', { class: 'vd-blk' }, h('div', { class: 'vd-bt' }, h('span', { class: 'vd-n' }, n), tr(title)), ...body.filter(Boolean));
  const scale = h('div', { class: 'vd-scale' }, SUM_SCALE[kind].map(([vote, text]) => h('div', { class: 'vd-sc' + (vote === signal.vote ? ' on' : '') },
    sumChip(vote, tr(SUM_VOTE[vote])), h('span', null, tr(text)), vote === signal.vote ? h('b', { class: 'vd-here' }, '◄ ' + tr('This stock')) : null)));
  return h('div', { class: 'vd-detail' },
    h('div', { class: 'vd-dh' }, h('b', null, tr(label)), sumChip(signal.vote, signal.text), h('span', { class: 'sp' }), h('button', { class: 'btn sm ghost', onclick: () => { SUM.open = null; App.render(); } }, '✕')),
    block(1, 'What it measures', h('p', { class: 'vd-line' }, tr(SUM_WHAT[kind]))),
    block(2, 'Today for this stock', signal.title ? h('p', { class: 'vd-line notr' }, signal.title) : null, ...sumDetails(key, stock, signal)),
    block(3, 'Scale: when is it positive, neutral or negative?', scale),
    block(4, 'How to use it', h('p', { class: 'vd-line' }, tr(SUM_USE[kind])), h('p', { class: 'vd-line vd-lim' }, h('b', null, tr('Limit') + ': '), tr(SUM_LIMIT[kind])), h('div', { class: 'fg-impact', style: { margin: '6px 0' } }, h('p', null, tr(impact)))),
    route ? btn(tr('Open the full analysis'), 'right', () => { if (key === 'tech') TECH.open = stock.symbol; if (key === 'fund' && typeof FUND !== 'undefined') FUND.open = stock.symbol; App.go(route); }, 'sm') : null);
}
Views.summary = () => {
  techLoad(); fundLoad(); sigLoad(); if (!INTRINSIC.loaded) ivLoad(); if (!SUM.loaded) sumLoadAgents();
  const guide = h('div', { class: 'vd-guide' },
    [['1', 'Each card is one stock. Its rows are seven independent checks.'], ['2', 'Green is positive, grey neutral, red negative. Click a row to see what it measures, why it voted so and how to use it.'], ['3', 'The overall label counts positive minus negative checks: +2 or more is Leaning positive, −2 or less is Leaning negative, anything else is Mixed.']]
      .map(([n, t]) => h('div', { class: 'vd-g' }, h('span', { class: 'vd-n' }, n), h('span', null, tr(t)))));
  const heading = card('General verdict', 'Seven checks on every stock of your Top buy stocks side by side.', guide, null, 'c12');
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
      h('div', { class: 'vd-rows' }, SUM_COLUMNS.map(([key, label]) => { const id = stock.symbol + '|' + key, open = SUM.open === id; return h('div', { class: 'vd-row' + (signals[key] ? ' click' : '') + (open ? ' open' : ''), role: signals[key] ? 'button' : null, tabindex: signals[key] ? '0' : null, onclick: signals[key] ? () => { SUM.open = open ? null : id; App.render(); } : null, onkeydown: e => { if (signals[key] && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); SUM.open = open ? null : id; App.render(); } } }, h('span', null, tr(label), signals[key] ? h('i', { class: 'vd-more' }, open ? '▾' : '›') : null), signals[key] ? sumChip(signals[key].vote, signals[key].text) : h('span', { class: 'muted' }, '—')); })),
      (() => { const [k, l] = SUM_COLUMNS.find(([kk]) => SUM.open === stock.symbol + '|' + kk) || []; return k && signals[k] ? sumPanel(k, l, stock, signals[k]) : null; })(),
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
