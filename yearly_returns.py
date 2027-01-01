"""Calendar-year price returns for every stock (see web/SPEC.md, "Annual returns").

Built from the monthly split-adjusted closes already downloaded for the price charts, so it needs no extra request.
The return of year Y is the last close of Y divided by the last close of Y-1, minus one. The current year is
year-to-date: the latest price against the last close of the previous year. A stock that has no close at the end of
the previous year (listed during the year) has no return for that year: the value is left out, never estimated.
Dividends are not included (price return, as Yahoo's chart).
"""
from datetime import date, datetime, timezone

SCHEMA = 2
FIRST_YEAR = 1990   # the page goes back to 1990 (a stock only has the years since it was listed)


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


def stock_months(series, years):
    """{year: [12 monthly returns, None where a month or its previous month has no close]}: the price path inside each year.
    A month's return is its close against the close of the month before it; nothing is estimated."""
    closes = {}
    for day, close in zip((series or {}).get('d') or [], (series or {}).get('c') or []):
        if close is None or not close > 0:
            continue
        d = date.fromordinal(date(1970, 1, 1).toordinal() + int(day))
        closes[(d.year, d.month)] = float(close)
    out = {}
    for y in years:
        row = []
        for m in range(1, 13):
            prev = (y, m - 1) if m > 1 else (y - 1, 12)
            row.append(round(closes[(y, m)] / closes[prev] - 1, 3) if (y, m) in closes and prev in closes else None)
        if any(v is not None for v in row):
            out[str(y)] = row
    return out


def build(charts, today=None):
    """{schema, at, year, years, stocks: {symbol: {year: return}}} from {symbol: chart payload with a monthly series}."""
    today = today or datetime.now(timezone.utc).date()
    years = list(range(today.year, FIRST_YEAR - 1, -1))
    stocks, months = {}, {}
    for symbol, chart in (charts or {}).items():
        series = (chart or {}).get('monthly')
        got = stock_returns(series, years)
        if got:
            stocks[symbol] = got
            months[symbol] = {y: m for y, m in stock_months(series, years).items() if y in got}
    return {'schema': SCHEMA, 'at': datetime.now(timezone.utc).isoformat(timespec='seconds'), 'year': today.year, 'years': years, 'stocks': stocks, 'months': months}
