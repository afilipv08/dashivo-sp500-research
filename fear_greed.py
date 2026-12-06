"""Fear & Greed Analysis: how the S&P 500 behaved after each level of market sentiment.

    python fear_greed.py            # download the data, run the backtest, write Output/fear_greed.json

Data (all free, all real):
  * CNN Business Fear & Greed Index, daily closing values since 2011-01-03, from the public archive
    github.com/whit3rabbit/fear-greed-data (rebuilt every US trading day from CNN's own endpoint; values before
    2021-02-01 come from older third-party archives and are less reliable — the page can restrict to the CNN era).
  * S&P 500 (^GSPC, closes since 1928, volume since 1950), Cboe VIX (^VIX, since 1990) and the 10-year Treasury yield
    (^TNX, since 1962) from Yahoo Finance; Moody's Baa and Aaa corporate yields from FRED (monthly since 1919, daily since 1986).

Long history (Dashivo reconstruction): CNN only publishes the index since 2011, so a Fear & Greed of our own is rebuilt
from the components that have free history: momentum (S&P vs 125-day average), strength (place in the 52-week range),
volatility (20-day realized vs its 50-day average), volume breadth (up-day vs down-day volume), safe-haven demand
(stocks vs 10-year Treasuries over 20 days), junk-bond demand (Baa−Aaa spread vs its 1-year average) and options
volatility (VIX vs its 50-day average). Each is turned into 0–100 by its percentile rank among the PREVIOUS 3 years only
(no look-ahead), and the index is their equal-weighted average on each day (at least 3 components). It is validated
against CNN's own values where both exist.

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

SCHEMA = 4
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
RV_BUCKETS = (                  # realized 30-day volatility of the S&P 500, annualized %, since 1928
    ('r1', 'Realized vol < 10%', 0, 10), ('r2', 'Realized vol 10–15%', 10, 15), ('r3', 'Realized vol 15–20%', 15, 20),
    ('r4', 'Realized vol 20–30%', 20, 30), ('r5', 'Realized vol ≥ 30%', 30, 1e9),
)
COMPONENTS = (                  # key, label, what it measures
    ('momentum', 'Market momentum', 'S&P 500 vs its 125-day average'),
    ('strength', 'Price strength', 'Where the S&P 500 sits in its 52-week range'),
    ('volatility', 'Realized volatility', '20-day realized volatility vs its 50-day average (inverted)'),
    ('breadth', 'Volume breadth', 'Volume on up days vs down days, 20 days'),
    ('safehaven', 'Safe-haven demand', 'S&P 500 vs 10-year Treasuries, 20-day returns'),
    ('junk', 'Junk-bond demand', 'Moody\'s Baa − Aaa yield spread vs its 1-year average (inverted)'),
    ('options', 'Options volatility', 'VIX vs its 50-day average (inverted)'),
)
RANK_WINDOW, RANK_MIN = 756, 252          # 3 years of trading days, at least 1
MIN_COMPONENTS = 3
FRED_CSV = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id={}'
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


def rv_bucket(value):
    if value is None or not math.isfinite(value):
        return None
    for key, _, lo, hi in RV_BUCKETS:
        if lo <= value < hi:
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


def fetch_market(start='1927-01-01'):
    """Daily closes of ^GSPC (with volume), ^VIX and ^TNX from Yahoo Finance."""
    import yfinance as yf
    raw = yf.download(['^GSPC', '^VIX', '^TNX'], start=start, interval='1d', progress=False, auto_adjust=False, group_by='column', threads=True)
    def series(field, sym, positive=True):
        x = raw[field][sym].dropna()
        if positive:
            x = x[x > 0]
        x.index = pd.to_datetime(x.index).tz_localize(None).normalize()
        return x.astype(float)
    spx, vix, tnx = series('Close', '^GSPC'), series('Close', '^VIX'), series('Close', '^TNX')
    for name, x in (('^GSPC', spx), ('^VIX', vix)):
        if len(x) < 500:
            raise ValueError(f'Yahoo Finance returned too little history for {name}.')
    volume = series('Volume', '^GSPC', positive=False)
    return spx, vix, {'volume': volume[volume > 0], 'tnx': tnx}


def parse_fred(text):
    rows = list(csv.reader(io.StringIO(text)))[1:]
    out = [(r[0], float(r[1])) for r in rows if len(r) == 2 and r[1] not in ('.', '')]
    if not out:
        raise ValueError('empty FRED series')
    return pd.Series([v for _, v in out], index=pd.to_datetime([d for d, _ in out]), dtype=float)


def fetch_fred(sid, timeout=90):
    """FRED CSV through the same retrying client as the Signals page (4 attempts, backoff on timeouts and 5xx)."""
    from signals import Http
    return parse_fred(Http(timeout=timeout).get(FRED_CSV.format(sid)))


def credit_spread(monthly_baa=None, monthly_aaa=None, daily_baa=None, daily_aaa=None):
    """Baa − Aaa in percentage points: monthly averages before the daily series, each month usable only from the next
    month (its average is known when the month ends), daily values from 1986."""
    parts = []
    if monthly_baa is not None and monthly_aaa is not None:
        m = (monthly_baa - monthly_aaa).dropna()
        m.index = m.index + pd.offsets.MonthBegin(1)          # published after the month it averages
        parts.append(m)
    if daily_baa is not None and daily_aaa is not None:
        d = (daily_baa - daily_aaa).dropna()
        if parts:
            parts[0] = parts[0][parts[0].index < d.index[0]]
        parts.append(d)
    return pd.concat(parts).sort_index() if parts else None


def fetch_credit():
    from concurrent.futures import ThreadPoolExecutor
    def one(sid):
        try:
            return sid, fetch_fred(sid)
        except Exception as exc:
            print(f'fear & greed: FRED {sid} unavailable:', exc)
            return sid, None
    with ThreadPoolExecutor(4) as pool:
        got = dict(pool.map(one, ('BAA', 'AAA', 'DBAA', 'DAAA')))
    return credit_spread(got.get('BAA'), got.get('AAA'), got.get('DBAA'), got.get('DAAA'))


# ---------------------------------------------------------------- long-history reconstruction
def trailing_rank(x: pd.Series, window=RANK_WINDOW, min_periods=RANK_MIN):
    """0–100: percentile of today's value among the last `window` values up to and including today (no look-ahead)."""
    return x.rolling(window, min_periods=min_periods).rank(pct=True) * 100


