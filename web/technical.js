'use strict';
/* ================= Technical analysis: 33 indicator votes per stock, computed at build time (technical.py → data/technical.json) ================= */
const TECH = { data: null, loading: false, error: '', open: null, extra: '' };
const TECH_GROUPS = [['ma', 'Moving averages'], ['osc', 'Oscillators'], ['volume', 'Volume'], ['strength', 'Relative strength']];
const TECH_CAT_CLASS = { 'Strong Buy': 'good', Buy: 'good', Neutral: 'mid', Sell: 'bad', 'Strong Sell': 'bad' };
async function techLoad() {
  if (TECH.loading || TECH.data) return;
  TECH.loading = true;
  try { TECH.data = await runRequest('/api/technical'); TECH.error = ''; } catch (e) { TECH.error = e.message || 'Technical analysis data is unavailable.'; }
  TECH.loading = false;
  if (['technical', 'summary', 'sectors'].includes(App.route())) App.render();
}
const techOf = symbol => TECH.data?.stocks?.[symbol] || null;
/* the short verdict other pages show (Verdict, Sectors): the composite rating of this page */
function techVerdict(symbol) {
  const t = techOf(symbol); if (!t || !t.rating.category) return null;
  const c = t.rating.category;
  return { vote: c.includes('Buy') ? 1 : c.includes('Sell') ? -1 : 0, text: tr(c) + (t.indicators.rsi != null ? ' · RSI ' + nf(t.indicators.rsi, 0) : ''), title: techSummary(t) };
}
const techChip = (cat, extra) => cat ? h('span', { class: 'tech-verdict agent-' + (TECH_CAT_CLASS[cat] || 'mid') }, tr(cat) + (extra || '')) : h('span', { class: 'muted' }, '—');
const techScore = v => num(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), 2) : '—';
/* a −1…+1 gauge: the bar grows from the middle towards buy (right) or sell (left) */
function techGauge(v) {
  if (!num(v)) return h('span', { class: 'muted' }, '—');
  const width = Math.min(50, Math.abs(v) * 50);
  return h('div', { class: 'tg', title: techScore(v) }, h('i', { class: v >= 0 ? 'up' : 'down', style: { width: width + '%', [v >= 0 ? 'left' : 'right']: '50%' } }), h('b', { class: 'notr' }, techScore(v)));
}
function techSummary(t) {
  const r = t.rating, ind = t.indicators, parts = [];
  parts.push(tr('Composite') + ' ' + tr(r.category) + ' (' + techScore(r.composite) + ')');
  if (t.weekly?.category) parts.push(tr('weekly') + ' ' + tr(t.weekly.category));
  if (ind.adx != null) parts.push(ind.adx >= 25 ? tr('strong trend') + ' (ADX ' + nf(ind.adx, 0) + ')' : tr('weak trend') + ' (ADX ' + nf(ind.adx, 0) + ')');
  if (ind.rsi != null && (ind.rsi > 70 || ind.rsi < 30)) parts.push(ind.rsi > 70 ? tr('overbought') + ' (RSI ' + nf(ind.rsi, 0) + ')' : tr('oversold') + ' (RSI ' + nf(ind.rsi, 0) + ')');
  if (num(t.relative?.['6m'])) parts.push(tr('vs S&P 500, 6 months') + ' ' + signedPct(t.relative['6m']));
  return parts.join(' · ');
}
/* ---------- plain-language explanations: every vote (what it measures, when it says Buy / Sell, what it says now) and every value ---------- */
const MA_SPAN = { 10: 'about 2 weeks', 20: 'about 1 month', 30: 'about 6 weeks', 50: 'about 2.5 months', 100: 'about 5 months', 200: 'about 10 months' };
const MA_BUY = 'The price is above this average: it trades higher than its recent norm, a sign of an uptrend.';
const MA_SELL = 'The price is below this average: it trades lower than its recent norm, a sign of a downtrend.';
const RS_BUY = 'The stock beat the S&P 500 by more than 2 percentage points.', RS_SELL = 'The stock trailed the S&P 500 by more than 2 percentage points.';
const VOTE_HELP = {
  'VWMA 20': ['Volume-weighted average of the last 20 days: days with more shares traded count more, so it follows where most money changed hands.', MA_BUY, MA_SELL],
  'Hull MA 9': ['A fast, smooth 9-day average built to lag the price less than a normal average.', MA_BUY, MA_SELL],
  'Ichimoku Cloud': ['A Japanese trend system of lines drawn from the highs and lows of the last 9, 26 and 52 days.', 'All lines are stacked upward (short-term above long-term) and the price is above them: a clear uptrend.', 'All lines are stacked downward and the price is below them: a clear downtrend.'],
  'RSI 14': ['Relative Strength Index: how fast the price rose or fell over the last 14 days, on a 0–100 scale.', 'RSI is below 30 (the price fell a lot, \u201coversold\u201d) and has started to turn up.', 'RSI is above 70 (the price rose a lot, \u201coverbought\u201d) and has started to turn down.'],
  'Stochastic 14,3,3': ['Where today\u2019s close sits in the high–low range of the last 14 days: 0 = at the low, 100 = at the high. %K is the line, %D its average.', 'Both lines are below 20 (near the bottom of the range) and %K crosses above %D: a possible bounce.', 'Both lines are above 80 (near the top of the range) and %K drops below %D: a possible pullback.'],
  'CCI 20': ['Commodity Channel Index: how far the price is from its 20-day average, compared with its usual swings. Beyond ±100 is unusual.', 'CCI is below −100 (unusually low) and rising again.', 'CCI is above +100 (unusually high) and falling again.'],
  'ADX 14': ['Average Directional Index: how strong the trend is (ADX), and whether up-moves (+DI) or down-moves (−DI) dominate.', 'Up-moves dominate (+DI above −DI) and the trend is real (ADX above 20) and getting stronger.', 'Down-moves dominate (−DI above +DI) with ADX above 20, and ADX is falling.'],
  'Awesome Oscillator': ['The gap between the 5-day and 34-day averages of the mid price: short-term momentum against the longer-term one.', 'It crosses above zero, or is above zero and turns up again.', 'It crosses below zero, or is below zero and turns down again.'],
  'Momentum 10': ['Today\u2019s price minus the price 10 trading days ago: how fast the price is moving.', 'Momentum is higher than yesterday: the move is speeding up upward.', 'Momentum is lower than yesterday: the move is speeding up downward.'],
  'MACD 12,26,9': ['Moving Average Convergence Divergence: the gap between the 12-day and 26-day exponential averages (MACD line) and its own 9-day average (signal line).', 'The MACD line is above the signal line: upward momentum.', 'The MACD line is below the signal line: downward momentum.'],
  'Stochastic RSI': ['The Stochastic formula applied to RSI: where RSI sits in its own 14-day range. Very sensitive, it reacts early.', 'In a downtrend (price below its 50-day average) both lines are below 20 and %K crosses above %D: a possible bounce.', 'In an uptrend (price above its 50-day average) both lines are above 80 and %K drops below %D: a possible pullback.'],
  'Williams %R 14': ['Like Stochastic, on a 0 to −100 scale: near 0 the close is at the 14-day high, near −100 at the 14-day low.', 'It is below −80 (near the low) and rising.', 'It is above −20 (near the high) and falling.'],
  'Bull Bear Power': ['How far the day\u2019s high (buyers\u2019 power) and low (sellers\u2019 power) are from the 13-day exponential average.', 'In an uptrend, sellers\u2019 power is negative but weakening (rising).', 'In a downtrend, buyers\u2019 power is positive but weakening (falling).'],
  'Ultimate Oscillator': ['Buying pressure over 7, 14 and 28 days combined into one 0–100 value.', 'It is above 70: strong buying pressure.', 'It is below 30: weak buying pressure.'],
  'OBV vs 20-day average': ['On-Balance Volume: a running total that adds the day\u2019s volume when the price closes up and subtracts it when it closes down.', 'OBV is above its 20-day average: more volume on up days, money flowing in.', 'OBV is below its 20-day average: more volume on down days, money flowing out.'],
  'Chaikin Money Flow 20': ['Whether the price tends to close near the day\u2019s high (buying) or low (selling), weighted by volume, over 20 days; from −1 to +1.', 'It is above +0.05: closes near the highs on volume, buyers in control.', 'It is below −0.05: closes near the lows on volume, sellers in control.'],
  'Money Flow Index 14': ['An RSI that also counts volume, 0–100, over 14 days.', 'It is below 20 (oversold with volume) and rising.', 'It is above 80 (overbought with volume) and falling.'],
  'Up vs down volume, 20 days': ['Shares traded on up days against shares traded on down days, over the last 20 days.', 'Up-day volume is more than 1.2 times the down-day volume.', 'Down-day volume is more than 1.2 times the up-day volume.'],
  'vs S&P 500, 3 months': ['The stock\u2019s return over the last 3 months minus the S&P 500\u2019s return.', RS_BUY, RS_SELL],
  'vs S&P 500, 6 months': ['The stock\u2019s return over the last 6 months minus the S&P 500\u2019s return.', RS_BUY, RS_SELL],
  '12-1 month momentum vs S&P 500': ['The return from 12 months ago to 1 month ago (the last month is skipped because it often reverses), against the S&P 500 over the same span.', RS_BUY, RS_SELL]
};
function voteHelp(name) {
  const m = /^(SMA|EMA) (\d+)$/.exec(name);
  if (m) return [tr(m[1] === 'SMA' ? 'Simple moving average over {n} trading days ({span}): the average closing price of those days. It smooths out daily noise to show the trend.'
    : 'Exponential moving average over {n} trading days ({span}): like the simple average, but recent days weigh more, so it reacts faster.').replace('{n}', m[2]).replace('{span}', tr(MA_SPAN[m[2]] || '')), tr(MA_BUY), tr(MA_SELL)];
  const v = VOTE_HELP[name]; return v ? v.map(x => tr(x)) : null;
}
/* the current reading behind a vote, when the data carries it */
const VOTE_VALUE = {
  'RSI 14': i => i.rsi != null && 'RSI ' + nf(i.rsi, 1), 'Stochastic 14,3,3': i => i.stochK != null && '%K ' + nf(i.stochK, 0) + ' · %D ' + nf(i.stochD, 0), 'CCI 20': i => i.cci != null && 'CCI ' + nf(i.cci, 0),
  'ADX 14': i => i.adx != null && 'ADX ' + nf(i.adx, 0) + ' · +DI ' + nf(i.plusDI, 0) + ' / −DI ' + nf(i.minusDI, 0), 'MACD 12,26,9': i => i.macd != null && 'MACD ' + nf(i.macd, 2) + ' / ' + tr('signal') + ' ' + nf(i.macdSignal, 2),
  'Money Flow Index 14': i => i.mfi != null && 'MFI ' + nf(i.mfi, 0), 'Chaikin Money Flow 20': i => i.cmf != null && 'CMF ' + nf(i.cmf, 2),
  'SMA 50': (i, t) => i.sma50 && usd1(t.price) + ' vs ' + usd1(i.sma50), 'SMA 200': (i, t) => i.sma200 && usd1(t.price) + ' vs ' + usd1(i.sma200), 'EMA 20': (i, t) => i.ema20 && usd1(t.price) + ' vs ' + usd1(i.ema20),
  'vs S&P 500, 3 months': (i, t) => num(t.relative?.['3m']) && signedPct(t.relative['3m']), 'vs S&P 500, 6 months': (i, t) => num(t.relative?.['6m']) && signedPct(t.relative['6m'])
};
function voteTip(name, v, t) {
  const reading = t && VOTE_VALUE[name] ? VOTE_VALUE[name](t.indicators || {}, t) : null;
  const help = voteHelp(name), verdict = v == null ? '—' : v > 0 ? 'Buy' : v < 0 ? 'Sell' : 'Neutral';
  if (!help) return tipHtml(name + ' · ' + tr(verdict), []);
  const [what, buy, sell] = help;
  const now = v == null ? tr('Not enough price history to compute it yet.') : v > 0 ? buy : v < 0 ? sell : tr('Neither condition is met, so this check votes neither buy nor sell.');
  return `<b>${esc(tr(name))} · <span class="rt-${v > 0 ? 'bull' : v < 0 ? 'bear' : 'neutral'}">${esc(tr(verdict))}</span></b>`
    + `<div class="tip-p">${esc(what)}</div><div class="tip-p"><span class="rt-bull">${esc(tr('Buy when'))}:</span> ${esc(buy)}</div><div class="tip-p"><span class="rt-bear">${esc(tr('Sell when'))}:</span> ${esc(sell)}</div>`
    + `<div class="tip-now"><b>${esc(tr('Now'))}:</b> ${reading ? '<b class="notr">' + esc(reading) + '</b> — ' : ''}${esc(now)}</div>`;
}
/* the values in a stock's detail: [what it is, how to read it] */
const FACT_HELP = {
  'RSI 14': ['How fast the price rose or fell over 14 days, 0–100.', 'Below 30 = fell a lot (oversold), above 70 = rose a lot (overbought), around 50 = balanced.'],
  'Stochastic %K / %D': ['Where the close sits in the last 14 days\u2019 high–low range (0 = at the low, 100 = at the high); %D is the average of %K.', 'Above 80 near the top, below 20 near the bottom; %K crossing above %D is a buy signal.'],
  'ADX · +DI / −DI': ['ADX = trend strength; +DI = strength of up-moves; −DI = strength of down-moves.', 'ADX above 25 = strong trend; +DI above −DI = buyers winning, the other way round = sellers winning.'],
  'MACD / signal': ['The gap between the 12- and 26-day exponential averages (in dollars) and its 9-day average.', 'MACD above its signal = upward momentum; below = downward momentum.'],
  'CCI 20': ['How far the price is from its 20-day average compared with its usual swings.', 'Above +100 unusually high, below −100 unusually low, in between normal.'],
  'Money Flow Index': ['An RSI that also counts volume, 0–100.', 'Above 80 overbought, below 20 oversold.'],
  'Chaikin Money Flow': ['Whether the price closes near the day\u2019s high or low, weighted by volume, over 20 days (−1 to +1).', 'Above 0 = buyers dominate, below 0 = sellers dominate.'],
  'Price vs SMA 50': ['How far the price is above (+) or below (−) its 50-day average (about 2.5 months).', 'Positive = medium-term uptrend, negative = medium-term downtrend.'],
  'Price vs SMA 200': ['How far the price is above (+) or below (−) its 200-day average (about 10 months).', 'The long-term trend: many investors treat this line as the border between a rising and a falling market.'],
  'Last MA cross': ['The latest time the 50-day average crossed the 200-day average.', 'Golden cross = crossed above (a bullish sign); death cross = crossed below (a bearish sign).'],
  'ATR 14 (% of price)': ['Average True Range: the typical daily move, as a percentage of the price.', '2% means the price moves about 2% up or down on a normal day.'],
  'Volatility, 30 days': ['How much the price swung over the last 30 days, scaled to a year.', 'Higher = bigger swings and more risk; the S&P 500 itself is usually around 15–20%.'],
  'Bollinger %B · width': ['Bollinger Bands = the 20-day average ± 2 standard deviations. %B shows where the price sits between the bands; width is their distance as % of price.', '%B 0 = at the lower band, 1 = at the upper band, outside 0–1 = outside the bands. Narrow bands often come before a big move.'],
  'Volume, 20 vs 60 days': ['Average shares traded in the last 20 days against the last 60 days.', '1.3× = 30% more trading than usual (more interest); below 1× = quieter than usual.'],
  'Support / resistance': ['Support = nearest recent low below the price; resistance = nearest recent high above it (swing points of the last 120 days).', 'Prices often pause or bounce at these levels; a break through them is a signal in itself.'],
  'Pivot · S1 · R1': ['Classic floor-trader levels from the last day\u2019s high, low and close: pivot = (high + low + close) / 3.', 'S1 = first support below, R1 = first resistance above, for the next session.'],
  '52-week range': ['The lowest and highest price of the last year; the % is where today\u2019s price sits in that range.', '0% = at the yearly low, 100% = at the yearly high.'],
  'Return 1 / 3 / 6 / 12 months': ['How much the price changed over each period.', 'Dividends are included through adjusted prices.'],
  'vs S&P 500, 3 / 6 / 12 months': ['The stock\u2019s return minus the S&P 500\u2019s return over each period.', 'Positive = the stock beat the market, negative = it trailed.']
};
const factTip = label => { const f = FACT_HELP[label]; return f ? tipHtml(label, [], tr(f[0]) + ' ' + tr(f[1])) : null; };
function techVotes(t) {
  return h('div', { class: 'tv-groups' }, TECH_GROUPS.map(([key, label]) => {
    const votes = Object.entries(t.votes[key] || {}), up = votes.filter(([, v]) => v > 0).length, down = votes.filter(([, v]) => v < 0).length;
    return h('div', { class: 'tv-group' }, h('div', { class: 'tv-head' }, explainHeader(h('b', null, tr(label)), tr(label), TECH_COLUMN_HELP[label]), techGauge(t.rating[key]), h('small', { class: 'muted notr' }, '▲ ' + up + ' · ▼ ' + down + ' / ' + votes.length)),
      h('div', { class: 'tv-list' }, votes.map(([name, v]) => hoverTip(h('span', { class: 'tv-vote ' + (v == null ? 'tv-na' : v > 0 ? 'tv-buy' : v < 0 ? 'tv-sell' : 'tv-flat') },
        h('span', { class: 'notr' }, tr(name)), h('b', null, v == null ? '—' : v > 0 ? tr('Buy') : v < 0 ? tr('Sell') : tr('Neutral'))), () => voteTip(name, v, t)))));
  }));
}
function techFacts(t) {
  const i = t.indicators, l = t.levels, row = (label, value) => hoverTip(h('div', { class: 'tf has-tip' }, h('small', null, tr(label)), h('b', { class: 'notr' }, value ?? '—')), () => factTip(label));
  const pct = v => num(v) ? nf(v * 100, 1) + '%' : '—';
  return h('div', { class: 'tf-grid' },
    row('RSI 14', i.rsi != null ? nf(i.rsi, 1) : null, 'Below 30 oversold, above 70 overbought'),
    row('Stochastic %K / %D', i.stochK != null ? nf(i.stochK, 0) + ' / ' + nf(i.stochD, 0) : null),
    row('ADX · +DI / −DI', i.adx != null ? nf(i.adx, 0) + ' · ' + nf(i.plusDI, 0) + ' / ' + nf(i.minusDI, 0) : null, 'ADX above 25 = strong trend; +DI above −DI = up direction'),
    row('MACD / signal', i.macd != null ? nf(i.macd, 2) + ' / ' + nf(i.macdSignal, 2) : null),
    row('CCI 20', i.cci != null ? nf(i.cci, 0) : null), row('Money Flow Index', i.mfi != null ? nf(i.mfi, 0) : null), row('Chaikin Money Flow', i.cmf != null ? nf(i.cmf, 2) : null),
    row('Price vs SMA 50', i.sma50 ? signedPct(t.price / i.sma50 - 1) : null), row('Price vs SMA 200', i.sma200 ? signedPct(t.price / i.sma200 - 1) : null),
    row('Last MA cross', t.cross ? (t.cross.type === 'golden' ? tr('Golden cross') : tr('Death cross')) + ' · ' + t.cross.date : null, 'SMA 50 crossing SMA 200'),
    row('ATR 14 (% of price)', pct(i.atrPct)), row('Volatility, 30 days', pct(i.volatility30), 'Annualized'), row('Bollinger %B · width', i.bbPercent != null ? nf(i.bbPercent, 2) + ' · ' + pct(i.bbWidth) : null, '%B above 1 = above the upper band, below 0 = below the lower band'),
    row('Volume, 20 vs 60 days', i.volumeRatio != null ? nf(i.volumeRatio, 2) + '×' : null),
    row('Support / resistance', (l.support ? usd1(l.support) : '—') + ' / ' + (l.resistance ? usd1(l.resistance) : '—'), 'Nearest swing low below and swing high above the price, last 120 days'),
    row('Pivot · S1 · R1', l.pivot ? usd1(l.pivot) + ' · ' + usd1(l.s1) + ' · ' + usd1(l.r1) : null, 'Classic pivot points from the last day'),
    row('52-week range', l.low52 ? usd1(l.low52) + ' – ' + usd1(l.high52) + ' (' + pct(l.position52) + ')' : null),
    row('Return 1 / 3 / 6 / 12 months', ['1m', '3m', '6m', '12m'].map(k => signedPct(t.returns[k])).join(' · ')),
    row('vs S&P 500, 3 / 6 / 12 months', ['3m', '6m', '12m'].map(k => signedPct(t.relative[k])).join(' · ')));
}
function techTrack(track, title) {
  if (!track) return null;
  const rows = technicalCats().filter(c => track.byCategory[c]);
  return h('div', null, h('div', { class: 'up' }, title),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl tt-tbl' }, h('thead', null, h('tr', null, ['Verdict that day', 'Days', 'Avg. return', 'vs S&P 500', 'Rose'].map(k => techTh(k)))),
      h('tbody', null, rows.map(c => { const r = track.byCategory[c];
        return h('tr', null, h('td', null, techChip(c)), h('td', { class: 'notr' }, nf(r.days)), h('td', { class: 'notr ' + plClass(r.avgReturn) }, signedPct(r.avgReturn)),
          h('td', { class: 'notr ' + plClass(r.avgExcess) }, signedPct(r.avgExcess)), h('td', { class: 'notr' }, nf(r.hitRate * 100, 0) + '%')); })))));
}
/* what every column of the technical tables means (hover a header); [text, formula, source] as in views.js COLUMN_HELP */
const TECH_COLUMN_HELP = {
  'Current price': ['The latest price of the stock: the live price when it is available, otherwise the price of the last research report. Every technical level and average below is compared with this price.', null, 'list'],
  'Stock': ['The stock (ticker and company). Click its row for every vote and value.', null, 'list'],
  'Verdict': ['The overall technical verdict, from the composite score: Strong Buy, Buy, Neutral, Sell or Strong Sell.', 'Composite above +0.5 Strong Buy, above +0.1 Buy, below −0.1 Sell, below −0.5 Strong Sell', 'tech'],
  'Score': ['The composite score, from −1 (every signal says sell) to +1 (every signal says buy). The bar grows right for buy, left for sell.', 'Average of the four group scores: moving averages, oscillators, volume, relative strength', 'tech'],
  'TradingView': ['The rating TradingView would show for this stock: only its 26 rules (15 moving averages + 11 oscillators), without volume or relative strength.', 'Average of the moving-average and oscillator scores', 'tv'],
  'Weekly': ['The same TradingView rating computed on weekly candles instead of daily ones: the slower, longer-term trend.', 'Average of the moving-average and oscillator scores on weekly prices', 'tv'],
  'Moving averages': ['Is the price above its averages? 15 averages (simple and exponential 10–200 days, Ichimoku, VWMA 20, Hull 9) each vote Buy when the price is above them and Sell when below.', 'Average of 15 votes (Buy +1, Neutral 0, Sell −1)', 'tv'],
  'Oscillators': ['Momentum signals: RSI, Stochastic, CCI, ADX, Awesome Oscillator, Momentum, MACD, Stochastic RSI, Williams %R, Bull Bear Power and Ultimate Oscillator, each voting by TradingView\u2019s conditions.', 'Average of 11 votes (Buy +1, Neutral 0, Sell −1)', 'tv'],
  'Volume': ['Is money flowing in or out? OBV against its 20-day average, Chaikin Money Flow (±0.05), Money Flow Index and up versus down volume over 20 days.', 'Average of 4 votes (Buy +1, Neutral 0, Sell −1)', 'tech'],
  'Relative strength': ['Has the stock done better than the S&P 500? 3 votes: over 3 months, over 6 months, and the 12-month return without the last month; a vote needs a 2-point lead.', 'Average of 3 votes (Buy +1, Neutral 0, Sell −1)', 'tech'],
  'RSI': ['Relative Strength Index over 14 days, 0–100. Above 70 the price rose fast and may be overbought; below 30 it fell fast and may be oversold.', '100 − 100 / (1 + average gain / average loss), 14 days', 'tech'],
  'ADX': ['Average Directional Index over 14 days: how strong the trend is, not its direction. Below 20 there is little trend; above 25 the trend is strong.', 'Smoothed average of |+DI − −DI| / (+DI + −DI) × 100, 14 days', 'tech'],
  'Support / resistance': ['Support = the nearest recent low below the price, where buyers stepped in before. Resistance = the nearest recent high above it, where sellers did.', 'Swing lows and highs (lowest / highest of 11 days) in the last 120 trading days', 'tech'],
  '3 months': ['How much the share price changed over the last 3 months (63 trading days).', 'Price / price 63 trading days ago − 1', 'tech'],
  'vs S&P 500, 6 months': ['How many percentage points the stock beat (+) or trailed (−) the S&P 500 over the last 6 months.', 'Stock 6-month return − S&P 500 6-month return', 'tech'],
  'Verdict that day': ['The composite verdict the stock had on a past day; days are grouped by it.', null, 'track'],
  'Days': ['How many trading days of the last year had that verdict.', null, 'track'],
  'Avg. return': ['The average price change over the 20 trading days that followed a day with that verdict.', 'Price 20 trading days later / price that day − 1, averaged', 'track'],
  'vs S&P 500': ['The same 20-day change minus the S&P 500\u2019s change over those days: positive = the stock beat the index.', 'Stock 20-day return − S&P 500 20-day return, averaged', 'track'],
  'Rose': ['How often the stock was higher 20 trading days after a day with that verdict.', 'Days followed by a gain / days', 'track'],
  'horizon': ['Average lead over the S&P 500 in the trading days after a day with that verdict, for every stock. Hover a cell for the number of days.', 'Stock return − S&P 500 return over the horizon, averaged over all stocks and days', 'track']
};
const techTh = (key, label) => explainHeader(h('th', null, label || tr(key)), label || tr(key), TECH_COLUMN_HELP[key]);
const technicalCats = () => ['Strong Buy', 'Buy', 'Neutral', 'Sell', 'Strong Sell'];
function techDetail(symbol) {
  const t = techOf(symbol);
  if (!t) return h('div', { class: 'empty' }, tr('No technical data for this stock (no price history from Yahoo Finance).'));
  return h('div', { class: 'tech-detail' },
    h('p', { class: 'tech-sum-line' }, techSummary(t), h('span', { class: 'muted small notr' }, ' · ' + tr('Data until') + ' ' + t.asOf + ' · ' + t.bars + ' ' + tr('days'))),
    techVotes(t),
    h('div', { class: 'tech-cols' }, techFacts(t), techTrack(t.track, tr('This stock: how the daily verdict did over the next 20 trading days (last year)'))));
}
function techUniverseTrack() {
  const tr_ = TECH.data?.track; if (!tr_) return null;
  const horizons = tr_.horizons.map(String), cats = technicalCats();
  const block = (rating, label) => h('div', { class: 'tt-block' }, h('div', { class: 'up' }, tr(label)),
    h('div', { class: 'tbl-wrap' }, h('table', { class: 'pf-tbl tt-tbl' },
      h('thead', null, h('tr', null, techTh('Verdict that day'), ...horizons.map(x => techTh('horizon', x + ' ' + tr('days') + ' · ' + tr('vs S&P 500'))))),
      h('tbody', null, [...cats.map(c => h('tr', null, h('td', null, techChip(c)), ...horizons.map(hz => { const r = tr_.ratings[rating][hz][c];
          return h('td', { class: 'notr ' + plClass(r?.avgExcess), title: r ? nf(r.days) + ' ' + tr('days') + ' · ' + tr('beat the index') + ' ' + nf(r.beatRate * 100, 0) + '%' : '' }, r ? signedPct(r.avgExcess) : '—'); }))),
        h('tr', { class: 'tt-spread' }, h('td', null, h('b', null, tr('Strong Buy − Strong Sell'))), ...horizons.map(hz => { const v = tr_.ratings[rating][hz]._spread;
          return h('td', { class: 'notr ' + plClass(v) }, h('b', null, signedPct(v))); }))]))));
  return card('Track record', tr('Every stock, every day from') + ' ' + tr_.from + ' ' + tr('to') + ' ' + tr_.to + ' (' + tr_.stocks + ' ' + tr('stocks') + '): ' + tr('the average return over the S&P 500 in the following days, grouped by the verdict of that day. A positive Strong Buy − Strong Sell line means the verdict pointed the right way.'),
    h('div', null, h('div', { class: 'tt-wrap' }, block('composite', 'Composite verdict (this page)'), block('tv', 'TradingView rating only (moving averages + oscillators)')),
      h('p', { class: 'muted small' }, tr('Hover a cell for the number of days and how often the stock beat the index. Windows overlap (one starts every day), so the days are not independent; one year of a strong market is a single sample. A past edge is not a promise.'))), null, 'c12');
}
Views.technical = () => {
  techLoad();
  const heading = card('Technical analysis', 'For the current Top 10: 33 indicator votes in four groups (15 moving averages and 11 oscillators per TradingView\'s Technical Ratings rules, 4 volume and 3 relative-strength checks), a weekly rating, levels, and the measured track record of the verdict. Click a stock for every vote and value. Indicators describe past prices; they are not forecasts.', null, null, 'c12');
  if (TECH.error && !TECH.data) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, TECH.error)));
  if (!TECH.data) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Loading…'))));
  const picks = topPicks(), selected = picks, top = picks || [];   // the applied list, otherwise the Top of the live filters
  if (!selected) return h('div', null, heading, card(null, null, h('div', { class: 'empty' }, tr('Correct the active filters before viewing the Top 10.'))));
  const symbols = [...top.map(r => r.symbol)];
  if (TECH.extra && !symbols.includes(TECH.extra)) symbols.push(TECH.extra);
  const counts = {}; symbols.forEach(s => { const c = techOf(s)?.rating.category; if (c) counts[c] = (counts[c] || 0) + 1; });
  const kpis = h('div', { class: 'kpis' }, ...technicalCats().map(c => kpi(tr(c), String(counts[c] || 0), tr('of the stocks shown'))));
  const head = h('tr', null, ['Stock', 'Current price', 'Verdict', 'Score', 'TradingView', 'Weekly', ...TECH_GROUPS.map(([, l]) => l), 'RSI', 'ADX', 'Support / resistance', '3 months', 'vs S&P 500, 6 months'].map(k => techTh(k)));
  const body = [];
  symbols.forEach(sym => {
    const t = techOf(sym), stock = universe().find(x => x.symbol === sym) || { symbol: sym, company: '' }, open = TECH.open === sym;
    body.push(h('tr', { class: 'company-row' + (open ? ' selected' : ''), onclick: () => { TECH.open = open ? null : sym; App.render(); } },
      h('td', null, h('div', { class: 'sym-cell' }, logoEl(sym, 22), h('div', null, h('b', { class: 'notr' }, sym), h('div', { class: 'muted small notr' }, stock.company + (top.some(r => r.symbol === sym) ? '' : ' · ' + tr('added')))))),
      h('td', { class: 'notr' }, h('b', null, usd(num(stock[LIVE_COL]) ? stock[LIVE_COL] : stock.price))),
      h('td', null, t ? techChip(t.rating.category) : '—'), h('td', null, t ? techGauge(t.rating.composite) : '—'), h('td', null, t ? techChip(t.rating.tvCategory) : '—'), h('td', null, t?.weekly ? techChip(t.weekly.category) : '—'),
      ...TECH_GROUPS.map(([k]) => h('td', null, t ? techGauge(t.rating[k]) : '—')),
      h('td', { class: 'notr' }, t?.indicators.rsi != null ? nf(t.indicators.rsi, 0) : '—'), h('td', { class: 'notr' }, t?.indicators.adx != null ? nf(t.indicators.adx, 0) : '—'),
      h('td', { class: 'notr small' }, t ? (t.levels.support ? usd1(t.levels.support) : '—') + ' / ' + (t.levels.resistance ? usd1(t.levels.resistance) : '—') : '—'),
      h('td', { class: 'notr ' + plClass(t?.returns['3m']) }, t ? signedPct(t.returns['3m']) : '—'), h('td', { class: 'notr ' + plClass(t?.relative['6m']) }, t ? signedPct(t.relative['6m']) : '—')));
  });
  const options = universe().map(r => r.symbol).filter(s => techOf(s)).sort();
  const picker = h('div', { class: 'row' }, h('span', { class: 'muted small' }, tr('Analyse another stock:')),
    selectEl([['', '—'], ...options.map(s => [s, s])], TECH.extra, v => { TECH.extra = v; TECH.open = v || TECH.open; App.render(); }, 'sel csel'),
    h('span', { class: 'sp' }), h('span', { class: 'muted small notr' }, tr('Computed') + ' ' + new Date(TECH.data.at).toLocaleString(I18N.locale, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })));
  const openStock = TECH.open && symbols.includes(TECH.open) ? TECH.open : null;
  const detail = openStock ? card(openStock + ' · ' + ((universe().find(x => x.symbol === openStock) || {}).company || '') + (() => { const u = universe().find(x => x.symbol === openStock); const v = u && (num(u[LIVE_COL]) ? u[LIVE_COL] : u.price); return num(v) ? ' · ' + usd(v) : ''; })(), tr('Every vote and value; click the row again to close.'), techDetail(openStock), null, 'c12 tech-detail-card') : null;
  return h('div', null, heading, appliedBanner(), kpis, card(null, null, h('div', null, picker, h('div', { class: 'tbl-wrap' }, h('table', { class: 'sp-tbl tech-tbl' }, h('thead', null, head), h('tbody', null, body))),
      openStock ? null : h('p', { class: 'muted small' }, tr('Click a stock for every vote and value. Hover a column header for what it means and where it comes from.'))), null, 'c12'), detail,
    techUniverseTrack(),
    h('p', { class: 'muted small mt' }, tr('Votes: moving averages buy when below the price; oscillators follow TradingView\'s published conditions; volume uses OBV vs its 20-day average, Chaikin Money Flow (±0.05), MFI and up vs down volume; relative strength compares 3- and 6-month and 12-1 month returns with the S&P 500 (±2 points). Group score = mean of its votes; composite = mean of the four groups; Strong Buy above +0.5, Buy above +0.1, Sell below −0.1, Strong Sell below −0.5. Source: Yahoo Finance daily prices, adjusted. Not investment advice.')));
};
