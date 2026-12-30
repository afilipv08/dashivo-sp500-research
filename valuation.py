"""Fair value per share for every stock: twelve calculated methods, five external sources and the analysts' mean target (shown, not counted), each with the formula, the inputs,
whether data was missing, and whether the method suits the company's industry.

The 10-year DCF (three scenarios) uses the current 10-year Treasury yield, each stock's beta and its own cash-flow history.

Calculated methods use Yahoo Finance company statistics and financial statements (kept in data/fundamentals.json as `raw`) and the sector medians of the
same file. External sources: Equity Rank and Zyberno (from the valuation snapshot), Slate Finch and SweetValueLab (public
datasets, fetched here), Fair Value Calculator (an image badge, shown by the page). Nothing is estimated when an input is
missing: the cell says which input is missing instead.
"""
from datetime import datetime
import json
import math
import urllib.request

SCHEMA = 4
RISK_FREE = 0.045          # 10-year US Treasury, rounded; an assumption shown with every result
EQUITY_PREMIUM = 0.05      # expected market return above the risk-free rate; an assumption
TERMINAL_GROWTH = 0.025
TAX_RATE = 0.21            # US federal corporate rate, used for the earnings power value
YEARS = 5
LONG_YEARS = 10
# share prices or published figures that no longer match: the reason is shown and the methods built on those figures are not counted
SPECIAL = {'FLEX': ('2027-01-04', 'Flex spins off Axiom on 4 January 2027: the published financial figures still include Axiom, so they no longer match the share price.')}
SLATE_URL = 'https://www.slatefinch.app/api/v1/index.json'
SWEET_URL = 'https://sweetvaluelab.com/datasets/stocks.json'
UA = {'User-Agent': 'Dashivo SP500 Research (https://github.com/afilipv08/dashivo-sp500-research)'}

# how well each method fits a GICS sector: 'good', 'limited' or 'poor', with the reason shown to the user
FIT = {
    'dcf10': {'Financials': ('poor', 'Free cash flow is not meaningful for banks and insurers: lending and deposits are their operations.'),
              'REIT': ('poor', 'For REITs the published cash flow leaves out property purchases, so this model overstates them; they are valued on funds from operations (FFO).')},
    'dcf': {'Financials': ('poor', 'Free cash flow is not meaningful for banks and insurers: lending and deposits are their operations.'),
            'REIT': ('limited', 'REITs are valued on funds from operations (FFO); free cash flow understates them.')},
    'graham': {'Information Technology': ('poor', 'Asset-light companies have little book value, so the Graham Number undervalues them.'),
               'Communication Services': ('poor', 'Asset-light companies have little book value, so the Graham Number undervalues them.'),
               'Health Care': ('limited', 'Much of the value is in research and patents that the book value does not show.'),
               'Consumer Discretionary': ('limited', 'Brands and growth are not in the book value.')},
    'ddm': {'Information Technology': ('limited', 'Dividends are a small part of what this industry returns to shareholders.'),
            'Communication Services': ('limited', 'Dividends are a small part of what this industry returns to shareholders.'),
            'Consumer Discretionary': ('limited', 'Dividends are a small part of what this industry returns to shareholders.'),
            'Health Care': ('limited', 'Dividends are a small part of what this industry returns to shareholders.')},
    'epv': {'Financials': ('poor', 'Operating profit and debt are not separable for banks and insurers.'),
            'REIT': ('limited', 'Property revaluations and FFO matter more than operating profit.')},
    'lynch': {'Utilities': ('poor', 'Regulated, slow-growing companies: a growth-based multiple does not fit.'),
              'REIT': ('limited', 'Growth in earnings per share is distorted by depreciation for REITs.'),
              'Financials': ('limited', 'Earnings growth swings with credit cycles.')},
    'pe': {'REIT': ('limited', 'Depreciation makes REIT earnings understate their cash profits; P/FFO is the usual multiple.')},
    'evEbitda': {'Financials': ('poor', 'EBITDA and enterprise value are not meaningful for banks and insurers.'),
                 'REIT': ('limited', 'Works for REITs only with property-level debt in mind.')},
    'ps': {'Financials': ('poor', 'Revenue is not a clean measure for banks and insurers (interest and premiums).'),
           'REIT': ('limited', 'Rental income per share ignores property costs and debt.'),
           'Energy': ('limited', 'Sales swing with commodity prices, so a sales multiple moves with the cycle.')},
    'pb': {'Information Technology': ('poor', 'Asset-light companies have little book value, so a book multiple undervalues them.'),
           'Communication Services': ('poor', 'Asset-light companies have little book value, so a book multiple undervalues them.'),
           'Health Care': ('limited', 'Research and patents are not in the book value.'),
           'Consumer Discretionary': ('limited', 'Brands are not in the book value.')},
    'fcfm': {'Financials': ('poor', 'Free cash flow is not meaningful for banks and insurers.'),
             'REIT': ('limited', 'REITs are valued on funds from operations; free cash flow understates them.')},
    'residual': {'Information Technology': ('poor', 'Book value says little about asset-light companies.'),
                 'Communication Services': ('poor', 'Book value says little about asset-light companies.'),
                 'Health Care': ('limited', 'Book value misses research and patents.')},
}
GOOD_FOR = {'ddm': {'Utilities', 'Consumer Staples', 'Financials', 'REIT'}, 'residual': {'Financials'}, 'graham': {'Industrials', 'Materials', 'Utilities', 'Financials', 'Energy', 'Consumer Staples'}}
METHODS = [('dcf10', 'DCF 10 years (3 scenarios)'), ('dcf', 'Discounted cash flow'), ('graham', 'Graham Number'), ('ddm', 'Dividend discount (Gordon)'), ('epv', 'Earnings power value'),
           ('lynch', 'Peter Lynch fair value'), ('pe', 'Peer P/E multiple'), ('evEbitda', 'Peer EV/EBITDA multiple'), ('residual', 'Residual income (justified P/B)'),
           ('ps', 'Peer P/S multiple'), ('pb', 'Peer P/B multiple'), ('fcfm', 'Peer free cash flow yield')]
