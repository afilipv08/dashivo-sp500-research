"""Economy section: yearly indicators of every country over the last 60 years, grouped by continent.

    python economy.py        # writes Output/economy.json

World Bank (World Development Indicators): GDP, per capita, growth, prices, jobs, population, trade, investment, structure.
IMF: government gross debt and budget balance in % of GDP (World Economic Outlook); older debt from the IMF Historical
Public Debt database. World and continent positions are calculated here from the nominal GDP of every country the World
Bank reports for that year (so early years rank fewer countries). Missing years stay empty; forecasts are left out.
"""
from datetime import datetime, timezone
import json
import math
from pathlib import Path

BASE = Path(__file__).resolve().parent
OUTPUT = BASE / 'Output' / 'economy.json'
SCHEMA = 2
YEARS = 60
WB = 'https://api.worldbank.org/v2/'
# key: (World Bank code, decimals)
INDICATORS = {'gdp': ('NY.GDP.MKTP.CD', 0), 'perCapita': ('NY.GDP.PCAP.CD', 0), 'ppp': ('NY.GDP.PCAP.PP.CD', 0),
              'growth': ('NY.GDP.MKTP.KD.ZG', 2), 'inflation': ('FP.CPI.TOTL.ZG', 2), 'unemployment': ('SL.UEM.TOTL.ZS', 2),
              'population': ('SP.POP.TOTL', 0), 'exports': ('NE.EXP.GNFS.ZS', 1), 'imports': ('NE.IMP.GNFS.ZS', 1),
              'investment': ('NE.GDI.TOTL.ZS', 1), 'fdi': ('BX.KLT.DINV.WD.GD.ZS', 2), 'account': ('BN.CAB.XOKA.GD.ZS', 2),
              'agriculture': ('NV.AGR.TOTL.ZS', 1), 'industry': ('NV.IND.TOTL.ZS', 1), 'services': ('NV.SRV.TOTL.ZS', 1)}
IMF = 'https://www.imf.org/external/datamapper/api/v1/'
IMF_CODES = {'XKX': 'UVK', 'PSE': 'WBG'}   # codes that differ at the IMF
CONTINENTS = ('eu', 'as', 'na', 'sa', 'af', 'oc')
# The World Bank groups countries by region, not by continent: these lists split its regions.
EUROPE = set(('ALB AND AUT BEL BGR BIH BLR CHE CHI CYP CZE DEU DNK ESP EST FIN FRA FRO GBR GIB GRC HRV HUN IMN IRL ISL '
              'ITA LIE LTU LUX LVA MCO MDA MKD MLT MNE NLD NOR POL PRT ROU RUS SMR SRB SVK SVN SWE TUR UKR XKX').split())
SOUTH_AMERICA = set('ARG BOL BRA CHL COL ECU GUY PER PRY SUR URY VEN'.split())
OCEANIA = set('ASM AUS FJI FSM GUM KIR MHL MNP NCL NRU NZL PLW PNG PYF SLB TON TUV VUT WSM'.split())
AFRICA_NORTH = set('DJI DZA EGY LBY MAR TUN'.split())


def continent(iso, region):
    if iso == 'GRL':
        return 'na'
    if iso in EUROPE:
        return 'eu'
    if iso in OCEANIA:
        return 'oc'
    if iso in SOUTH_AMERICA:
        return 'sa'
    if iso in AFRICA_NORTH or 'Sub-Saharan' in region:
        return 'af'
    if 'Latin America' in region or 'North America' in region:
        return 'na'
    return 'as'


def _get(url):
    import requests
    response = requests.get(url, timeout=180)
    response.raise_for_status()
    return response.json()


def _num(value):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return value if math.isfinite(value) else None


def _round(value, digits):
    return None if value is None else (round(value) if digits == 0 else round(value, digits))


def years_covered(today=None):
    last = (today or datetime.now(timezone.utc)).year - 1     # the running year has no annual figure yet
    return list(range(last - YEARS + 1, last + 1))


def compile_data(countries, wb, weo, historical, balance, years):
    """countries: World Bank metadata; wb: {key: observations}; weo/historical/balance: {iso3: {year: % of GDP}}."""
    real = {c['id']: c for c in countries if (c.get('region') or {}).get('value') != 'Aggregates'}
    table = {}
    for key, observations in wb.items():
        for row in observations:
            iso, value = row.get('countryiso3code'), _num(row.get('value'))
            if iso in real and value is not None:
                table.setdefault(key, {}).setdefault(iso, {})[int(row['date'])] = value

    where = {iso: continent(iso, real[iso]['region']['value']) for iso in real}
    gdp = table.get('gdp', {})
    world_rank, local_rank, world_n = {}, {}, []
    local_n = {c: [] for c in CONTINENTS}
    for year in years:
        order = sorted((iso for iso in gdp if year in gdp[iso]), key=lambda i: -gdp[i][year])
        for place, iso in enumerate(order, 1):
            world_rank.setdefault(iso, {})[year] = place
        world_n.append(len(order))
        for code in CONTINENTS:
            members = [iso for iso in order if where[iso] == code]
            for place, iso in enumerate(members, 1):
                local_rank.setdefault(iso, {})[year] = place
            local_n[code].append(len(members))

    out = {}
    for iso in sorted(gdp):
        code = IMF_CODES.get(iso, iso)
        entry = {'name': real[iso]['name'], 'iso2': real[iso]['iso2Code'], 'continent': where[iso],
                 'world': [world_rank.get(iso, {}).get(y) for y in years], 'rank': [local_rank.get(iso, {}).get(y) for y in years]}
        for key in wb:
            digits = INDICATORS[key][1]
            series = [_round(table.get(key, {}).get(iso, {}).get(y), digits) for y in years]
            if any(v is not None for v in series):
                entry[key] = series
        debt, old = [], []
        for index, year in enumerate(years):
            value = _num((weo.get(code) or {}).get(str(year)))
            if value is None:
                value = _num((historical.get(code) or {}).get(str(year)))
                if value is not None:
                    old.append(index)
            debt.append(_round(value, 1))
        if any(v is not None for v in debt):
            entry['debt'], entry['debtOld'] = debt, old
        deficit = [_round(_num((balance.get(code) or {}).get(str(y))), 1) for y in years]
        if any(v is not None for v in deficit):
            entry['balance'] = deficit
        out[iso] = entry
    return {'schema': SCHEMA, 'years': years, 'worldCount': world_n, 'continentCount': local_n, 'countries': out}


def build():
    years = years_covered()
    countries = _get(WB + 'country?format=json&per_page=400')[1]
    wb = {key: _get(f'{WB}country/all/indicator/{code}?format=json&date={years[0]}:{years[-1]}&per_page=20000')[1]
          for key, (code, _) in INDICATORS.items()}
    imf = lambda code: _get(IMF + code)['values'][code]
    data = compile_data(countries, wb, imf('GGXWDG_NGDP'), imf('d'), imf('GGXCNL_NGDP'), years)
    if len(data['countries']) < 180:
        raise RuntimeError(f"Only {len(data['countries'])} countries came back; keeping the previous file.")
    data['at'] = datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')
    return data


if __name__ == '__main__':
    data = build()
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'), allow_nan=False), encoding='utf-8')
    print(f"{OUTPUT}: {len(data['countries'])} countries, {data['years'][0]}-{data['years'][-1]}")
