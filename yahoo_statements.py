"""Company figures from Yahoo Finance's financial-statements feed (fundamentals-timeseries).

Why: the company-statistics call (yfinance `Ticker.info`) is refused with "401 Invalid Crumb" on GitHub's build servers, which left
every calculated fair-value method without inputs. The statements feed needs no key and no cookie. The figures are returned under the
same names `Ticker.info` uses, so the rest of the site reads them unchanged. A figure the feed does not give stays missing.
"""
from datetime import date, datetime, timedelta, timezone
import json
import math
import time
import urllib.request

URL = ('https://query2.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{s}?symbol={s}&type={t}'
       '&period1={a}&period2={b}')
UA = {'User-Agent': 'Mozilla/5.0 (Dashivo SP500 Research)'}
TYPES = ['trailing' + x for x in ('OperatingRevenue', 'OperatingIncome', 'NormalizedEBITDA', 'NetIncomeCommonStockholders',
                                  'FreeCashFlow', 'OperatingCashFlow', 'StockBasedCompensation', 'GrossProfit', 'CashDividendsPaid')]
TYPES += ['quarterly' + x for x in ('TotalDebt', 'CashAndCashEquivalents', 'CashCashEquivalentsAndShortTermInvestments', 'StockholdersEquity',
                                    'OrdinarySharesNumber', 'TotalAssets', 'CurrentAssets', 'CurrentLiabilities', 'Inventory')]
TYPES += ['annual' + x for x in ('OperatingRevenue', 'FreeCashFlow', 'NetIncomeCommonStockholders', 'OrdinarySharesNumber', 'StockBasedCompensation')]
STALE_DAYS = 550          # a figure older than about 18 months is treated as missing


def _finite(x):
    return x if isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x) else None


def parse(payload, today=None):
    """{type name: [(period end, value), …] oldest first}; only US-dollar figures (share counts carry no usable currency)."""
    today = today or date.today()
    out = {}
    for block in ((payload or {}).get('timeseries') or {}).get('result') or []:
        name = ((block.get('meta') or {}).get('type') or [None])[0]
        rows = []
        for row in block.get(name) or []:
            if not row or _finite((row.get('reportedValue') or {}).get('raw')) is None or not row.get('asOfDate'):
                continue
            if 'SharesNumber' not in name and row.get('currencyCode') not in (None, 'USD'):
                continue
            rows.append((row['asOfDate'], float(row['reportedValue']['raw'])))
        rows.sort()
        if rows and (today - date.fromisoformat(rows[-1][0])).days <= STALE_DAYS:
            out[name] = rows
    return out


def fetch(symbol):
    now = int(time.time())
    url = URL.format(s=symbol.replace('.', '-'), t=','.join(TYPES), a=now - 6 * 365 * 86400, b=now + 86400)
    for attempt in (0, 1):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=25) as r:
                return parse(json.loads(r.read()))
        except Exception:
            if not attempt:
                time.sleep(2)
    return {}


def to_info(data, price=None, beta=None, implied_shares=None):
    """The statement figures under `Ticker.info` names, plus the yearly history the 10-year DCF needs."""
    if not data:
        return {}
    last = lambda name: data[name][-1][1] if name in data else None
    div = lambda a, b: a / b if a is not None and b else None
    shares, note = last('quarterlyOrdinarySharesNumber'), None
    # share classes can make the statement count unusable for the traded class (e.g. BRK reports A-share units)
    if implied_shares and shares and not 0.7 <= shares / implied_shares <= 1.3:
        shares, note = implied_shares, 'Share count taken from market value / price: the statement count is for another share class or basis.'
    shares = shares or implied_shares
    revenue, ni = last('trailingOperatingRevenue'), last('trailingNetIncomeCommonStockholders')
    equity, debt = last('quarterlyStockholdersEquity'), last('quarterlyTotalDebt')
    cash = last('quarterlyCashCashEquivalentsAndShortTermInvestments')
    cash = last('quarterlyCashAndCashEquivalents') if cash is None else cash
    ebitda, assets = last('trailingNormalizedEBITDA'), last('quarterlyTotalAssets')
    current, owed, stock = last('quarterlyCurrentAssets'), last('quarterlyCurrentLiabilities'), last('quarterlyInventory')
    paid = last('trailingCashDividendsPaid')
    paid = abs(paid) if paid is not None else None
    eps = div(ni, shares)
    dps = div(paid, shares)
    cap = price * shares if price and shares else None
    yearly = lambda name: [v for _, v in data.get(name, [])][-4:]
    rev_years, ni_years = yearly('annualOperatingRevenue'), yearly('annualNetIncomeCommonStockholders')
    margins, growth_long, growth_basis = _history(data, last('trailingFreeCashFlow'), revenue)
    sbc = last('trailingStockBasedCompensation')
    info = {
        'sharesOutstanding': shares, 'freeCashflow': last('trailingFreeCashFlow'), 'operatingCashflow': last('trailingOperatingCashFlow'),
        'totalRevenue': revenue, 'ebitda': ebitda, 'netIncomeToCommon': ni, 'totalDebt': debt, 'totalCash': cash,
        'operatingMargins': div(last('trailingOperatingIncome'), revenue), 'grossMargins': div(last('trailingGrossProfit'), revenue),
        'profitMargins': div(ni, revenue), 'trailingEps': eps, 'bookValue': div(equity, shares),
        'returnOnEquity': div(ni, equity) if equity and equity > 0 else None, 'returnOnAssets': div(ni, assets),
        'currentRatio': div(current, owed), 'quickRatio': div(current - (stock or 0), owed) if current is not None else None,
        'debtToEquity': debt / equity * 100 if debt is not None and equity and equity > 0 else None,
        'revenueGrowth': rev_years[-1] / rev_years[-2] - 1 if len(rev_years) > 1 and rev_years[-2] > 0 else None,
        'earningsGrowth': ni_years[-1] / ni_years[-2] - 1 if len(ni_years) > 1 and ni_years[-2] > 0 else None,
        'dividendRate': dps, 'payoutRatio': div(paid, ni) if ni and ni > 0 else None, 'dividendYield': div(dps, price),
        'currentPrice': price, 'marketCap': cap, 'beta': beta,
        'priceToSalesTrailing12Months': div(cap, revenue),
        'priceToBook': div(cap, equity) if equity and equity > 0 else None,
        'trailingPE': div(price, eps) if eps and eps > 0 else None,
        'enterpriseToEbitda': (cap + debt - cash) / ebitda if cap and debt is not None and cash is not None and ebitda and ebitda > 0 else None,
        'stockBasedCompensation': last('annualStockBasedCompensation') if sbc is None else sbc,
        'fcfMarginHistory': margins, 'longGrowth': growth_long, 'growthBasis': growth_basis,
        'statementDate': max(rows[-1][0] for rows in data.values()), 'shareNote': note,
    }
    return {k: v for k, v in info.items() if v is not None}


