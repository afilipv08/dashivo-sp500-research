"""Per-stock extras for the stock sheet: earnings against expectations, analyst estimate revisions, dividends and the
price/earnings ratio against the stock's own last five years. Yahoo Finance only; what Yahoo does not return stays empty.

P/E here = month-end price ÷ the four latest quarterly EPS already reported by then, using Yahoo's reported (often
adjusted) EPS, so it can differ from the P/E based on accounting (GAAP) earnings shown elsewhere.

    python stock_insights.py            # writes Output/stock_insights.json (about half an hour)
"""
import json
import math
import statistics
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / 'Output' / 'stock_insights.json'
REPOSITORY = 'afilipv08/dashivo-sp500-research'
SCHEMA = 1
YEARS = 5
BACKOFF = (45, 120, 300)
PAUSE = 0.6


def number(value, digits=4):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return round(value, digits) if math.isfinite(value) else None


def ttm(quarters, until):
    """Sum of the four latest EPS reported on or before `until`; None unless they are four consecutive quarters."""
    done = [q for q in quarters if q[0] <= until][-4:]
    if len(done) < 4:
        return None
    first, last = (datetime.fromisoformat(done[i][0]) for i in (0, -1))
    if (last - first).days > 330 or (datetime.fromisoformat(until) - last).days > 200:
        return None
    return sum(q[1] for q in done)


def valuation_history(quarters, closes, price=None, today=None):
    """quarters = [(report date, EPS)] oldest first; closes = [(month 'YYYY-MM', month-end close)] oldest first."""
    today = today or datetime.now(timezone.utc).date().isoformat()
    series = []
    for month, close in closes[-YEARS * 12:]:
        year, mon = int(month[:4]), int(month[5:7])
        following = f'{year + (mon == 12)}-{mon % 12 + 1:02d}-01'
        earnings = ttm(quarters, min(following, today))
        if earnings and earnings > 0 and close and close > 0:
            series.append([month, round(close / earnings, 2)])
    now_eps = ttm(quarters, today)
    price = price or (closes[-1][1] if closes else None)
    current = round(price / now_eps, 2) if price and now_eps and now_eps > 0 else None
    if len(series) < 24:
        return {'now': current, 'n': len(series)} if current else None
    values = [v for _, v in series]
    return {'now': current, 'median': round(statistics.median(values), 2), 'low': min(values), 'high': max(values), 'n': len(values),
            'below': round(sum(v < current for v in values) / len(values), 3) if current else None, 'series': series}


def dividend_summary(payments, price, today=None):
    """payments = [(date, amount)]; full calendar years only, plus the last 12 months and its yield."""
    today = today or datetime.now(timezone.utc).date().isoformat()
    paid = [(d, a) for d, a in payments if a and a > 0 and d <= today]
    if not paid:
        return None
    year = int(today[:4])
    years = {str(y): round(sum(a for d, a in paid if d.startswith(str(y))), 4) for y in range(year - YEARS, year)}
    cut = f'{year - 1}{today[4:]}'
    last = round(sum(a for d, a in paid if d > cut), 4)
    return {'years': years, 'last12': last, 'yield': round(last / price, 5) if price and last else None, 'latest': list(paid[-1])}


def reports(frame, today=None):
    """Yahoo's earnings dates table → past reports [date, expected, actual, surprise %] oldest first, and the next date."""
    today = today or datetime.now(timezone.utc).date().isoformat()
    past, upcoming = {}, []
    for stamp, row in (frame.iterrows() if frame is not None else []):
        day = str(stamp)[:10]
        actual = number(row.get('Reported EPS'))
        if actual is not None:
            past[day] = [day, number(row.get('EPS Estimate')), actual, number(row.get('Surprise(%)'), 2)]
        elif day >= today:
            upcoming.append(day)
    return [past[d] for d in sorted(past)], min(upcoming, default=None)


def estimates(trend, revisions):
    """Consensus EPS now and 30/90 days ago, and how many analysts raised or lowered it in the last 30 days."""
    out = {}
    for key, label in (('0y', 'year'), ('+1y', 'next')):
        row = {}
        if trend is not None and not trend.empty and key in trend.index:
            t = trend.loc[key]
            row.update(now=number(t.get('current')), d30=number(t.get('30daysAgo')), d90=number(t.get('90daysAgo')))
        if revisions is not None and not revisions.empty and key in revisions.index:
            r = revisions.loc[key]
            row.update(up=number(r.get('upLast30days'), 0), down=number(r.get('downLast30days'), 0))
        if any(v is not None for v in row.values()):
            out[label] = row
    return out or None