SOURCES = [('equityRank', 'Equity Rank'), ('zyberno', 'Zyberno'), ('slate', 'Slate Finch'), ('sweet', 'SweetValueLab'), ('fvc', 'Fair Value Calculator'), ('analysts', 'Analyst target')]
REFERENCE = {'analysts'}   # shown next to the others but never part of the reliable value: a 12-month price target is a forecast, not a fair value


def _n(x):
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def _r(x, d=2):
    return round(x, d) if x is not None and math.isfinite(x) else None


def group_of(sector, industry):
    """REITs are judged apart from the rest of Real Estate (brokers and services such as CBRE are not REITs)."""
    return 'REIT' if 'REIT' in str(industry or '') else sector


def fit_of(method, sector):
    """How well a method suits the sector: an explicit entry first, then 'limited' outside the sectors a method was designed for."""
    if method in FIT and sector in FIT[method]:
        return FIT[method][sector]
    if method in ('graham', 'residual') and sector not in GOOD_FOR[method]:
        return ('limited', 'Usable here, but the method was designed for ' + ', '.join(sorted(GOOD_FOR[method])).lower() + ' companies.')
    return ('good', None)


def discount_rate(beta):
    """CAPM: risk-free + beta × equity premium, held between 7% and 13% so an odd beta cannot dominate."""
    b = beta if beta is not None and 0 < beta < 4 else 1.0
    return min(0.13, max(0.07, RISK_FREE + b * EQUITY_PREMIUM)), b