def realized_vol(spx: pd.Series, days=21):
    return spx.pct_change().rolling(days).std() * math.sqrt(252) * 100


def components(spx: pd.Series, vix=None, volume=None, tnx=None, credit=None):
    """Each component as a 0–100 series on the S&P 500 trading days (NaN where its data does not exist yet)."""
    idx = spx.index
    on = lambda x, limit=5: None if x is None or not len(x) else x.reindex(idx.union(x.index)).ffill(limit=limit).reindex(idx)
    ret = spx.pct_change()
    out = {}
    out['momentum'] = trailing_rank(spx / spx.rolling(125).mean() - 1)
    hi, lo = spx.rolling(252, min_periods=200).max(), spx.rolling(252, min_periods=200).min()
    out['strength'] = trailing_rank(((spx - lo) / (hi - lo)).where(hi > lo))
    rv = ret.rolling(20).std()
    out['volatility'] = 100 - trailing_rank(rv / rv.rolling(50).mean())
    vol = volume.reindex(idx) if volume is not None and len(volume) else None
    if vol is not None:
        up = vol.where(ret > 0, 0.0).rolling(20, min_periods=20).sum()
        down = vol.where(ret < 0, 0.0).rolling(20, min_periods=20).sum()
        out['breadth'] = trailing_rank((up / (up + down)).where(vol.rolling(20, min_periods=20).count() == 20))
    y = on(tnx)
    if y is not None:
        y = y / 100
        bond = y.shift(1) / 252 - 8 * (y - y.shift(1))      # carry minus duration (≈8 years) × yield change
        bond20 = np.exp(np.log1p(bond).rolling(20, min_periods=20).sum()) - 1
        out['safehaven'] = trailing_rank(spx.pct_change(20) - bond20)
    c = on(credit, 31)          # monthly values before 1986 hold until the next month's value
    if c is not None:
        out['junk'] = 100 - trailing_rank(c - c.rolling(252, min_periods=120).mean())
    v = on(vix)
    if v is not None:
        out['options'] = 100 - trailing_rank(v / v.rolling(50).mean() - 1)
    return pd.DataFrame(out, index=idx)


