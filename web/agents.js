'use strict';
/* ================= Programs installed on the owner's PC, queried for the current Top 10 ================= */
const AGENT_PROGRAMS = [['tradingagents', 'TradingAgents', 'https://github.com/TauricResearch/TradingAgents'], ['vibe', 'Vibe-Trading', 'https://github.com/HKUDS/Vibe-Trading']];
const AGENTS = { program: 'tradingagents', data: null, loading: false, error: '', timer: null };
const AGENT_RATING = { Buy: 'good', Overweight: 'good', Hold: 'mid', Underweight: 'bad', Sell: 'bad', Bullish: 'good', Neutral: 'mid', Bearish: 'bad' };
/* runs start on the PC itself; from the online copy or a phone they become a GitHub request the Mac picks up (pc_requests.py) */
const PC_REPO = 'afilipv08/dashivo-sp500-research';
const PC_ON_THIS_PC = () => !window.dashboardStatic && ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(location.hostname);
const PC_REQ = { list: null, loading: false, at: 0 };
const PC_NAMES = { tradingagents: 'TradingAgents', vibe: 'Vibe-Trading', all: 'TradingAgents + Vibe-Trading' };
function pcRequest(program, symbols) {
  if (!symbols.length) return;
  const title = 'PC run: ' + PC_NAMES[program] + ' for ' + symbols.length + ' stocks (' + new Date().toISOString().slice(0, 10) + ')';
  const body = ['program: ' + program, 'symbols: ' + symbols.join(', '), '', 'Requested from the Dashivo site. The Mac picks this up within about two minutes (it must be on),',
    'runs the program for these stocks, publishes the answers to the site and closes this request.'].join('\n');
  window.open('https://github.com/' + PC_REPO + '/issues/new?' + new URLSearchParams({ title, body, labels: 'pc-run' }), '_blank', 'noopener');
  toast(tr('GitHub opened: press “Create” to send the request to your PC.'));
  PC_REQ.at = 0; setTimeout(() => { pcRequestsLoad(true); }, 20000);
}
/* the latest requests and their state, from GitHub's public API (no sign-in) */
async function pcRequestsLoad(force) {
  if (PC_REQ.loading || (!force && Date.now() - PC_REQ.at < 60000)) return;
  PC_REQ.loading = true;
  try {
    const r = await fetch('https://api.github.com/repos/' + PC_REPO + '/issues?labels=pc-run&state=all&per_page=6&sort=created&direction=desc', { headers: { Accept: 'application/vnd.github+json' } });
    if (r.ok) PC_REQ.list = (await r.json()).filter(i => !i.pull_request);
  } catch (e) { }
  PC_REQ.loading = false; PC_REQ.at = Date.now();
  if (['agents', 'summary'].includes(App.route())) App.render();
}
function pcRequestState(i) {
  if (i.state === 'closed') return ['Done', 'good'];
  return (i.labels || []).some(l => l.name === 'pc-running') ? ['Running on the PC', 'warn'] : ['Waiting for the PC', 'mid'];
}
function pcRequestsCard() {
  pcRequestsLoad();
  const list = PC_REQ.list;
  if (!list || !list.length) return null;
  if (list.some(i => i.state === 'open')) setTimeout(() => { if (['agents', 'summary'].includes(App.route())) pcRequestsLoad(true); }, 60000);
  return h('div', { class: 'pc-reqs' }, h('small', { class: 'muted' }, tr('Latest requests sent to your PC')),
    ...list.map(i => { const [st, cls] = pcRequestState(i), prog = (/program:\s*(\w+)/.exec(i.body || '') || [])[1];
      return h('a', { class: 'pc-req', href: i.html_url, target: '_blank', rel: 'noopener' }, h('span', { class: 'tech-verdict agent-' + cls }, tr(st)),
        h('b', null, PC_NAMES[prog] || i.title), h('span', { class: 'muted small notr' }, '#' + i.number + ' · ' + new Date(i.created_at).toLocaleString(I18N.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })),
        i.comments ? h('span', { class: 'muted small' }, i.comments + ' ' + tr('comments')) : null); }));
}
/* the button that analyses the Top 10 with a program: runs at once on the PC, otherwise sends a request */
function pcRunButton(program, symbols, onPc) {
  return btn(tr('Analyse the Top 10 with') + ' ' + PC_NAMES[program], 'play', () => PC_ON_THIS_PC() ? onPc() : pcRequest(program, symbols), 'pc-go');
}
const agentSymbols = () => { const sel = selection(); return sel ? ranked(sel).slice(0, 10).map(r => r.symbol) : []; };
const agentReportDay = () => { const m = /^(\d{2}) (\d{2}) (\d{4})/.exec(DATA.sourceDate || ''); return m ? m[3] + '-' + m[2] + '-' + m[1] : null; };
async function agentsLoad() {
  if (AGENTS.loading) return;
  AGENTS.loading = true;
  const program = AGENTS.program;
  try { const data = await runRequest('/api/agents?program=' + program + '&symbols=' + encodeURIComponent(agentSymbols().join(','))); if (program === AGENTS.program) { AGENTS.data = data; AGENTS.error = ''; } }
  catch (e) { AGENTS.error = e.message || 'AI agent results are unavailable.'; }
  AGENTS.loading = false;
  clearTimeout(AGENTS.timer);
  if (AGENTS.data?.run?.running) AGENTS.timer = setTimeout(() => { if (App.route() === 'agents') agentsLoad(); }, 15000);
  if (App.route() === 'agents') App.render();
}
/* a stock needs a run when it has no saved conclusion or the saved one predates the report behind the current Top 10 */
const agentNeedsRun = (symbol, results, day) => !results[symbol] || (day && results[symbol].date < day);
async function agentsRun(symbols) {
  if (!symbols.length) return;
  if (!confirm(tr('Run the AI agents for') + ' ' + symbols.join(', ') + '? ' + tr('This uses your own program and AI account, takes several minutes per stock, and runs one stock at a time.'))) return;
  try { await runRequest('/api/agents/run', 'POST', { symbols, program: AGENTS.program }); toast('AI agent run started'); }
  catch (e) { toast(e.message); }
  AGENTS.loading = false; agentsLoad();
}
/* open the program's own interface on this PC; what is done there is read back into the table */
async function agentsOpen(program, symbol) {
  const win = program === 'vibe' ? window.open('about:blank', '_blank') : null;   // opened at the click, so the browser does not block it
  toast(program === 'vibe' ? tr('Starting Vibe-Trading… (the first start takes up to a minute)') : tr('Opening TradingAgents in a Terminal window…'));
  try {
    const r = await runRequest('/api/agents/open', 'POST', { program, symbol: symbol || null });
    if (r.url) { if (win) win.location = r.url; else window.open(r.url, '_blank', 'noopener'); }
  } catch (e) { if (win) win.close(); toast(tr(e.message)); }
}
function agentTabs() {
  return h('div', { class: 'seg' }, AGENT_PROGRAMS.map(([key, label]) => h('button', { class: AGENTS.program === key ? 'on' : '', onclick: () => { AGENTS.program = key; AGENTS.data = null; AGENTS.error = ''; clearTimeout(AGENTS.timer); App.render(); } }, label)));
}
function agentRow(sym, r, run, day, program) {
  const stock = universe().find(x => x.symbol === sym) || { symbol: sym, company: '' }, old = r && day && r.date < day;
  const detail = r?.text ? h('details', { class: 'agent-full' }, h('summary', null, tr('Full answer')), h('pre', { class: 'notr' }, r.text)) : null;
  return h('tr', null,
    h('td', null, h('div', { class: 'sym-cell' }, logoEl(sym, 22), h('div', null, h('b', { class: 'notr' }, sym), h('div', { class: 'muted small notr' }, stock.company)))),
    h('td', null, r ? h('span', { class: 'tech-verdict agent-' + (AGENT_RATING[r.rating] || 'mid') }, r.rating ? tr(r.rating) : r.ratingText || '—') : h('span', { class: 'muted' }, run.current === sym ? tr('Running') : tr('No run yet'))),
    h('td', { class: 'notr' }, r ? [r.date, old ? h('div', { class: 'muted small' }, tr('older than the current report')) : null] : '—'),
    h('td', { class: 'tech-sum agents-sum notr' }, r?.summary || '—', detail),
    h('td', null, h('div', { class: 'agent-links' },
      r?.html && program === 'tradingagents' && PC_ON_THIS_PC() ? h('a', { class: 'etoro-open', href: '/agents-report/' + encodeURIComponent(r.report), target: '_blank', rel: 'noopener noreferrer' }, tr('Open full report') + ' ↗') : null,
      !PC_ON_THIS_PC() ? null : h('button', { class: 'btn sm ghost', title: tr('Analyse this stock inside the app; the answer comes back here'), onclick: e => { e.stopPropagation(); agentsOpen(program, sym); } }, tr('In the app')),
      r?.source === 'app' ? h('small', { class: 'muted' }, tr('from the app')) : null)));
}
Views.agents = () => {
  if (!AGENTS.data && !AGENTS.loading && !AGENTS.error) agentsLoad();
  const [, label, link] = AGENT_PROGRAMS.find(p => p[0] === AGENTS.program);
  const heading = card('AI agents', 'Short conclusions from programs installed on your PC (TradingAgents, Vibe-Trading) for the stocks of the current Top 10. Each run is saved in this platform; the table shows the latest saved answer per stock. Model output, not investment advice.', agentTabs(), null, 'c12');
  if (AGENTS.error && !AGENTS.data) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, AGENTS.error)));
  if (!AGENTS.data) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Loading…'))));
  const d = AGENTS.data, symbols = agentSymbols(), day = agentReportDay(), run = d.run || {}, results = d.results || {};
  const online = window.dashboardStatic;
  if (!symbols.length) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('No ranked stocks in the active selection.'))));
  if (PC_ON_THIS_PC() && !d.available) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('The program was not found. Install it, or point the dashboard to its folder (TRADINGAGENTS_DIR or VIBE_TRADING_BIN) before starting it.'))));
  const need = symbols.filter(s => agentNeedsRun(s, results, day));
  const mine = run.program === AGENTS.program;
  const status = run.running ? h('div', { class: 'banner' }, icon('sched', 18), h('b', null, tr('Running')), h('span', null, (AGENT_PROGRAMS.find(p => p[0] === run.program) || [])[1] || ''), h('span', { class: 'notr' }, run.current || ''),
    h('span', { class: 'muted' }, tr('Waiting') + ': ' + (run.queue || []).length + ' · ' + tr('Done') + ': ' + (run.done || []).length)) : null;
  const errors = mine ? Object.entries(run.errors || {}).map(([s, m]) => h('div', { class: 'banner' }, icon('alert', 18), h('b', { class: 'notr' }, s), h('span', null, tr(m)))) : [];
  const runBtn = btn(need.length ? tr('Run for missing or outdated') + ' (' + need.length + ')' : tr('All conclusions are up to date'), 'play', () => agentsRun(need), 'sm');
  if (run.running || !need.length) runBtn.disabled = true;
  const go = pcRunButton(AGENTS.program, need.length ? need : symbols, () => agentsRun(need.length ? need : symbols));
  if (run.running && PC_ON_THIS_PC()) go.disabled = true;
  const hero = h('div', { class: 'pc-hero' }, go, h('div', { class: 'pc-hero-t' }, h('b', null, PC_ON_THIS_PC() ? tr('Runs now on this PC.') : tr('Sends a request to your PC.')),
    h('span', { class: 'muted small' }, PC_ON_THIS_PC() ? tr('One stock at a time, a few minutes each; the answers appear in the table below.')
      : tr('GitHub opens with the request filled in: press “Create”. Your Mac (it must be on) starts within about two minutes, runs the program and the answers appear here after the site updates.')),
    h('span', { class: 'muted small' }, need.length ? tr('Stocks without an up-to-date answer') + ': ' + need.join(', ') : tr('All answers are up to date; the button runs all ten again.'))), pcRequestsCard());
  const actions = !PC_ON_THIS_PC() ? h('div', { class: 'row' }, h('span', { class: 'muted small' }, tr('Opening the program’s own window works only on the PC.')))
    : h('div', { class: 'row' }, runBtn, btn(tr('Run for all ten'), 'play', () => agentsRun(symbols), 'sm ghost'),
      btn(tr('Open') + ' ' + label, 'right', () => agentsOpen(AGENTS.program), 'sm ghost'), btn(tr('Refresh from the app'), 'sched', () => { AGENTS.loading = false; agentsLoad(); }, 'sm ghost'), h('span', { class: 'sp' }), h('span', { class: 'muted small notr' }, tr('Checked') + ' ' + new Date(d.checkedAt).toLocaleTimeString(I18N.locale, { hour: '2-digit', minute: '2-digit' })));
  const table = h('div', { class: 'tbl-wrap' }, h('table', { class: 'sp-tbl agents-tbl' },
    h('thead', null, h('tr', null, ['Stock', 'Rating', 'Analysis date', 'Conclusion', 'Report'].map(x => h('th', null, tr(x))))),
    h('tbody', null, symbols.map(sym => agentRow(sym, results[sym], run, day, AGENTS.program)))));
  return h('div', null, heading, status, ...errors, card(null, null, h('div', null, hero, actions, table), null, 'c12'),
    h('p', { class: 'muted small mt' }, tr('Source:'), ' ', ivLink(label, link), ' · ', tr('Runs use the provider and models you set up in the program; no key is read or published. Research output from AI models can be wrong; it is not investment advice.')));
};
