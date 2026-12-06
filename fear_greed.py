"""Fear & Greed Analysis: how the S&P 500 behaved after each level of market sentiment.

    python fear_greed.py            # download the data, run the backtest, write Output/fear_greed.json

Data (all free, all real):
  * CNN Business Fear & Greed Index, daily closing values since 2011-01-03, from the public archive
    github.com/whit3rabbit/fear-greed-data (rebuilt every US trading day from CNN's own endpoint; values before
    2021-02-01 come from older third-party archives and are less reliable — the page can restrict to the CNN era).
  * S&P 500 (^GSPC) and Cboe VIX (^VIX) daily closes from Yahoo Finance (yfinance).

Backtest rules (no look-ahead, limited overlap):
  * The index value of day t is published after the close of day t, so a signal on day t enters at the S&P 500 close
    of the NEXT trading day; the exit is the first close on or after entry date + H calendar days.
  * Only completed windows are used (the exit close must exist).
  * Primary statistics use NON-OVERLAPPING trades per category: once a trade is taken, the category takes no new
    signal until that trade has exited. The overlapping all-days numbers are kept as a robustness check.
  * The "all days" baseline answers: how does this compare with buying on any random day?
Everything here is historical. The simulator turns these frequencies into estimates for today; they are not forecasts.
"""
from __future__ import annotations

import csv
import io
import json
import math
import sys
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import numpy as np
import pandas as pd

SCHEMA = 1
BASE = Path(__file__).resolve().parent
OUTPUT = BASE / 'Output' / 'fear_greed.json'
FG_URL = 'https://raw.githubusercontent.com/whit3rabbit/fear-greed-data/main/fear-greed.csv'
FG_REPO = 'https://github.com/whit3rabbit/fear-greed-data'
CNN_PAGE = 'https://edition.cnn.com/markets/fear-and-greed'
CNN_ERA = '2021-02-01'          # from here the archive is CNN's own endpoint (the archive README calls earlier rows less accurate)
HORIZONS = (7, 30, 90, 180, 365)
CATEGORIES = (                  # key, label, low, high (inclusive, on the rounded index value)
    ('xfear', 'Extreme Fear', 0, 24),
    ('fear', 'Fear', 25, 44),
    ('neutral', 'Neutral', 45, 55),
    ('greed', 'Greed', 56, 75),
    ('xgreed', 'Extreme Greed', 76, 100),
)
VIX_BUCKETS = (                 # key, label, low (inclusive), high (exclusive)
    ('v1', 'VIX < 15', 0, 15), ('v2', 'VIX 15–20', 15, 20), ('v3', 'VIX 20–25', 20, 25),
    ('v4', 'VIX 25–30', 25, 30), ('v5', 'VIX ≥ 30', 30, 1e9),
)
SIMILAR_BAND = 5                # "similar readings" = index within ±5 points of today's value
LOW_SAMPLE = 10                 # fewer independent trades than this → flagged as low sample
# opportunity score: horizon weights, component weights and the shrinkage toward 50 for small samples
SCORE_HORIZON_WEIGHTS = {7: .10, 30: .20, 90: .25, 180: .25, 365: .20}
SCORE_PARTS = {'win': .40, 'ret': .40, 'risk': .20}
SCORE_SHRINK = 10               # confidence = n / (n + 10)
SCORE_MIN_N = 3


def now():
    return datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')


def category(value):
    """The CNN band of an index value (rounded to a whole point, as CNN shows it)."""
    if value is None or not math.isfinite(value):
        return None
    v = int(math.floor(value + .5))
    for key, _, lo, hi in CATEGORIES:
        if lo <= v <= hi:
            return key
    return None


def vix_bucket(value):
    if value is None or not math.isfinite(value):
        return None
    for key, _, lo, hi in VIX_BUCKETS:
        if lo <= value < hi:
            return key
    return None


