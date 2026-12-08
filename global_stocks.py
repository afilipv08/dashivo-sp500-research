"""Global Stocks by Market Cap: every listed company of the CompaniesMarketCap ranking with its price moves.

    python global_stocks.py                      # writes Output/global_stocks.json (about 11,000 companies)
    python global_stocks.py --limit 300          # quick try

Company list (rank, name, symbol, market cap in USD, price in USD, country): the CSV of companiesmarketcap.com.
Price moves: daily closes from Yahoo Finance (split-adjusted, dividends not added), in each listing's own currency.
A period the history does not cover, or a symbol Yahoo does not know, stays empty; nothing is estimated.
History before an impossible one-day jump (20× up or down) is ignored.
The "Global stocks" workflow runs this once a day and keeps the file on the `global-data` branch.
"""
import argparse
import csv
from datetime import datetime, timezone
import io
import json
import math
from pathlib import Path
import time

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / 'Output' / 'global_stocks.json'
LIST_URL = 'https://companiesmarketcap.com/?download=csv'
SCHEMA = 1
PERIODS = ('today', 'm1', 'm3', 'm6', 'y1', 'ytd', 'y2', 'y3', 'y4', 'y5')
MONTHS = {'m1': 1, 'm3': 3, 'm6': 6, 'y1': 12, 'y2': 24, 'y3': 36, 'y4': 48, 'y5': 60}
COLUMNS = ('rank', 'symbol', 'name', 'country', 'cap', 'price') + PERIODS
CHUNK = 100
BACKOFF = (60, 180, 420)   # seconds to wait when Yahoo throttles, before asking the same chunk again
WAIT_BUDGET = 75 * 60      # all waiting together, so a hard throttle cannot run past the workflow's time limit
STALE_DAYS = 10        # last close older than this: the listing is not trading, no moves are shown
SLACK_DAYS = 10        # how far before the start of a period the closing price may be (holidays, thin trading)
MIN_ROWS = 8000
BROKEN_JUMP = 20       # a close 20× above or below the day before is a unit or split error in the source


def _num(text):
    try:
        value = float(text)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) and value > 0 else None


def parse_list(text):
    rows = []
    for record in csv.DictReader(io.StringIO(text)):
        symbol = (record.get('Symbol') or '').strip()
        cap = _num(record.get('marketcap'))
        if symbol and cap:
            rows.append({'symbol': symbol, 'name': (record.get('Name') or '').strip(), 'country': (record.get('country') or '').strip(),
                         'cap': round(cap), 'price': _num(record.get('price (USD)'))})
    rows.sort(key=lambda r: -r['cap'])
    for rank, row in enumerate(rows, 1):
        row['rank'] = rank
    return rows


def company_list():
    import requests
    response = requests.get(LIST_URL, headers={'User-Agent': 'Mozilla/5.0 (Dashivo research dashboard)'}, timeout=90)
    response.raise_for_status()
    return parse_list(response.content.decode('utf-8-sig'))


def moves(closes, now=None):
    """Price change per period from a date-indexed Series of daily closes (a ratio: 0.05 = +5%)."""
    import pandas as pd
    empty = dict.fromkeys(PERIODS)
    closes = closes.dropna()
    closes = closes[closes > 0]
    step = closes / closes.shift()
    broken = ((step >= BROKEN_JUMP) | (step <= 1 / BROKEN_JUMP)).to_numpy().nonzero()[0]
    if len(broken):
        closes = closes.iloc[broken[-1]:]      # only the history after the last break can be compared
    if len(closes) < 2:
        return empty
    last_day, last = closes.index[-1], float(closes.iloc[-1])
    now = pd.Timestamp(now or datetime.now(timezone.utc).date())
    if (now - last_day.tz_localize(None)).days > STALE_DAYS:
        return empty

    def since(target, base=None):
        base = closes[closes.index <= target] if base is None else base
        if base.empty or (target - base.index[-1]).days > SLACK_DAYS:
            return None
        return round(last / float(base.iloc[-1]) - 1, 4)

    out = {'today': round(last / float(closes.iloc[-2]) - 1, 4)}
    for key, months in MONTHS.items():
        out[key] = since(last_day - pd.DateOffset(months=months))
    new_year = pd.Timestamp(year=last_day.year, month=1, day=1, tz=last_day.tz)
    out['ytd'] = since(new_year, closes[closes.index < new_year])
    return {key: out[key] for key in PERIODS}


def download(symbols):
    """{symbol: Series of closes} for one chunk."""
    import yfinance as yf
    start = f'{datetime.now(timezone.utc).year - 6}-01-01'
    frame = yf.download(symbols, start=start, interval='1d', progress=False, threads=4, auto_adjust=False, group_by='column')
    close = frame['Close']
    if getattr(close, 'ndim', 1) == 1:
        close = close.to_frame(symbols[0])
    return {str(sym): close[sym].dropna() for sym in close.columns if close[sym].notna().any()}


def collect(symbols, fetch=download, pause=2.0, log=print, sleep=time.sleep):
    """Moves for every symbol, chunk by chunk. A mostly empty answer means Yahoo is throttling: wait longer and ask again.
    Symbols still without history get two more passes (some are simply unknown to Yahoo and stay empty)."""
    found, pending, waited = {}, list(symbols), 0
    for attempt in range(3):
        for start in range(0, len(pending), CHUNK):
            chunk = pending[start:start + CHUNK]
            for wait in (*BACKOFF, None):
                missing = [s for s in chunk if s not in found]
                try:
                    series = fetch(missing)
                except Exception as exc:
                    log(f'chunk {start}: {exc}')
                    series = {}
                for symbol, closes in series.items():
                    found[symbol] = moves(closes)
                # only the first pass expects most of a chunk to answer; later ones hold the hard cases
                if wait is None or attempt or len(series) > len(missing) // 2 or waited + wait > WAIT_BUDGET:
                    break
                log(f'throttled at {start}: waiting {wait} s')
                sleep(wait)
                waited += wait
            log(f'pass {attempt + 1}: {min(start + CHUNK, len(pending))}/{len(pending)} · with history {len(found)}')
            sleep(pause)
        pending = [s for s in pending if s not in found]
        if not pending:
            break
        sleep(pause * 90)
    return found


def build(limit=None, previous=None):
    companies = company_list()
    if not limit and len(companies) < MIN_ROWS:
        raise RuntimeError(f'Only {len(companies)} companies in the list; keeping the previous file.')
    companies = companies[:limit] if limit else companies
    found = collect([c['symbol'] for c in companies])
    covered = sum(1 for m in found.values() if m['today'] is not None)
    if covered < len(companies) * 0.7:
        raise RuntimeError(f'Price history for only {covered} of {len(companies)} companies; keeping the previous file.')
    empty = dict.fromkeys(PERIODS)
    rows = [[{**c, **found.get(c['symbol'], empty)}[key] for key in COLUMNS] for c in companies]
    return {'schema': SCHEMA, 'at': datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds'),
            'listUrl': 'https://companiesmarketcap.com/', 'withMoves': covered, 'columns': list(COLUMNS), 'rows': rows}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--limit', type=int, help='Only the largest N companies (for a quick try).')
    data = build(parser.parse_args().limit)
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    print(f"{OUTPUT}: {len(data['rows'])} companies, {data['withMoves']} with price moves")
