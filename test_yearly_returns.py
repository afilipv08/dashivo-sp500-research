import unittest
from datetime import date

import yearly_returns as yr


def day(y, m, d=1):
    return (date(y, m, d) - date(1970, 1, 1)).days


class YearlyReturnsTest(unittest.TestCase):
    def test_returns_use_last_close_of_each_year(self):
        series = {'d': [day(2024, 6), day(2024, 12), day(2025, 6), day(2025, 12), day(2026, 1), day(2026, 3)], 'c': [90, 100, 120, 150, 160, 165]}
        got = yr.stock_returns(series, [2026, 2025, 2024])
        self.assertEqual(got, {'2026': 0.1, '2025': 0.5})   # 2024 has no close for 2023: left out, not estimated

    def test_build_lists_six_years_and_skips_stocks_without_data(self):
        chart = {'monthly': {'d': [day(2025, 12), day(2026, 5)], 'c': [10, 12]}}
        out = yr.build({'AAA': chart, 'BBB': {}, 'CCC': None}, today=date(2026, 7, 1))
        self.assertEqual(out['years'], [2026, 2025, 2024, 2023, 2022, 2021])
        self.assertEqual(out['stocks'], {'AAA': {'2026': 0.2}})

    def test_bad_values_are_ignored(self):
        self.assertEqual(yr.stock_returns({'d': [day(2025, 12), day(2026, 5)], 'c': [None, 5]}, [2026]), {})
