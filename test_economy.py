import unittest

import economy


class EconomyTests(unittest.TestCase):
    def test_positions_ignore_aggregates_and_debt_falls_back_to_history(self):
        meta = lambda i, region='Europe': {'id': i, 'iso2Code': i[:2], 'name': i, 'region': {'value': region}}
        countries = [meta('ROU'), meta('DEU'), meta('USA', 'North America'), meta('WLD', 'Aggregates')]
        row = lambda iso, year, value: {'countryiso3code': iso, 'date': str(year), 'value': value}
        gdp = [row('WLD', 2025, 900), row('USA', 2025, 300), row('DEU', 2025, 200), row('ROU', 2025, 100), row('ROU', 2024, 90)]
        data = economy.compile_data(countries, {'gdp': gdp, 'perCapita': [], 'growth': []},
                                    {'ROU': {'2025': 60.4}}, {'ROU': {'2024': 52.0, '2025': 1.0}}, [2024, 2025])
        rou = data['countries']['ROU']
        self.assertEqual((rou['world'], rou['europe']), ([1, 3], [1, 2]))
        self.assertEqual((rou['debt'], rou['debtSource']), ([52.0, 60.4], ['hist', 'weo']))
        self.assertEqual(data['worldCount'], [1, 3])
        self.assertEqual(rou['perCapita'], [None, None])

    def test_sixty_completed_years(self):
        from datetime import datetime
        years = economy.years_covered(datetime(2026, 12, 8))
        self.assertEqual((years[0], years[-1], len(years)), (1966, 2025, 60))


if __name__ == '__main__':
    unittest.main()
