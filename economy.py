"""Economy section: yearly indicators of the European countries over the last 60 years.

    python economy.py        # writes Output/economy.json

World Bank (World Development Indicators): nominal GDP in US$, GDP per capita in US$, real GDP growth.
IMF: general government gross debt in % of GDP (World Economic Outlook), older years from the IMF Historical Public Debt
database. World and Europe positions are calculated here from the nominal GDP of every country the World Bank reports
for that year (so early years rank fewer countries). Missing years stay empty; forecasts are left out.
"""
from datetime import datetime, timezone
import json
import math
from pathlib import Path

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / 'Output' / 'economy.json'
SCHEMA = 1
YEARS = 60
EUROPE = ('ALB AND AUT BEL BGR BIH BLR CHE CYP CZE DEU DNK ESP EST FIN FRA GBR GRC HRV HUN IRL ISL ITA LIE LTU LUX LVA '
          'MCO MDA MKD MLT MNE NLD NOR POL PRT ROU RUS SMR SRB SVK SVN SWE TUR UKR XKX').split()
WB = 'https://api.worldbank.org/v2/'
INDICATORS = {'gdp': 'NY.GDP.MKTP.CD', 'perCapita': 'NY.GDP.PCAP.CD', 'growth': 'NY.GDP.MKTP.KD.ZG'}
IMF = 'https://www.imf.org/external/datamapper/api/v1/'
IMF_CODES = {'XKX': 'UVK'}   # Kosovo has a different code at the IMF


def _get(url):
    import requests
    response = requests.get(url, timeout=120)
    response.raise_for_status()
    return response.json()


def _num(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def years_covered(today=None):
    last = (today or datetime.now(timezone.utc)).year - 1     # the running year has no annual figure yet
    return list(range(last - YEARS + 1, last + 1))


def compile_data(countries, wb, weo, historical, years):
    """countries: World Bank metadata; wb: {key: observations}; weo/historical: {iso3: {year: % of GDP}}."""
    real = {c['id']: c for c in countries if (c.get('region') or {}).get('value') != 'Aggregates'}
    table = {}
    for key, observations in wb.items():
        for row in observations:
            iso, value = row.get('countryiso3code'), _num(row.get('value'))
            if iso in real and value is not None:
                table.setdefault(key, {}).setdefault(iso, {})[int(row['date'])] = value

    gdp = table.get('gdp', {})
    world_rank, europe_rank, world_n, europe_n = {}, {}, [], []
    for year in years:
        order = sorted((iso for iso in gdp if year in gdp[iso]), key=lambda i: -gdp[i][year])
        in_europe = [iso for iso in order if iso in EUROPE]
        for ranks, ordered in ((world_rank, order), (europe_rank, in_europe)):
            for place, iso in enumerate(ordered, 1):
                ranks.setdefault(iso, {})[year] = place
        world_n.append(len(order) or None)
        europe_n.append(len(in_europe) or None)

    out = {}
    for iso in EUROPE:
        if iso not in real or iso not in gdp:
            continue
        code = IMF_CODES.get(iso, iso)
        debt, debt_source = [], []
        for year in years:
            value, source = _num((weo.get(code) or {}).get(str(year))), 'weo'
            if value is None:
                value, source = _num((historical.get(code) or {}).get(str(year))), 'hist'
            debt.append(None if value is None else round(value, 1))
            debt_source.append(None if value is None else source)
        pick = lambda series, digits: [None if y not in series.get(iso, {}) else round(series[iso][y], digits) for y in years]
        out[iso] = {'name': real[iso]['name'], 'iso2': real[iso]['iso2Code'],
                    'gdp': pick(gdp, 0), 'world': [world_rank.get(iso, {}).get(y) for y in years],
                    'europe': [europe_rank.get(iso, {}).get(y) for y in years],
                    'perCapita': pick(table.get('perCapita', {}), 0), 'growth': pick(table.get('growth', {}), 2),
                    'debt': debt, 'debtSource': debt_source}
    return {'schema': SCHEMA, 'years': years, 'worldCount': world_n, 'europeCount': europe_n, 'countries': out}


def build():
    years = years_covered()
    countries = _get(WB + 'country?format=json&per_page=400')[1]
    wb = {key: _get(f'{WB}country/all/indicator/{code}?format=json&date={years[0]}:{years[-1]}&per_page=20000')[1]
          for key, code in INDICATORS.items()}
    weo = _get(IMF + 'GGXWDG_NGDP')['values']['GGXWDG_NGDP']
    historical = _get(IMF + 'd')['values']['d']
    data = compile_data(countries, wb, weo, historical, years)
    if len(data['countries']) < 35:
        raise RuntimeError(f"Only {len(data['countries'])} European countries came back; keeping the previous file.")
    data['at'] = datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')
    return data


if __name__ == '__main__':
    data = build()
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    print(f"{OUTPUT}: {len(data['countries'])} countries, {data['years'][0]}-{data['years'][-1]}")