def _history(data, fcf, revenue):
    """(free cash flow margins of the last three financial years and the last 12 months, yearly revenue growth, its basis).

    Growth runs from the oldest published year to the last 12 months. It is also measured per share, and the lower figure is used, so
    growth bought by issuing new shares (common for REITs and after share-paid take-overs) does not count."""
    years = dict(data.get('annualOperatingRevenue', []))
    margins = [v / years[d] for d, v in data.get('annualFreeCashFlow', []) if years.get(d, 0) > 0][-3:]
    if fcf is not None and revenue and revenue > 0:
        margins.append(fcf / revenue)
    rows = data.get('annualOperatingRevenue', [])[-4:]
    if len(rows) < 3 or rows[0][1] <= 0:
        return margins or None, None, None
    (start, first), end = rows[0], rows[-1]
    if revenue and revenue > 0:
        end = (data['trailingOperatingRevenue'][-1][0], revenue)
    span = (date.fromisoformat(end[0]) - date.fromisoformat(start)).days / 365.25
    if span < 1.5 or end[1] <= 0:
        return margins or None, None, None
    growth, basis = (end[1] / first) ** (1 / span) - 1, 'total revenue'
    shares = dict(data.get('annualOrdinarySharesNumber', []))
    counts = [shares.get(d) for d, _ in rows]
    # a jump of more than a third in one year is a split that was not restated, or a merger: then per-share figures are not comparable
    if all(counts) and all(0.75 <= b / a <= 1.34 for a, b in zip(counts, counts[1:])):
        per_year = (date.fromisoformat(rows[-1][0]) - date.fromisoformat(start)).days / 365.25
        per_share = (rows[-1][1] / counts[-1] / (first / counts[0])) ** (1 / per_year) - 1
        if per_share < growth:
            growth, basis = per_share, 'revenue per share'
    return margins or None, round(growth, 5), basis


def betas(history, min_days=150):
    """Beta of every symbol against the S&P 500 from the site's one year of daily closes, with the usual Blume adjustment
    (0.67 × measured + 0.33) that pulls a one-year figure toward 1."""
    series = (history or {}).get('series') or {}
    market = series.get('^GSPC')
    if not market:
        return {}
    def returns(values):
        return [values[i] / values[i - 1] - 1 if values[i] and values[i - 1] else None for i in range(1, len(values))]
    bench = returns(market)
    out = {}
    for sym, values in series.items():
        if sym == '^GSPC':
            continue
        pairs = [(a, b) for a, b in zip(returns(values), bench) if a is not None and b is not None]
        if len(pairs) < min_days:
            continue
        ma, mb = sum(a for a, _ in pairs) / len(pairs), sum(b for _, b in pairs) / len(pairs)
        var = sum((b - mb) ** 2 for _, b in pairs)
        if var:
            out[sym] = round(0.67 * sum((a - ma) * (b - mb) for a, b in pairs) / var + 0.33, 3)
    return out


def risk_free():
    """Latest 10-year US Treasury yield (^TNX) as a fraction and its date; (None, None) when it cannot be read."""
    url = 'https://query2.finance.yahoo.com/v8/finance/chart/%5ETNX?range=7d&interval=1d'
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=20) as r:
            meta = json.loads(r.read())['chart']['result'][0]['meta']
        value = float(meta['regularMarketPrice']) / 100
        if 0.005 < value < 0.15:
            return round(value, 4), datetime.fromtimestamp(meta['regularMarketTime'], timezone.utc).strftime('%Y-%m-%d')
    except Exception:
        pass
    return None, None