def _median(values):
    v = sorted(values)
    return None if not v else (v[len(v) // 2] if len(v) % 2 else (v[len(v) // 2 - 1] + v[len(v) // 2]) / 2)


def _ten_year(base, growth, rate):
    """Value per share: ten years of free cash flow whose growth fades from `growth` to the long-term rate, plus a terminal value."""
    cash, pv = base, 0.0
    for year in range(1, LONG_YEARS + 1):
        cash *= 1 + growth + (TERMINAL_GROWTH - growth) * (year - 1) / (LONG_YEARS - 1)
        pv += cash / (1 + rate) ** year
    terminal = cash * (1 + TERMINAL_GROWTH) / (rate - TERMINAL_GROWTH) / (1 + rate) ** LONG_YEARS
    return pv + terminal, terminal / (pv + terminal)


def _implied_growth(base, rate, price):
    """Reverse DCF: the starting growth at which the model gives today's price (None outside -20%…+40% a year)."""
    lo, hi = -0.20, 0.40
    if not price or not _ten_year(base, lo, rate)[0] <= price <= _ten_year(base, hi, rate)[0]:
        return None
    for _ in range(50):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if _ten_year(base, mid, rate)[0] < price else (lo, mid)
    return mid


def dcf_ten_years(raw, sector, price, risk_free=None):
    """Three-scenario DCF on free cash flow to shareholders (interest already paid, so net debt is not subtracted again).
    Stock-based pay is deducted as a real cost. Nothing is guessed: without cash flow or a revenue history there is no value."""
    n = lambda k: _n(raw.get(k))
    shares, revenue, growth_seen, beta = n('sharesOutstanding'), n('revenue'), n('longGrowth'), n('beta')
    sbc = n('stockBasedCompensation')
    margins = [v for v in (_n(x) for x in raw.get('fcfMarginHistory') or []) if v is not None]
    if not shares or not revenue or len(margins) < 3:
        return _result('dcf10', sector, status='missing', reason='At least three periods of free cash flow and revenue, and the share count, are needed.')
    if growth_seen is None:
        return _result('dcf10', sector, status='missing', reason='At least three years of revenue are needed to measure growth.')
    margin = _median(margins)
    base = margin * revenue - (sbc or 0.0)
    if base <= 0:
        return _result('dcf10', sector, status='na', reason='Free cash flow after stock-based pay is not positive, so there is nothing to discount.',
                       inputs={'fcfMargin': _r(margin, 4), 'revenue': revenue, 'stockBasedCompensation': sbc or 0.0})
    growth = min(0.15, max(0.0, growth_seen))
    beta_used = min(2.0, max(0.6, beta)) if beta is not None else 1.0
    rf = risk_free or RISK_FREE
    rate = min(0.13, max(0.07, rf + beta_used * EQUITY_PREMIUM))      # the same bounds as the other methods
    per = base / shares
    value, share_tv = _ten_year(per, growth, rate)
    low = _ten_year(per, growth * 0.5, rate + 0.01)[0]
    high = _ten_year(per, min(0.20, growth * 1.5), rate - 0.01)[0]
    out = _result('dcf10', sector, value,
                  formula='10 years of cash per share (growth moving to 2.5%) + terminal value, discounted at 10-year yield + beta × 5%',
                  inputs={'fcfMargin': _r(margin, 4), 'revenue': revenue, 'stockBasedCompensation': sbc or 0.0, 'shares': shares,
                          'fcfPerShare': _r(per, 3), 'measuredGrowth': _r(growth_seen, 4), 'impliedGrowth': _r(_implied_growth(per, rate, price), 4),
                          'terminalShare': _r(share_tv, 4)},
                  assumptions={'growth': _r(growth, 4), 'riskFree': _r(rf, 4), 'beta': _r(beta_used), 'discountRate': _r(rate, 4),
                               'terminalGrowth': TERMINAL_GROWTH, 'years': LONG_YEARS})
    out.update(low=_r(low), high=_r(high), asOf=raw.get('statementDate'))
    if price and price > _ten_year(per, 0.40, rate)[0]:
        out['note'] = "Today's price would need starting growth above 40% a year."
    elif beta is None:
        out['note'] = 'Beta could not be measured, so 1.0 is used.'
    elif not risk_free:
        out['note'] = 'The current Treasury yield could not be read, so 4.5% is used.'
    elif raw.get('shareNote'):
        out['note'] = raw['shareNote']
    return out


def _result(key, sector, value=None, status='ok', reason=None, formula=None, inputs=None, assumptions=None):
    fit, fit_reason = fit_of(key, sector)
    return {'key': key, 'value': _r(value), 'status': status, 'reason': reason, 'fit': fit, 'fitReason': fit_reason,
            'formula': formula, 'inputs': inputs or {}, 'assumptions': assumptions or {}}


def methods_for(raw, sector, medians, price, risk_free=None):
    """The twelve calculated methods for one company. raw = Yahoo statistics; medians = sector medians from fundamentals.json."""
    g = lambda k: _n(raw.get(k))
    shares, eps, feps, bvps = g('sharesOutstanding'), g('trailingEps'), g('forwardEps'), g('bookValue')
    fcf, ebitda, revenue, opm = g('freeCashflow'), g('ebitda'), g('revenue') or g('totalRevenue'), g('operatingMargins')
    debt, cash, roe, div = g('totalDebt') or 0.0, g('totalCash') or 0.0, g('returnOnEquity'), g('dividendRate')
    r, beta = discount_rate(g('beta'))
    growth_raw = g('earningsGrowth') if g('earningsGrowth') is not None else g('revenueGrowth')
    out = [dcf_ten_years(raw, sector, price, risk_free)]
    # 1. discounted cash flow: five years of growth on free cash flow per share, then a terminal value
    if fcf is None or not shares:
        out.append(_result('dcf', sector, status='missing', reason='Free cash flow or share count is missing.'))
    elif fcf <= 0:
        out.append(_result('dcf', sector, status='na', reason='Free cash flow is negative, so a cash-flow valuation has nothing to discount.', inputs={'freeCashFlow': fcf}))
    else:
        rev_g = g('revenueGrowth')
        gr = min(0.12, max(0.0, rev_g if rev_g is not None else 0.05))
        per_share = fcf / shares
        pv = sum(per_share * (1 + gr) ** t / (1 + r) ** t for t in range(1, YEARS + 1))
        tv = per_share * (1 + gr) ** YEARS * (1 + TERMINAL_GROWTH) / (r - TERMINAL_GROWTH) / (1 + r) ** YEARS
        out.append(_result('dcf', sector, pv + tv, formula='Σ FCF/share × (1+g)^t / (1+r)^t for 5 years + terminal value FCF₅ × (1+gₜ) / (r − gₜ), discounted',
                           inputs={'freeCashFlow': fcf, 'shares': shares, 'fcfPerShare': _r(per_share, 3)},
                           assumptions={'growth': _r(gr, 4), 'discountRate': _r(r, 4), 'terminalGrowth': TERMINAL_GROWTH, 'years': YEARS, 'beta': _r(beta)}))
    # 2. Graham Number
    if eps is None or bvps is None:
        out.append(_result('graham', sector, status='missing', reason='Earnings per share or book value per share is missing.'))
    elif eps <= 0 or bvps <= 0:
        out.append(_result('graham', sector, status='na', reason='Earnings or book value is negative; the Graham Number needs both positive.', inputs={'eps': eps, 'bookValuePerShare': bvps}))
    else:
        out.append(_result('graham', sector, math.sqrt(22.5 * eps * bvps), formula='√(22.5 × EPS × book value per share)', inputs={'eps': eps, 'bookValuePerShare': bvps},
                           assumptions={'multiplier': 22.5}))
    # 3. dividend discount (Gordon growth)
    if div is None or div <= 0:
        res = _result('ddm', sector, status='na', reason='The company pays no dividend, so a dividend model does not apply.')
        out.append(res)
    else:
        dg = min(TERMINAL_GROWTH + 0.01, max(0.0, growth_raw if growth_raw is not None else TERMINAL_GROWTH))
        if r <= dg:
            out.append(_result('ddm', sector, status='na', reason='Expected dividend growth is not below the required return.'))
        else:
            res = _result('ddm', sector, div * (1 + dg) / (r - dg), formula='Next dividend D₀ × (1+g) / (r − g)', inputs={'annualDividend': div, 'payoutRatio': g('payoutRatio')},
                          assumptions={'dividendGrowth': _r(dg, 4), 'requiredReturn': _r(r, 4), 'beta': _r(beta)})
            payout = g('payoutRatio')
            if payout is not None and payout < 0.2 and res['fit'] == 'good':
                res['fit'], res['fitReason'] = 'limited', 'The dividend is a small share of earnings (payout below 20%), so it says little about the value.'
            out.append(res)
    # 4. earnings power value (Greenwald): today's after-tax operating profit as a perpetuity, no growth
    if opm is None or revenue is None or not shares:
        out.append(_result('epv', sector, status='missing', reason='Operating margin, revenue or share count is missing.'))
    elif opm <= 0:
        out.append(_result('epv', sector, status='na', reason='Operating profit is negative; there are no earnings to capitalize.'))
    else:
        nopat = opm * revenue * (1 - TAX_RATE)
        out.append(_result('epv', sector, (nopat / r + cash - debt) / shares, formula='(operating profit × (1 − tax) / r + cash − debt) / shares',
                           inputs={'operatingProfit': _r(opm * revenue, 0), 'cash': cash, 'debt': debt, 'shares': shares},
                           assumptions={'taxRate': TAX_RATE, 'discountRate': _r(r, 4), 'growth': 0}))
    # 5. Peter Lynch fair value: P/E equal to growth plus dividend yield
    fg = (feps / eps - 1) if feps is not None and eps and eps > 0 else growth_raw
    if eps is None or fg is None:
        out.append(_result('lynch', sector, status='missing', reason='Earnings per share or an earnings growth rate is missing.'))
    elif eps <= 0 or fg <= 0:
        out.append(_result('lynch', sector, status='na', reason='Earnings or expected earnings growth is not positive; the method needs growth.'))
    else:
        dy = (div / price) if div and price else 0.0
        fair_pe = min(25.0, max(5.0, fg * 100)) + dy * 100
        out.append(_result('lynch', sector, eps * fair_pe, formula='EPS × (growth % + dividend yield %), growth held between 5 and 25',
                           inputs={'eps': eps, 'growth': _r(fg, 4), 'dividendYield': _r(dy, 4)}, assumptions={'fairPE': _r(fair_pe, 1)}))
    # 6. sector P/E multiple on forward earnings
    mpe = _n((medians or {}).get('forwardPE'))
    if feps is None or mpe is None:
        out.append(_result('pe', sector, status='missing', reason='Forward EPS or the peer median P/E is missing.'))
    elif feps <= 0:
        out.append(_result('pe', sector, status='na', reason='Expected earnings are negative; a P/E multiple does not apply.'))
    else:
        out.append(_result('pe', sector, feps * mpe, formula='Forward EPS × peer median forward P/E', inputs={'forwardEps': feps, 'peerMedianPE': mpe}))
    # 7. sector EV/EBITDA multiple
    mev = _n((medians or {}).get('evToEbitda'))
    if ebitda is None or mev is None or not shares:
        out.append(_result('evEbitda', sector, status='missing', reason='EBITDA, share count or the peer median EV/EBITDA is missing.'))
    elif ebitda <= 0:
        out.append(_result('evEbitda', sector, status='na', reason='EBITDA is negative; an EBITDA multiple does not apply.'))
    else:
        out.append(_result('evEbitda', sector, (ebitda * mev - debt + cash) / shares, formula='(EBITDA × peer median EV/EBITDA − debt + cash) / shares',
                           inputs={'ebitda': ebitda, 'peerMedianEvEbitda': mev, 'debt': debt, 'cash': cash, 'shares': shares}))
    # 8. residual income: justified price/book = (ROE − g) / (r − g)
    rg = TERMINAL_GROWTH
    if bvps is None or roe is None:
        out.append(_result('residual', sector, status='missing', reason='Book value per share or return on equity is missing.'))
    elif bvps <= 0 or roe <= 0:
        out.append(_result('residual', sector, status='na', reason='Book value or return on equity is not positive.'))
    else:
        out.append(_result('residual', sector, bvps * (roe - rg) / (r - rg), formula='Book value per share × (ROE − g) / (r − g)',
                           inputs={'bookValuePerShare': bvps, 'roe': _r(roe, 4)}, assumptions={'growth': rg, 'requiredReturn': _r(r, 4)}))
    # 9. peer price/sales multiple on revenue per share
    mps = _n((medians or {}).get('priceToSales'))
    if revenue is None or mps is None or not shares:
        out.append(_result('ps', sector, status='missing', reason='Revenue, share count or the peer median P/S is missing.'))
    elif revenue <= 0:
        out.append(_result('ps', sector, status='na', reason='Revenue is not positive.'))
    else:
        out.append(_result('ps', sector, revenue / shares * mps, formula='Revenue per share × peer median price/sales', inputs={'revenuePerShare': _r(revenue / shares, 3), 'peerMedianPS': mps}))
    # 10. peer price/book multiple on book value per share
    mpb = _n((medians or {}).get('priceToBook'))
    if bvps is None or mpb is None:
        out.append(_result('pb', sector, status='missing', reason='Book value per share or the peer median P/B is missing.'))
    elif bvps <= 0:
        out.append(_result('pb', sector, status='na', reason='Book value is not positive; a book multiple does not apply.'))
    else:
        out.append(_result('pb', sector, bvps * mpb, formula='Book value per share × peer median price/book', inputs={'bookValuePerShare': bvps, 'peerMedianPB': mpb}))
    # 11. free cash flow yield: free cash flow per share divided by the peer median free cash flow yield
    mfy = _n((medians or {}).get('fcfYield'))
    if fcf is None or mfy is None or not shares:
        out.append(_result('fcfm', sector, status='missing', reason='Free cash flow, share count or the peer median free cash flow yield is missing.'))
    elif fcf <= 0 or mfy <= 0:
        out.append(_result('fcfm', sector, status='na', reason='Free cash flow is negative, so a cash-yield valuation does not apply.', inputs={'freeCashFlow': fcf}))
    else:
        out.append(_result('fcfm', sector, fcf / shares / mfy, formula='Free cash flow per share / peer median free cash flow yield', inputs={'fcfPerShare': _r(fcf / shares, 3), 'peerMedianYield': mfy}))
    for m in out:
        if m['status'] == 'ok' and (m['value'] is None or m['value'] <= 0):
            m.update(status='na', value=None, reason='The calculation gives no positive value for this company.')
    return out


def _fetch(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
        return json.loads(r.read())


def external_sources(fetch=_fetch):
    """Slate Finch and SweetValueLab per-share values by ticker; a failing source is simply absent."""
    out = {'slate': {'rows': {}, 'status': 'unavailable'}, 'sweet': {'rows': {}, 'status': 'unavailable'}}
    try:
        d = fetch(SLATE_URL)
        fields = d['fields']
        idx = {k: fields.index(k) for k in ('symbol', 'fair_value', 'range_low', 'range_high', 'close_date')}
        out['slate'] = {'status': 'available', 'asOf': d.get('as_of'), 'notice': d.get('notice'),
                        'rows': {row[idx['symbol']]: {'value': _n(row[idx['fair_value']]), 'low': _n(row[idx['range_low']]), 'high': _n(row[idx['range_high']])} for row in d['rows']}}
    except Exception:
        pass
    try:
        d = fetch(SWEET_URL)
        out['sweet'] = {'status': 'available', 'asOf': d.get('asOf'),
                        'rows': {x['symbol']: {'value': _n(x.get('fairValue')), 'low': _n(x.get('modelLow')), 'high': _n(x.get('modelHigh')), 'profile': x.get('profile'),
                                               'quality': x.get('quality'), 'valuedBy': x.get('valuedBy_kind')} for x in d['data'] if x.get('symbol')}}
    except Exception:
        pass
    return out


def _ext(name, sector, item, status_text, value=None, low=None, high=None, as_of=None, note=None):
    if value is None or value <= 0:
        return {'key': name, 'value': None, 'status': 'missing', 'reason': status_text}
    return {'key': name, 'value': _r(value), 'status': 'ok', 'low': _r(low), 'high': _r(high), 'asOf': as_of, 'note': note}


def _wquantile(items, q):
    """items = [(value, weight)] sorted by value; the value where the cumulative weight reaches q of the total."""
    total = sum(w for _, w in items)
    acc = 0.0
    for v, w in items:
        acc += w
        if acc >= q * total - 1e-12:
            return v
    return items[-1][0]


def _estimates(stock):
    """Per-share estimates that count: calculated methods that fit the industry, and every external source with a value."""
    est = {m['key']: m['value'] for m in stock['methods'] if m['status'] == 'ok' and m['fit'] != 'poor' and not m.get('superseded')}
    est.update({x['key']: x['value'] for x in stock['sources'] if x['status'] == 'ok' and x['key'] not in REFERENCE})
    return est


def reliability(stocks):
    """How much each method or source can be trusted, measured on the whole universe: the typical gap (in log terms) between its value
    and the median of every other estimate of the same stock. A source that keeps agreeing with the rest gets a high weight; one that is
    systematically far off (floor-style methods such as no-growth earnings power or Graham) gets a low one."""
    gaps = {}
    for s in stocks.values():
        est = _estimates(s)
        if len(est) < 4:
            continue
        for k, v in est.items():
            others = sorted(x for kk, x in est.items() if kk != k)
            m = others[len(others) // 2] if len(others) % 2 else (others[len(others) // 2 - 1] + others[len(others) // 2]) / 2
            gaps.setdefault(k, []).append(abs(math.log(v / m)))
    out = {}
    for k, g in gaps.items():
        if len(g) < 30:
            continue
        g.sort()
        dev = g[len(g) // 2]
        out[k] = {'deviation': round(dev, 3), 'coverage': len(g), 'weight': round(1 / max(dev, 0.15) ** 2, 2)}
    return out


def reliable_value(est, rel):
    """Weighted median of the estimates after dropping outliers (more than 2.5x above or 60% below the weighted median).
    Returns (value, low, high, used keys, dropped keys, confidence); low/high are the weighted quartiles."""
    default = sorted(r['weight'] for r in rel.values())
    default = default[len(default) // 2] if default else 1.0
    items = sorted((v, (rel.get(k) or {}).get('weight', default), k) for k, v in est.items())
    if not items:
        return None, None, None, [], [], 'none'
    for _ in range(3):
        m = _wquantile([(v, w) for v, w, _ in items], 0.5)
        keep = [it for it in items if 0.4 <= it[0] / m <= 2.5]
        if len(keep) == len(items) or len(keep) < 2:
            break
        items = keep
    pairs = [(v, w) for v, w, _ in items]
    value, lo, hi = _wquantile(pairs, 0.5), _wquantile(pairs, 0.25), _wquantile(pairs, 0.75)
    used = [k for _, _, k in items]
    dropped = [k for k in est if k not in used]
    spread = hi / lo if lo else 99
    conf = 'high' if len(used) >= 4 and spread <= 1.4 else 'medium' if len(used) >= 3 and spread <= 2.0 else 'low'
    return value, lo, hi, used, dropped, conf


def build(fund, intrinsic, prices=None, fetch=_fetch, targets=None, risk_free=None, risk_free_date=None, today=None):
    """fund = data/fundamentals.json payload, intrinsic = data/intrinsic_values.json payload, prices = {symbol: live price}."""
    prices = prices or {}
    targets = targets or {}
    ext = external_sources(fetch)
    isrc = (intrinsic or {}).get('sources') or {}
    stocks = {}
    # peer multiples by group (REITs apart); a group with fewer than five companies uses the whole universe
    groups = {}
    for f in (fund or {}).get('stocks', {}).values():
        groups.setdefault(group_of(f.get('sector'), f.get('industry')), []).append(f.get('metrics') or {})
    def med(rows, key):
        vals = sorted(v for v in (r.get(key) for r in rows) if isinstance(v, (int, float)) and v > 0)
        return vals[len(vals) // 2] if len(vals) >= 5 else None
    everyone = [m for rows in groups.values() for m in rows]
    KEYS = ('forwardPE', 'evToEbitda', 'priceToSales', 'priceToBook', 'fcfYield')
    peer_medians = {'_all': {k: med(everyone, k) for k in KEYS}}
    for name, rows in groups.items():
        peer_medians[name] = {k: med(rows, k) or peer_medians['_all'][k] for k in KEYS}
    for sym, f in (fund or {}).get('stocks', {}).items():
        raw, sector = f.get('raw') or {}, f.get('sector')
        group = group_of(sector, f.get('industry'))
        price = _n(prices.get(sym)) or _n(raw.get('currentPrice'))
        methods = methods_for(raw, group, peer_medians.get(group) or peer_medians['_all'], price, risk_free)
        by = {m['key']: m for m in methods}
        if by['dcf10']['status'] == 'ok' and by['dcf']['status'] == 'ok':
            by['dcf']['superseded'] = True      # the same idea is counted once, through the longer model
        special = SPECIAL.get(sym)
        # only until the company publishes statements dated after the event
        if special and (today or datetime.now().date().isoformat()) >= special[0] and str(raw.get('statementDate') or '') < special[0]:
            for m in methods:
                m.update(fit='poor', fitReason=special[1])
        er, zy = (isrc.get('equityRank') or {}).get('rows', {}).get(sym) or {}, (isrc.get('zyberno') or {}).get('rows', {}).get(sym) or {}
        sl, sw = ext['slate']['rows'].get(sym) or {}, ext['sweet']['rows'].get(sym) or {}
        sources = [
            _ext('equityRank', sector, er, er.get('reason') or 'Not covered by Equity Rank.', er.get('value'), as_of=(er.get('asOf') or '')[:10],
                 note=(f"{int(er['modelsAbove'])} of {int(er['modelsTotal'])} models above the price" if er.get('modelsTotal') else None)),
            _ext('zyberno', sector, zy, zy.get('reason') or 'Not covered by Zyberno.', zy.get('value'), as_of=zy.get('asOf'), note='approximate per share: company value / implied shares'),
            _ext('slate', sector, sl, 'Slate Finch withholds a value for this company or does not cover it.', sl.get('value'), sl.get('low'), sl.get('high'), ext['slate'].get('asOf')),
            _ext('sweet', sector, sw, 'Not covered by SweetValueLab.', sw.get('value'), sw.get('low'), sw.get('high'), ext['sweet'].get('asOf'),
                 note=('valued with its ' + sw['profile'] + ' model') if sw.get('profile') and sw.get('profile') != 'general' else None),
        ]
        tg = _n(targets.get(sym))
        sources.append(_ext('analysts', sector, {}, 'No analyst price target.', tg, as_of=None, note='mean 12-month price target of Wall Street analysts; a forecast, not counted in the reliable value'))
        usable = [m['value'] for m in methods if m['status'] == 'ok' and m['fit'] != 'poor' and not m.get('superseded')] + [s['value'] for s in sources if s['status'] == 'ok' and s['key'] not in REFERENCE]
        usable.sort()
        n = len(usable)
        median = None if not n else (usable[n // 2] if n % 2 else (usable[n // 2 - 1] + usable[n // 2]) / 2)
        stocks[sym] = {'sector': sector, 'group': group, 'industry': f.get('industry'), 'peers': peer_medians.get(group), 'price': _r(price), 'methods': methods, 'sources': sources,
                       'median': _r(median), 'count': n, 'low': _r(usable[0]) if n else None, 'high': _r(usable[-1]) if n else None,
                       'upside': _r(median / price - 1, 4) if median and price else None}
    rel = reliability(stocks)
    for sym, st in stocks.items():
        est = _estimates(st)
        value, lo, hi, used, dropped, conf = reliable_value(est, rel)
        price = st.get('price')
        st['simpleMedian'] = st.get('median')
        if value is not None:
            st.update(median=_r(value), count=len(used), used=used, dropped=dropped, confidence=conf, rangeLow=_r(lo), rangeHigh=_r(hi),
                      low=_r(min(est[k] for k in used)), high=_r(max(est[k] for k in used)), upside=_r(value / price - 1, 4) if price else None)
    return {'schema': SCHEMA, 'at': datetime.now().astimezone().isoformat(timespec='seconds'), 'reliability': rel,
            'assumptions': {'riskFreeNow': risk_free, 'riskFreeDate': risk_free_date, 'riskFree': RISK_FREE, 'equityPremium': EQUITY_PREMIUM, 'terminalGrowth': TERMINAL_GROWTH, 'taxRate': TAX_RATE, 'years': YEARS},
            'methods': [{'key': k, 'label': l} for k, l in METHODS], 'sources': [{'key': k, 'label': l} for k, l in SOURCES],
            'external': {k: {'status': v['status'], 'asOf': v.get('asOf'), 'notice': v.get('notice')} for k, v in ext.items()}, 'stocks': stocks}