def retry(call):
    for wait in (0, *BACKOFF):
        time.sleep(wait or PAUSE)
        try:
            return call()
        except Exception as exc:
            error = exc
            if not any(word in str(exc) for word in ('429', 'Rate', 'rate', 'Too Many', 'Crumb', '401')):
                break
    print('  ', type(error).__name__, str(error)[:120])
    return None


def monthly(symbols):
    """Month-end closes and dividend payments for every symbol, in batches."""
    import yfinance as yf
    closes, payments = {}, {}
    for start in range(0, len(symbols), 100):
        batch = symbols[start:start + 100]
        frame = retry(lambda: yf.download(batch, period=f'{YEARS + 1}y', interval='1mo', auto_adjust=False, actions=True,
                                          group_by='ticker', progress=False, threads=4))
        if frame is None:
            continue
        for symbol in batch:
            try:
                part = frame[symbol]
                closes[symbol] = [(str(i)[:7], round(float(v), 4)) for i, v in part['Close'].dropna().items()]
                payments[symbol] = [(str(i)[:10], round(float(v), 4)) for i, v in part['Dividends'].items() if v and v > 0]
            except KeyError:
                pass
    return closes, payments


def previous():
    try:
        with urllib.request.urlopen(f'https://raw.githubusercontent.com/{REPOSITORY}/insights-data/stock_insights.json', timeout=60) as r:
            data = json.loads(r.read())
        return data.get('stocks', {}) if data.get('schema') == SCHEMA else {}
    except Exception:
        return {}


def build(symbols, old=None, limit_seconds=2.5 * 3600):
    import yfinance as yf
    old = old or {}
    closes, payments = monthly(symbols)
    stamp = datetime.now(timezone.utc).date().isoformat()
    stocks, fresh, started = {}, 0, time.time()
    for index, symbol in enumerate(symbols):
        if time.time() - started > limit_seconds:
            print('time limit reached at', index)
            break
        ticker = yf.Ticker(symbol)
        table = retry(lambda: ticker.get_earnings_dates(limit=32))
        past, upcoming = reports(table)
        trend = retry(lambda: ticker.eps_trend)
        changes = retry(lambda: ticker.eps_revisions)
        series = closes.get(symbol) or []
        price = series[-1][1] if series else None
        entry = {'at': stamp,
                 'reports': past[-12:] or None, 'next': upcoming,
                 'pe': valuation_history([(r[0], r[2]) for r in past], series, price),
                 'dividends': dividend_summary(payments.get(symbol) or [], price),
                 'estimates': estimates(trend, changes)}
        kept = old.get(symbol) or {}
        entry = {k: v if v is not None else kept.get(k) for k, v in entry.items()}   # a failed request keeps the last answer
        if past or entry['estimates']:
            fresh += 1
        if any(v is not None for k, v in entry.items() if k != 'at'):
            stocks[symbol] = entry
        if index % 50 == 49:
            print(f'{index + 1}/{len(symbols)} stocks, {fresh} with fresh figures')
    for symbol in symbols:
        if symbol not in stocks and symbol in old:
            stocks[symbol] = old[symbol]
    return {'schema': SCHEMA, 'at': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'fresh': fresh, 'stocks': stocks}


def report_symbols():
    import dashboard
    from build_site import latest_report
    return [r['symbol'] for r in dashboard.load_payload(latest_report()[0])['allItems']]


def main():
    symbols = report_symbols()
    data = build(symbols, previous())
    if data['fresh'] < len(symbols) * 0.5:
        raise SystemExit(f'Only {data["fresh"]} of {len(symbols)} stocks answered; keeping the previous file.')
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    counts = {k: sum(1 for s in data['stocks'].values() if s.get(k)) for k in ('reports', 'pe', 'dividends', 'estimates')}
    print(f'{OUTPUT}: {len(data["stocks"])} stocks, {counts}')


if __name__ == '__main__':
    main()
