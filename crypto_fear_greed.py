"""Crypto Fear & Greed Analysis: how Bitcoin behaved after each level of crypto market sentiment.

    python crypto_fear_greed.py     # download the data, run the backtest, write Output/crypto_fear_greed.json

Data (free, real):
  * Crypto Fear & Greed Index, daily since 2018-02-01 (alternative.me; 0 = extreme fear, 100 = extreme greed). Built by that
    site from volatility, momentum and volume, social media, surveys, Bitcoin dominance and search trends.
  * Bitcoin (BTC/USD) daily closes from Bitstamp since 2011 (the same series as the BTC cycles page).
The backtest rules are the ones of the S&P 500 page (fear_greed.py): a value is known at the start of day t, so a signal on
day t enters at the close of the NEXT day; the exit is the first close on or after entry + H calendar days; only completed
windows count; the main statistics use independent (non-overlapping) trades per band. Crypto trades every day, so there are
no weekend gaps. Everything is historical frequency, not a forecast. The history is short (about eight years), so the
numbers of independent trades are small, above all for 180 and 365 days: low samples are flagged.
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import requests

import fear_greed as fg

SCHEMA = 1
BASE = Path(__file__).resolve().parent
OUTPUT = BASE / 'Output' / 'crypto_fear_greed.json'
FNG_URL = 'https://api.alternative.me/fng/'
FNG_PAGE = 'https://alternative.me/crypto/fear-and-greed-index/'
UA = {'User-Agent': 'Mozilla/5.0 (SP500 Research dashboard)'}


def parse_index(rows):
    """alternative.me rows -> daily Series (UTC date, 0-100); bad rows and duplicate days dropped."""
    out = {}
    for r in rows or []:
        try:
            value, day = float(r['value']), datetime.fromtimestamp(int(r['timestamp']), timezone.utc).strftime('%Y-%m-%d')
        except (KeyError, TypeError, ValueError):
            continue
        if 0 <= value <= 100:
            out[day] = value
    if not out:
        raise ValueError('The Crypto Fear & Greed data has no usable rows.')
    s = pd.Series(out, dtype=float)
    s.index = pd.DatetimeIndex(s.index)
    return s.sort_index()


def fetch_index(timeout=40):
    response = requests.get(FNG_URL, params={'limit': 0, 'format': 'json'}, headers=UA, timeout=timeout)
    response.raise_for_status()
    return parse_index(response.json().get('data'))


def fetch_btc():
    import crypto
    rows = crypto.fetch_btc_history()
    s = pd.Series({d: float(v) for d, v in rows}, dtype=float)
    s.index = pd.DatetimeIndex(s.index)
    s = s.sort_index()
    return s[s.index < pd.Timestamp(datetime.now(timezone.utc).strftime('%Y-%m-%d'))]      # today's candle is not closed yet


def _at(series, date, days):
    past = series[series.index <= date - pd.Timedelta(days=days)]
    return round(float(past.iloc[-1]), 1) if len(past) else None


def compute(index: pd.Series, btc: pd.Series):
    """Everything the page shows, from the two daily series (pure function, tested without network)."""
    index, btc = index.sort_index(), btc.sort_index()
    keys = [c[0] for c in fg.CATEGORIES]
    cur_value, cur_date = float(index.iloc[-1]), index.index[-1]
    cur_cat = fg.category(cur_value)
    sample = fg._sample(btc, index, keys, cur_value, cur_date)
    near = index[(index - cur_value).abs() <= fg.SIMILAR_BAND]
    similar = fg.backtest(btc, near, lambda v: 'near', ['near'])
    # how long the index has stayed in today's band
    labels = [fg.category(v) for v in index.to_numpy(dtype=float)]
    streak = 0
    for label in reversed(labels):
        if label != cur_cat:
            break
        streak += 1
    days = pd.date_range(index.index[0], btc.index[-1], freq='D')
    price_now = float(btc.iloc[-1])
    month = btc[btc.index <= btc.index[-1] - pd.Timedelta(days=30)]
    return {
        'schema': SCHEMA, 'at': fg.now(),
        'current': {
            'value': round(cur_value, 1), 'date': cur_date.strftime('%Y-%m-%d'), 'category': cur_cat, 'streak': streak,
            'weekAgo': _at(index, cur_date, 7), 'monthAgo': _at(index, cur_date, 30), 'yearAgo': _at(index, cur_date, 365),
            'percentile': round(float((index < cur_value).mean()), 4),
            'btc': round(price_now, 2), 'btcDate': btc.index[-1].strftime('%Y-%m-%d'),
            'btc30d': round(price_now / float(month.iloc[-1]) - 1, 4) if len(month) else None,
        },
        'sample': sample,
        'similar': {'band': fg.SIMILAR_BAND, 'value': round(cur_value, 1), 'signals': int(len(near)), 'stats': similar['groups']['near'],
                    'simulator': fg.simulate(similar['groups']['near'], sample['baseline'])},
        'series': {'start': days[0].strftime('%Y-%m-%d'),
                   'fg': fg._round_list(index.reindex(days).to_numpy(dtype=float), 0),
                   'btc': fg._round_list(btc.reindex(days).to_numpy(dtype=float), 2)},
        'categories': [{'key': k, 'label': l, 'low': lo, 'high': hi} for k, l, lo, hi in fg.CATEGORIES],
        'horizons': list(fg.HORIZONS),
        'method': {'lowSample': fg.LOW_SAMPLE, 'scoreHorizonWeights': {str(k): v for k, v in fg.SCORE_HORIZON_WEIGHTS.items()}},
        'sources': {
            'fearGreed': {'name': 'Crypto Fear & Greed Index', 'via': 'alternative.me API', 'url': FNG_PAGE,
                          'from': index.index[0].strftime('%Y-%m-%d'), 'to': cur_date.strftime('%Y-%m-%d'), 'rows': int(len(index))},
            'btc': {'name': 'Bitcoin (BTC/USD), daily close', 'via': 'Bitstamp', 'url': 'https://www.bitstamp.net/markets/btc/usd/',
                    'from': btc.index[0].strftime('%Y-%m-%d'), 'to': btc.index[-1].strftime('%Y-%m-%d'), 'rows': int(len(btc))},
        },
    }


def build():
    index = fetch_index()
    if (pd.Timestamp.now() - index.index[-1]).days > 5:
        raise ValueError(f'The Crypto Fear & Greed data is stale (last value {index.index[-1].date()}).')
    return compute(index, fetch_btc())


if __name__ == '__main__':
    data = fg.clean(build())
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    c = data['current']
    print(f"Crypto Fear & Greed {c['value']} ({c['category']}) on {c['date']} · BTC {c['btc']} · {OUTPUT} ({OUTPUT.stat().st_size // 1024} KB)")
    sys.exit(0)