# ---------------------------------------------------------------- data
def parse_fear_greed(text):
    """CSV with Date, Fear Greed[, Rating] → sorted pandas Series indexed by date (duplicates and blanks dropped)."""
    rows = {}
    for row in csv.DictReader(io.StringIO(text)):
        try:
            d = date.fromisoformat((row.get('Date') or '').strip()[:10])
            v = float(row.get('Fear Greed') or row.get('value') or '')
        except ValueError:
            continue
        if math.isfinite(v) and 0 <= v <= 100:
            rows[d] = v
    if not rows:
        raise ValueError('The Fear & Greed archive contains no valid rows.')
    s = pd.Series(rows).sort_index()
    s.index = pd.to_datetime(s.index)
    return s


def fetch_fear_greed(timeout=30):
    req = urllib.request.Request(FG_URL, headers={'User-Agent': 'dashivo-sp500-research'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return parse_fear_greed(r.read().decode('utf-8'))


def fetch_market(start='1990-01-01'):
    """Daily closes of ^GSPC and ^VIX from Yahoo Finance."""
    import yfinance as yf
    frame = yf.download(['^GSPC', '^VIX'], start=start, interval='1d', progress=False, auto_adjust=False, group_by='column', threads=True)['Close']
    out = {}
    for sym in ('^GSPC', '^VIX'):
        s = frame[sym].dropna()
        s = s[s > 0]
        s.index = pd.to_datetime(s.index).tz_localize(None).normalize()
        if len(s) < 500:
            raise ValueError(f'Yahoo Finance returned too little history for {sym}.')
        out[sym] = s.astype(float)
    return out['^GSPC'], out['^VIX']


# ---------------------------------------------------------------- backtest
def forward_windows(prices: pd.Series, signal_dates, horizon):
    """For each signal date: entry = next trading close after it, exit = first close on/after entry + horizon days.
    Returns a list of dicts (entry/exit index, return, max drawdown while held), None where the window is incomplete."""
    idx = prices.index
    values = prices.to_numpy(dtype=float)
    entries = idx.searchsorted(pd.DatetimeIndex(signal_dates), side='right')   # strictly after the signal day
    out = []
    for e in entries:
        if e >= len(idx):
            out.append(None)
            continue
        x = idx.searchsorted(idx[e] + pd.Timedelta(days=horizon), side='left')
        if x >= len(idx):
            out.append(None)
            continue
        seg = values[e:x + 1]
        dd = float(np.min(seg / np.maximum.accumulate(seg) - 1))
        out.append({'e': int(e), 'x': int(x), 'ret': float(values[x] / values[e] - 1), 'mdd': dd})
    return out


def wilson(wins, n, z=1.96):
    if not n:
        return None, None
    p = wins / n
    den = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / den
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den
    return max(0.0, centre - half), min(1.0, centre + half)


def summarize(trades):
    """Statistics of a list of completed windows."""
    n = len(trades)
    if not n:
        return {'n': 0}
    r = np.array([t['ret'] for t in trades])
    m = np.array([t['mdd'] for t in trades])
    wins = int((r > 0).sum())
    lo, hi = wilson(wins, n)
    gains, losses = r[r > 0], r[r <= 0]
    q = np.percentile(r, [10, 25, 50, 75, 90])
    rnd = lambda v: None if v is None or not math.isfinite(v) else round(float(v), 6)
    return {
        'n': n, 'wins': wins, 'winRate': rnd(wins / n), 'winLo': rnd(lo), 'winHi': rnd(hi),
        'mean': rnd(r.mean()), 'median': rnd(q[2]), 'std': rnd(r.std(ddof=1)) if n > 1 else None,
        'max': rnd(r.max()), 'min': rnd(r.min()), 'p10': rnd(q[0]), 'p25': rnd(q[1]), 'p75': rnd(q[3]), 'p90': rnd(q[4]),
        'avgMdd': rnd(m.mean()), 'worstMdd': rnd(m.min()),
        'avgGain': rnd(gains.mean()) if len(gains) else None, 'avgLoss': rnd(losses.mean()) if len(losses) else None,
        'from': trades[0]['date'], 'to': trades[-1]['date'],
    }


def non_overlapping(trades):
    """Greedy chronological selection: a new trade starts only after the previous one exited."""
    picked, free_from = [], -1
    for t in trades:
        if t['e'] >= free_from:
            picked.append(t)
            free_from = t['x']
    return picked


def backtest(prices: pd.Series, signal: pd.Series, classify, keys, horizons=HORIZONS):
    """Stats per key × horizon (independent + overlapping), plus the all-days baseline."""
    dates = list(signal.index)
    labels = [classify(v) for v in signal.to_numpy(dtype=float)]
    result = {'groups': {k: {} for k in keys}, 'baseline': {}}
    for hz in horizons:
        windows = forward_windows(prices, dates, hz)
        done = [dict(w, date=d.strftime('%Y-%m-%d'), key=k) for w, d, k in zip(windows, dates, labels) if w is not None]
        result['baseline'][str(hz)] = {'independent': summarize(non_overlapping(done)), 'all': summarize(done)}
        for k in keys:
            mine = [t for t in done if t['key'] == k]
            result['groups'][k][str(hz)] = {'independent': summarize(non_overlapping(mine)), 'all': summarize(mine)}
    return result


# ---------------------------------------------------------------- simulator + score
def _clamp(v, lo=0.0, hi=100.0):
    return max(lo, min(hi, v))


def horizon_score(stats, base):
    """0–100 for one horizon: win-rate edge, median-return edge and drawdown edge vs any day, shrunk by sample size."""
    s, b = stats.get('independent') or {}, base.get('all') or {}
    n = s.get('n') or 0
    if n < SCORE_MIN_N or not b.get('n') or s.get('winRate') is None:
        return None
    win = _clamp(50 + (s['winRate'] - b['winRate']) * 250)                       # ±20 pp → 0 / 100
    ret = _clamp(50 + ((s['median'] - b['median']) / b['std']) * 50) if b.get('std') else 50.0   # ±1 baseline σ → 0 / 100
    risk = _clamp(50 + ((s['avgMdd'] - b['avgMdd']) / abs(b['avgMdd'])) * 50) if b.get('avgMdd') else 50.0
    raw = SCORE_PARTS['win'] * win + SCORE_PARTS['ret'] * ret + SCORE_PARTS['risk'] * risk
    conf = n / (n + SCORE_SHRINK)
    return {'win': round(win, 1), 'ret': round(ret, 1), 'risk': round(risk, 1), 'raw': round(raw, 1), 'confidence': round(conf, 3),
            'score': round(50 + (raw - 50) * conf, 1), 'n': n}


def score_label(score):
    if score is None:
        return 'Not enough data'
    return ('Strong opportunity' if score >= 70 else 'Favorable' if score >= 55 else 'Neutral' if score >= 45
            else 'Unfavorable' if score >= 30 else 'Weak')


def opportunity(group, baseline):
    parts, total, weights = {}, 0.0, 0.0
    for hz in HORIZONS:
        hs = horizon_score(group.get(str(hz)) or {}, baseline.get(str(hz)) or {})
        parts[str(hz)] = hs
        if hs:
            total += SCORE_HORIZON_WEIGHTS[hz] * hs['score']
            weights += SCORE_HORIZON_WEIGHTS[hz]
    score = round(total / weights, 1) if weights else None
    return {'score': score, 'label': score_label(score), 'horizons': parts}


def reward_risk(s):
    """(P(up) × average gain) ÷ (P(down) × average loss) on the independent trades; None if undefined."""
    if not s.get('n') or s.get('avgGain') is None:
        return None
    if s.get('avgLoss') is None or s['avgLoss'] == 0:
        return 'inf'
    p = s['winRate']
    return round(p * s['avgGain'] / ((1 - p) * abs(s['avgLoss'])), 3)


def simulate(group, baseline):
    """Per horizon: probabilities, expected return and three scenarios — all read from the historical distribution."""
    out = {}
    for hz in HORIZONS:
        s = (group.get(str(hz)) or {}).get('independent') or {}
        b = (baseline.get(str(hz)) or {}).get('all') or {}
        if not s.get('n'):
            out[str(hz)] = {'n': 0}
            continue
        out[str(hz)] = {
            'n': s['n'], 'lowSample': s['n'] < LOW_SAMPLE, 'pUp': s['winRate'], 'pDown': round(1 - s['winRate'], 6),
            'pUpLo': s['winLo'], 'pUpHi': s['winHi'], 'expMean': s['mean'], 'expMedian': s['median'],
            'pessimistic': s['p10'], 'neutral': s['median'], 'optimistic': s['p90'], 'avgMdd': s['avgMdd'], 'worstMdd': s['worstMdd'],
            'rewardRisk': reward_risk(s), 'basePUp': b.get('winRate'), 'baseMedian': b.get('median'),
        }
    return out


# ---------------------------------------------------------------- payload
def _round_list(values, digits):
    return [None if v is None or not math.isfinite(v) else round(float(v), digits) for v in values]


def vix_stats(vix: pd.Series):
    last = float(vix.iloc[-1])
    year = vix[vix.index >= vix.index[-1] - pd.Timedelta(days=365)]
    return {'value': round(last, 2), 'date': vix.index[-1].strftime('%Y-%m-%d'),
            'percentile': round(float((vix < last).mean()), 4), 'since': vix.index[0].strftime('%Y-%m-%d'),
            'median': round(float(vix.median()), 2), 'yearLow': round(float(year.min()), 2), 'yearHigh': round(float(year.max()), 2),
            'change1m': round(last / float(vix[vix.index <= vix.index[-1] - pd.Timedelta(days=30)].iloc[-1]) - 1, 4) if len(vix) > 30 else None,
            'bucket': vix_bucket(last)}


def compute(fg: pd.Series, spx: pd.Series, vix: pd.Series):
    """Everything the page shows, from the three daily series (pure function, tested without network)."""
    fg = fg.sort_index()
    spx = spx.sort_index()
    vix = vix.sort_index()
    cat_keys = [c[0] for c in CATEGORIES]
    samples = {}
    for name, start in (('full', None), ('cnn', CNN_ERA)):
        sig = fg if start is None else fg[fg.index >= pd.Timestamp(start)]
        bt = backtest(spx, sig, category, cat_keys)
        bt['opportunity'] = {k: opportunity(bt['groups'][k], bt['baseline']) for k in cat_keys}
        bt['simulator'] = {k: simulate(bt['groups'][k], bt['baseline']) for k in cat_keys}
        bt['period'] = {'from': sig.index[0].strftime('%Y-%m-%d'), 'to': sig.index[-1].strftime('%Y-%m-%d'), 'signals': int(len(sig))}
        bt['counts'] = {k: int(sum(1 for v in sig.to_numpy(dtype=float) if category(v) == k)) for k in cat_keys}
        samples[name] = bt

    cur_value = float(fg.iloc[-1])
    cur_date = fg.index[-1]
    cur_cat = category(cur_value)
    # readings close to today's exact value (±5 points), full sample, independent trades
    near = fg[(fg - cur_value).abs() <= SIMILAR_BAND]
    similar = backtest(spx, near, lambda v: 'near', ['near'])
    similar_sim = simulate(similar['groups']['near'], samples['full']['baseline'])

    # VIX regimes since 1990: a larger, independent cross-check on the same S&P 500 closes
    vix_keys = [b[0] for b in VIX_BUCKETS]
    vix_bt = backtest(spx, vix, vix_bucket, vix_keys)
    vix_bt['period'] = {'from': vix.index[0].strftime('%Y-%m-%d'), 'to': vix.index[-1].strftime('%Y-%m-%d'), 'signals': int(len(vix))}

    # chart series on S&P 500 trading days from the first index value
    days = spx[spx.index >= fg.index[0]].index
    fg_on = fg.reindex(days)
    vix_on = vix.reindex(days)
    prev = fg[fg.index <= cur_date - pd.Timedelta(days=7)]
    month = fg[fg.index <= cur_date - pd.Timedelta(days=30)]
    year = fg[fg.index <= cur_date - pd.Timedelta(days=365)]
    return {
        'schema': SCHEMA, 'at': now(),
        'current': {
            'value': round(cur_value, 1), 'date': cur_date.strftime('%Y-%m-%d'), 'category': cur_cat,
            'weekAgo': round(float(prev.iloc[-1]), 1) if len(prev) else None, 'monthAgo': round(float(month.iloc[-1]), 1) if len(month) else None,
            'yearAgo': round(float(year.iloc[-1]), 1) if len(year) else None,
            'percentile': round(float((fg < cur_value).mean()), 4),
            'spx': round(float(spx.iloc[-1]), 2), 'spxDate': spx.index[-1].strftime('%Y-%m-%d'),
            'vix': vix_stats(vix),
        },
        'similar': {'band': SIMILAR_BAND, 'value': round(cur_value, 1), 'signals': int(len(near)), 'stats': similar['groups']['near'], 'simulator': similar_sim},
        'samples': samples,
        'vixRegimes': vix_bt,
        'series': {'dates': [d.strftime('%Y-%m-%d') for d in days], 'fg': _round_list(fg_on.to_numpy(dtype=float), 1),
                   'spx': _round_list(spx.reindex(days).to_numpy(dtype=float), 2), 'vix': _round_list(vix_on.to_numpy(dtype=float), 2)},
        'categories': [{'key': k, 'label': l, 'low': lo, 'high': hi} for k, l, lo, hi in CATEGORIES],
        'vixBuckets': [{'key': k, 'label': l} for k, l, _, _ in VIX_BUCKETS],
        'horizons': list(HORIZONS),
        'method': {'scoreHorizonWeights': {str(k): v for k, v in SCORE_HORIZON_WEIGHTS.items()}, 'scoreParts': SCORE_PARTS,
                   'scoreShrink': SCORE_SHRINK, 'scoreMinN': SCORE_MIN_N, 'lowSample': LOW_SAMPLE, 'cnnEra': CNN_ERA},
        'sources': {
            'fearGreed': {'name': 'CNN Business Fear & Greed Index', 'via': 'whit3rabbit/fear-greed-data (daily archive of CNN values)',
                          'url': FG_REPO, 'page': CNN_PAGE, 'from': fg.index[0].strftime('%Y-%m-%d'), 'to': cur_date.strftime('%Y-%m-%d'), 'rows': int(len(fg))},
            'spx': {'name': 'S&P 500 index (^GSPC), daily close, price only', 'via': 'Yahoo Finance', 'url': 'https://finance.yahoo.com/quote/%5EGSPC/history',
                    'from': spx.index[0].strftime('%Y-%m-%d'), 'to': spx.index[-1].strftime('%Y-%m-%d'), 'rows': int(len(spx))},
            'vix': {'name': 'Cboe Volatility Index (^VIX), daily close', 'via': 'Yahoo Finance', 'url': 'https://finance.yahoo.com/quote/%5EVIX/history',
                    'from': vix.index[0].strftime('%Y-%m-%d'), 'to': vix.index[-1].strftime('%Y-%m-%d'), 'rows': int(len(vix))},
        },
    }


def build():
    fg = fetch_fear_greed()
    if (pd.Timestamp.now() - fg.index[-1]).days > 10:
        raise ValueError(f'The Fear & Greed archive is stale (last value {fg.index[-1].date()}).')
    spx, vix = fetch_market()
    return compute(fg, spx, vix)


def clean(obj):
    """JSON-safe copy (NaN/inf → None, numpy scalars → Python)."""
    if isinstance(obj, dict):
        return {k: clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, (np.floating, float)):
        f = float(obj)
        return f if math.isfinite(f) else None
    if isinstance(obj, np.integer):
        return int(obj)
    return obj


if __name__ == '__main__':
    data = clean(build())
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    c = data['current']
    print(f"Fear & Greed {c['value']} ({c['category']}) on {c['date']} · VIX {c['vix']['value']} · {OUTPUT} ({OUTPUT.stat().st_size // 1024} KB)")
    sys.exit(0)
