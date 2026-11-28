"""Price history for the chart on the back of the Top 10 cards (see web/SPEC.md, "Price chart").

Three series per stock from Yahoo Finance (split-adjusted closes, auto_adjust=False, as Yahoo's own chart):
intraday (5 days at 5 minutes), daily (5 years) and monthly (all history). The compact format is
{schema, symbol, at, intraday: {at, t: [unix s], c}, daily: {at, d: [days since 1970-01-01], c}, monthly: {at, d, c}}.
The local server answers one stock live (`chart`); the site build writes one file per stock (`build`).
"""
import threading
import time
from datetime import datetime, timezone

SCHEMA = 1
SERIES = {'intraday': ('5d', '5m'), 'daily': ('5y', '1d'), 'monthly': ('max', '1mo')}
DAILY_HOURS = 12          # daily and monthly series are reused this long; intraday is refetched every build
_CACHE, _LOCK = {}, threading.Lock()
LIVE_TTL = {'intraday': 300, 'daily': DAILY_HOURS * 3600, 'monthly': DAILY_HOURS * 3600}


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds')


def ticker(symbol):
    return symbol.replace('.', '-')


def _download(tickers, period, interval):
    import yfinance as yf
    return yf.download(tickers, period=period, interval=interval, auto_adjust=False, progress=False, group_by='ticker', threads=True, prepost=False)


def series_from(frame, kind):
    """Compact series from one stock's OHLCV frame (None when it holds no price)."""
    if frame is None or 'Close' not in frame:
        return None
    close = frame['Close'].astype(float)
    close = close[(close == close) & (close > 0)]
    if close.empty:
        return None
    values = [round(float(v), 4 if v < 1 else 2) for v in close.tolist()]
    if kind == 'intraday':
        return {'at': now(), 't': [int(ts.timestamp()) for ts in close.index], 'c': values}
    days = [int(datetime(ts.year, ts.month, ts.day, tzinfo=timezone.utc).timestamp() // 86400) for ts in close.index]
    return {'at': now(), 'd': days, 'c': values}


def _frame(raw, symbol, many):
    try:
        return raw[ticker(symbol)] if many else raw
    except KeyError:
        return None


def download(symbols, kind, fetch=None):
    """{symbol: series} for one kind; stocks without data are left out."""
    fetch = fetch or _download
    period, interval = SERIES[kind]
    raw = fetch([ticker(s) for s in symbols], period, interval)
    many = hasattr(raw.columns, 'levels') and raw.columns.nlevels > 1
    out = {}
    for symbol in symbols:
        series = series_from(_frame(raw, symbol, many), kind)
        if series:
            out[symbol] = series
    return out


def fresh(series, seconds):
    try:
        return time.time() - datetime.fromisoformat(series['at']).timestamp() < seconds
    except (TypeError, KeyError, ValueError):
        return False


def chart(symbol, fetch=None):
    """One stock, live, for the local server; each series cached on its own cadence."""
    symbol = symbol.strip().upper()
    if not symbol or len(symbol) > 12 or not all(ch.isalnum() or ch in '.-^' for ch in symbol):
        raise ValueError('Unknown symbol.')
    with _LOCK:
        entry = _CACHE.setdefault(symbol, {})
        for kind in SERIES:
            if not fresh(entry.get(kind), LIVE_TTL[kind]):
                got = download([symbol], kind, fetch).get(symbol)
                if got:
                    entry[kind] = got
        if not any(entry.get(kind) for kind in SERIES):
            raise LookupError('Yahoo Finance returned no price history for ' + symbol + '.')
        return {'schema': SCHEMA, 'symbol': symbol, 'at': now(), **{kind: entry.get(kind) for kind in SERIES}}


def build(symbols, previous=None, fetch=None):
    """{symbol: payload} for the site; `previous(symbol)` returns the published file so slow series are reused."""
    previous = previous or (lambda symbol: None)
    old = {symbol: previous(symbol) or {} for symbol in symbols}
    result = {symbol: {} for symbol in symbols}
    for kind in SERIES:
        stale = [s for s in symbols if kind == 'intraday' or not fresh((old[s] or {}).get(kind), DAILY_HOURS * 3600)]
        fetched = {}
        if stale:
            try:
                fetched = download(stale, kind, fetch)
            except Exception as exc:          # one failed kind keeps the previous series
                print('price charts', kind, exc)
        for s in symbols:
            result[s][kind] = fetched.get(s) or (old[s] or {}).get(kind)
    return {s: {'schema': SCHEMA, 'symbol': s, 'at': now(), **series} for s, series in result.items() if any(series.values())}