def reconstruct(comps: pd.DataFrame):
    n = comps.notna().sum(axis=1)
    return comps.mean(axis=1, skipna=True).where(n >= MIN_COMPONENTS).dropna()


def validate(rec: pd.Series, cnn: pd.Series):
    """How closely the reconstruction tracks CNN where both exist (whole overlap and the CNN era)."""
    out = {}
    for name, start in (('full', None), ('cnn', CNN_ERA)):
        a = pd.concat([rec, cnn], axis=1, join='inner').dropna()
        if start:
            a = a[a.index >= pd.Timestamp(start)]
        if len(a) < 30:
            out[name] = None
            continue
        r, c = a.iloc[:, 0], a.iloc[:, 1]
        cats = list(dict.fromkeys(k for k, *_ in CATEGORIES))
        rc, cc = [cats.index(category(v)) for v in r], [cats.index(category(v)) for v in c]
        out[name] = {'days': int(len(a)), 'from': a.index[0].strftime('%Y-%m-%d'), 'to': a.index[-1].strftime('%Y-%m-%d'),
                     'corr': round(float(np.corrcoef(r, c)[0, 1]), 3), 'mae': round(float((r - c).abs().mean()), 1),
                     'sameBand': round(float(np.mean([x == y for x, y in zip(rc, cc)])), 3),
                     'nearBand': round(float(np.mean([abs(x - y) <= 1 for x, y in zip(rc, cc)])), 3)}
    return out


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


def _sample(prices, sig, cat_keys, current_value, current_date):
    bt = backtest(prices, sig, category, cat_keys)
    bt['opportunity'] = {k: opportunity(bt['groups'][k], bt['baseline']) for k in cat_keys}
    bt['simulator'] = {k: simulate(bt['groups'][k], bt['baseline']) for k in cat_keys}
    bt['period'] = {'from': sig.index[0].strftime('%Y-%m-%d'), 'to': sig.index[-1].strftime('%Y-%m-%d'), 'signals': int(len(sig))}
    bt['counts'] = {k: int(sum(1 for v in sig.to_numpy(dtype=float) if category(v) == k)) for k in cat_keys}
    bt['current'] = {'value': round(float(current_value), 1), 'category': category(current_value), 'date': current_date.strftime('%Y-%m-%d')}
    return bt


