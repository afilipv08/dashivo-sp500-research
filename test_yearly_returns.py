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

    def test_build_goes_back_to_1990_and_skips_stocks_without_data(self):
        chart = {'monthly': {'d': [day(2025, 12), day(2026, 5)], 'c': [10, 12]}}
        out = yr.build({'AAA': chart, 'BBB': {}, 'CCC': None}, today=date(2026, 7, 1))
        self.assertEqual(out['years'][:3], [2026, 2025, 2024])
        self.assertEqual(out['years'][-1], 1990)
        self.assertEqual(len(out['years']), 37)
        self.assertEqual(out['stocks'], {'AAA': {'2026': 0.2}})

    def test_bad_values_are_ignored(self):
        self.assertEqual(yr.stock_returns({'d': [day(2025, 12), day(2026, 5)], 'c': [None, 5]}, [2026]), {})
    def test_months_use_the_previous_month_and_skip_gaps(self):
        series = {'d': [day(2025, 12), day(2026, 1), day(2026, 2), day(2026, 4)], 'c': [100, 110, 99, 198]}
        row = yr.stock_months(series, [2026])['2026']
        self.assertEqual(row[0], 0.1)          # Jan against Dec of the year before
        self.assertEqual(row[1], -0.1)
        self.assertIsNone(row[2])              # March has no close
        self.assertIsNone(row[3])              # April: no March close to compare with
        self.assertEqual(len(row), 12)

    def test_build_carries_months_for_years_with_a_return(self):
        chart = {'monthly': {'d': [day(2025, 12), day(2026, 1), day(2026, 5)], 'c': [10, 11, 12]}}
        out = yr.build({'AAA': chart}, today=date(2026, 7, 1))
        self.assertEqual(list(out['months']['AAA']), ['2026'])
        self.assertEqual(out['months']['AAA']['2026'][0], 0.1)


