"""Signal scorecard: what the site said each day, and what the stocks did afterwards.

  record   (research workflow, once a day)  adds the day's verdicts to Output/signals_log.json and freezes the results
           of the days whose 1, 3 or 6 months are over
  evaluate (site build)                     writes data/scorecard.json

A verdict logged on day D is measured from the first close *after* D (no look-ahead) over 21, 63 and 126 trading days,
as a price change without dividends or fees, next to the S&P 500 over exactly the same days. Nothing is back-filled:
the log starts on the day it was first recorded.
"""
import argparse
import json
from datetime import date
from pathlib import Path

BASE = Path(__file__).resolve().parent
LOG = BASE / 'Output' / 'signals_log.json'
HORIZONS = {'1m': 21, '3m': 63, '6m': 126}
BENCHMARK = '^GSPC'
SOURCES = ('signals', 'technical', 'fundamental')


def read(path):
    try:
        return json.loads(Path(path).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return None


def verdicts(signals, technical, fundamentals):
    """{symbol: [signals decision, technical category, fundamentals category]}, None where a page has no verdict."""
    out = {}
    columns = (
        ((signals or {}).get('stocks'), lambda s: ((s.get('conclusion') or {}).get('decision'))),
        ((technical or {}).get('stocks'), lambda s: ((s.get('rating') or {}).get('category'))),
        ((fundamentals or {}).get('stocks'), lambda s: s.get('category')),
    )
    for i, (stocks, pick) in enumerate(columns):
        for symbol, row in (stocks or {}).items():
            value = pick(row)
            if value:
                out.setdefault(symbol, [None, None, None])[i] = value
    return out


def outcome(history, day, sessions):
    """{symbol: return} and the S&P 500 return over `sessions` closes from the first close after `day`.
    sessions=None means "up to the latest close". Returns None while the period is not over (or not covered)."""
    dates, series = history['dates'], history['series']
    if not dates or day < dates[0]:      # the log is older than the price history: the entry close is unknown
        return None
    entry = next((i for i, d in enumerate(dates) if d > day), None)
    if entry is None:
        return None
    end = len(dates) - 1 if sessions is None else entry + sessions
    if end >= len(dates) or end <= entry:
        return None

    def change(symbol):
        values = series.get(symbol)
        if not values or not values[entry] or not values[end]:
            return None
        return values[end] / values[entry] - 1

    market = change(BENCHMARK)
    if market is None:
        return None
    return {s: r for s in series if s != BENCHMARK and (r := change(s)) is not None}, market


def tally(day, history, sessions):
    """Per source and verdict: [stocks, sum of returns, sum of (return − S&P 500), how many beat the S&P 500]."""
    result = outcome(history, day['date'], sessions)
    if result is None:
        return None
    returns, market = result
    out = {name: {} for name in SOURCES}
    for symbol, values in day['v'].items():
        if symbol not in returns:
            continue
        for name, value in zip(SOURCES, values):
            if value:
                row = out[name].setdefault(value, [0, 0.0, 0.0, 0])
                row[0] += 1
                row[1] += returns[symbol]
                row[2] += returns[symbol] - market
                row[3] += returns[symbol] > market
    for rows in out.values():
        for row in rows.values():
            row[1], row[2] = round(row[1], 6), round(row[2], 6)
    return out


def record(log, day, values, history):
    """Adds (or replaces) one day and freezes every finished period, so the result survives the one-year price history."""
    days = [d for d in log.get('days', []) if d['date'] != day]
    if values:
        days.append({'date': day, 'v': values})
    days.sort(key=lambda d: d['date'])
    for entry in days:
        for key, sessions in HORIZONS.items():
            if history and key not in entry.get('done', {}):
                result = tally(entry, history, sessions)
                if result:
                    entry.setdefault('done', {})[key] = result
    return {'days': days}


def evaluate(log, history):
    days = log.get('days', [])
    periods = {}
    for key, sessions in [*HORIZONS.items(), ('open', None)]:
        total = {name: {} for name in SOURCES}
        used = 0
        for entry in days:
            result = (entry.get('done') or {}).get(key)
            if result is None and history:
                result = tally(entry, history, sessions)
            if not result:
                continue
            used += 1
            for name in SOURCES:
                for verdict, row in result.get(name, {}).items():
                    acc = total[name].setdefault(verdict, [0, 0.0, 0.0, 0])
                    for i in range(4):
                        acc[i] += row[i]
        periods[key] = {'days': used, 'sources': {name: {v: {'n': n, 'avg': round(s / n, 5), 'excess': round(x / n, 5), 'beat': round(w / n, 4)}
                                                        for v, (n, s, x, w) in rows.items() if n} for name, rows in total.items()}}
    today = days[-1]['v'] if days else {}
    counts = {name: {} for name in SOURCES}
    for values in today.values():
        for name, value in zip(SOURCES, values):
            if value:
                counts[name][value] = counts[name].get(value, 0) + 1
    return {'since': days[0]['date'] if days else None, 'latest': days[-1]['date'] if days else None,
            'days': len(days), 'periods': periods, 'today': counts}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('data_dir', nargs='?', default=str(BASE / 'site' / 'data'), help='folder with the built site data')
    args = parser.parse_args()
    folder = Path(args.data_dir)
    signals, technical, fundamentals, history = (read(folder / f'{n}.json') for n in ('signals', 'technical', 'fundamentals', 'history'))
    values = verdicts(signals, technical, fundamentals)
    if not values:
        raise SystemExit('No verdicts found, nothing recorded.')
    day = str((signals or technical or {}).get('at') or date.today().isoformat())[:10]
    log = record(read(LOG) or {}, day, values, history)
    LOG.parent.mkdir(exist_ok=True)
    LOG.write_text(json.dumps(log, ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    print(f'{LOG}: {day}, {len(values)} stocks, {len(log["days"])} days')


if __name__ == '__main__':
    main()
