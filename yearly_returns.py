"""Calendar-year price returns for every stock (see web/SPEC.md, "Annual returns").

Built from the monthly split-adjusted closes already downloaded for the price charts, so it needs no extra request.
The return of year Y is the last close of Y divided by the last close of Y-1, minus one. The current year is
year-to-date: the latest price against the last close of the previous year. A stock that has no close at the end of
the previous year (listed during the year) has no return for that year: the value is left out, never estimated.
Dividends are not included (price return, as Yahoo's chart).
"""
from datetime import date, datetime, timezone

SCHEMA = 1
YEARS = 6   # the current year (to date) and the five full years before it


def _year_closes(series):
    """{year: last close of that year} from a monthly series {d: [days since 1970-01-01], c: [closes]}."""
    out = {}
    for day, close in zip(series.get('d') or [], series.get('c') or []):
        if close is None or not close > 0:
            continue
        out[date.fromordinal(date(1970, 1, 1).toordinal() + int(day)).year] = float(close)   # bars are in time order: the last one wins
    return out


def stock_returns(series, years):
    closes = _year_closes(series or {})
    out = {}
    for y in years:
        if y in closes and y - 1 in closes:
            out[str(y)] = round(closes[y] / closes[y - 1] - 1, 4)
    return out


def build(charts, today=None):
    """{schema, at, year, years, stocks: {symbol: {year: return}}} from {symbol: chart payload with a monthly series}."""
    today = today or datetime.now(timezone.utc).date()
    years = [today.year - i for i in range(YEARS)]
    stocks = {}
    for symbol, chart in (charts or {}).items():
        got = stock_returns((chart or {}).get('monthly'), years)
        if got:
            stocks[symbol] = got
    return {'schema': SCHEMA, 'at': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'year': today.year, 'years': years, 'stocks': stocks}