def compute(fg: pd.Series, spx: pd.Series, vix: pd.Series, extra=None):
    """Everything the page shows, from the daily series (pure function, tested without network).
    extra: optional {'volume': ^GSPC volume, 'tnx': ^TNX, 'credit': Baa−Aaa spread} for the long reconstruction."""
    extra = extra or {}
    fg, spx, vix = fg.sort_index(), spx.sort_index(), vix.sort_index()
    cat_keys = [c[0] for c in CATEGORIES]
    cur_value, cur_date = float(fg.iloc[-1]), fg.index[-1]
    cur_cat = category(cur_value)

    # long history: our own reconstruction from components, validated against CNN
    comps = components(spx, vix=vix, volume=extra.get('volume'), tnx=extra.get('tnx'), credit=extra.get('credit'))
    rec = reconstruct(comps)

    samples = {}
    for name, start in (('full', None), ('cnn', CNN_ERA)):
        sig = fg if start is None else fg[fg.index >= pd.Timestamp(start)]
        samples[name] = _sample(spx, sig, cat_keys, cur_value, cur_date)
    samples['long'] = _sample(spx, rec, cat_keys, rec.iloc[-1], rec.index[-1])

    comp_info = []
    for key, label, what in COMPONENTS:
        if key not in comps:
            comp_info.append({'key': key, 'label': label, 'what': what, 'from': None, 'value': None})
            continue
        col = comps[key].dropna()
        comp_info.append({'key': key, 'label': label, 'what': what, 'from': col.index[0].strftime('%Y-%m-%d') if len(col) else None,
                          'value': round(float(col.iloc[-1]), 1) if len(col) else None, 'date': col.index[-1].strftime('%Y-%m-%d') if len(col) else None})
    reconstruction = {
        'from': rec.index[0].strftime('%Y-%m-%d'), 'to': rec.index[-1].strftime('%Y-%m-%d'), 'days': int(len(rec)),
        'current': samples['long']['current'], 'components': comp_info, 'validation': validate(rec, fg),
        'rankWindow': RANK_WINDOW, 'rankMin': RANK_MIN, 'minComponents': MIN_COMPONENTS,
    }

    # readings close to today's exact CNN value (±5 points), CNN sample, independent trades
    near = fg[(fg - cur_value).abs() <= SIMILAR_BAND]
    similar = backtest(spx, near, lambda v: 'near', ['near'])
    similar_sim = simulate(similar['groups']['near'], samples['full']['baseline'])

    # volatility regimes: VIX since 1990 and realized volatility since 1928 (a much longer cross-check)
    vix_keys = [b[0] for b in VIX_BUCKETS]
    vix_bt = backtest(spx, vix, vix_bucket, vix_keys)
    vix_bt['period'] = {'from': vix.index[0].strftime('%Y-%m-%d'), 'to': vix.index[-1].strftime('%Y-%m-%d'), 'signals': int(len(vix))}
    rv = realized_vol(spx).dropna()
    rv_keys = [b[0] for b in RV_BUCKETS]
    rv_bt = backtest(spx, rv, rv_bucket, rv_keys)
    rv_bt['period'] = {'from': rv.index[0].strftime('%Y-%m-%d'), 'to': rv.index[-1].strftime('%Y-%m-%d'), 'signals': int(len(rv))}
    rv_bt['current'] = {'value': round(float(rv.iloc[-1]), 2), 'bucket': rv_bucket(float(rv.iloc[-1])), 'percentile': round(float((rv < rv.iloc[-1]).mean()), 4)}

    # chart series on every S&P 500 trading day since 1928
    days = spx.index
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
        'reconstruction': reconstruction,
        'vixRegimes': vix_bt,
        'rvRegimes': rv_bt,
        'series': {'start': days[0].strftime('%Y-%m-%d'), 'gaps': [0] + [int(x) for x in np.diff(days.values).astype('timedelta64[D]').astype(int)], 'fg': _round_list(fg.reindex(days).to_numpy(dtype=float), 1),
                   'rec': _round_list(rec.reindex(days).to_numpy(dtype=float), 0),
                   'spx': _round_list(spx.to_numpy(dtype=float), 2), 'vix': _round_list(vix.reindex(days).to_numpy(dtype=float), 1),
                   'rv': _round_list(realized_vol(spx).to_numpy(dtype=float), 1)},
        'categories': [{'key': k, 'label': l, 'low': lo, 'high': hi} for k, l, lo, hi in CATEGORIES],
        'vixBuckets': [{'key': k, 'label': l} for k, l, _, _ in VIX_BUCKETS],
        'rvBuckets': [{'key': k, 'label': l} for k, l, _, _ in RV_BUCKETS],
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
            **({'tnx': {'name': '10-year Treasury yield (^TNX)', 'via': 'Yahoo Finance', 'url': 'https://finance.yahoo.com/quote/%5ETNX/history',
                        'from': extra['tnx'].index[0].strftime('%Y-%m-%d'), 'to': extra['tnx'].index[-1].strftime('%Y-%m-%d'), 'rows': int(len(extra['tnx']))}}
               if extra.get('tnx') is not None and len(extra['tnx']) else {}),
            **({'credit': {'name': "Moody's Baa − Aaa corporate bond yield spread", 'via': 'FRED (BAA, AAA monthly; DBAA, DAAA daily)',
                           'url': 'https://fred.stlouisfed.org/series/DBAA',
                           'from': extra['credit'].index[0].strftime('%Y-%m-%d'), 'to': extra['credit'].index[-1].strftime('%Y-%m-%d'), 'rows': int(len(extra['credit']))}}
               if extra.get('credit') is not None and len(extra['credit']) else {}),
        },
    }


def build():
    fg = fetch_fear_greed()
    if (pd.Timestamp.now() - fg.index[-1]).days > 10:
        raise ValueError(f'The Fear & Greed archive is stale (last value {fg.index[-1].date()}).')
    spx, vix, extra = fetch_market()
    extra['credit'] = fetch_credit()
    return compute(fg, spx, vix, extra)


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
