import unittest

import economy


def meta(iso, region='Europe & Central Asia'):
    return {'id': iso, 'iso2Code': iso[:2], 'name': iso, 'region': {'value': region}}


def row(iso, year, value):
    return {'countryiso3code': iso, 'date': str(year), 'value': value}


class EconomyTests(unittest.TestCase):
    def test_positions_ignore_aggregates_and_debt_falls_back_to_history(self):
        countries = [meta('ROU'), meta('DEU'), meta('USA', 'North America'), meta('WLD', 'Aggregates')]
        gdp = [row('WLD', 2025, 900), row('USA', 2025, 300), row('DEU', 2025, 200), row('ROU', 2025, 100), row('ROU', 2024, 90)]
        data = economy.compile_data(countries, {'gdp': gdp, 'growth': []}, {'ROU': {'2025': 60.4}},
                                    {'ROU': {'2024': 52.0, '2025': 1.0}}, {'ROU': {'2025': -8.4}}, [2024, 2025])
        rou = data['countries']['ROU']
        self.assertEqual((rou['world'], rou['rank']), ([1, 3], [1, 2]))
        self.assertEqual((rou['debt'], rou['debtOld'], rou['balance']), ([52.0, 60.4], [0], [None, -8.4]))
        self.assertEqual((data['worldCount'], data['continentCount']['eu'], data['continentCount']['na']), ([1, 3], [1, 2], [0, 1]))
        self.assertNotIn('growth', rou)          # a series with no figure at all is not stored
        self.assertNotIn('WLD', data['countries'])

    def test_world_bank_regions_are_split_into_continents(self):
        cases = {('BRA', 'Latin America & Caribbean'): 'sa', ('MEX', 'Latin America & Caribbean'): 'na', ('EGY', 'Middle East & North Africa'): 'af',
                 ('SAU', 'Middle East & North Africa'): 'as', ('AUS', 'East Asia & Pacific'): 'oc', ('JPN', 'East Asia & Pacific'): 'as',
                 ('NGA', 'Sub-Saharan Africa'): 'af', ('KAZ', 'Europe & Central Asia'): 'as', ('TUR', 'Europe & Central Asia'): 'eu'}
        for (iso, region), expected in cases.items():
            self.assertEqual(economy.continent(iso, region), expected, iso)

    def test_sixty_completed_years(self):
        from datetime import datetime
        years = economy.years_covered(datetime(2026, 12, 8))
        self.assertEqual((years[0], years[-1], len(years)), (1966, 2025, 60))


if __name__ == '__main__':
    unittest.main()
