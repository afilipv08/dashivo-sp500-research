import unittest

import pandas as pd

import macro_calendar
import signal_log
import stock_insights as si


class SignalLogTests(unittest.TestCase):
    history = {'dates': [f'2026-01-{d:02d}' for d in range(1, 31)],
               'series': {'^GSPC': [100 + i for i in range(30)], 'AAA': [10 * (1.02 ** i) for i in range(30)], 'BBB': [10.0] * 30}}

    def test_verdicts_are_collected_from_the_three_pages(self):
        out = signal_log.verdicts({'stocks': {'AAA': {'conclusion': {'decision': 'BUY'}}}}, {'stocks': {'AAA': {'rating': {'category': 'Buy'}}}},
                                  {'stocks': {'BBB': {'category': 'Weak'}}})
        self.assertEqual(out, {'AAA': ['BUY', 'Buy', None], 'BBB': [None, None, 'Weak']})

    def test_entry_is_the_close_after_the_logged_day_and_open_periods_stay_unfrozen(self):
        returns, market = signal_log.outcome(self.history, '2026-01-02', 21)
        self.assertAlmostEqual(returns['AAA'], 1.02 ** 21 - 1)
        self.assertAlmostEqual(market, 123 / 102 - 1)                # entry on 03 January, not on the logged day
        self.assertIsNone(signal_log.outcome(self.history, '2026-01-20', 21))
        self.assertIsNone(signal_log.outcome(self.history, '2025-12-01', 21))   # older than the price history
        log = signal_log.record({}, '2026-01-02', {'AAA': ['BUY', None, None], 'BBB': ['PASS', None, None]}, self.history)
        self.assertEqual(list(log['days'][0]['done']), ['1m'])
        card = signal_log.evaluate(log, None)                        # frozen results survive without the price history
        self.assertEqual(card['periods']['1m']['sources']['signals']['BUY']['beat'], 1.0)
        self.assertEqual(card['periods']['1m']['sources']['signals']['PASS']['beat'], 0.0)
        self.assertEqual(card['today']['signals'], {'BUY': 1, 'PASS': 1})

    def test_the_same_day_is_replaced(self):
        log = signal_log.record({}, '2026-01-02', {'AAA': ['BUY', None, None]}, None)
        log = signal_log.record(log, '2026-01-02', {'AAA': ['WATCH', None, None]}, None)
        self.assertEqual([d['v']['AAA'][0] for d in log['days']], ['WATCH'])


class InsightTests(unittest.TestCase):
    quarters = [(f'{y}-{m:02d}-15', 1.0) for y in range(2020, 2027) for m in (2, 5, 8, 11)]

    def test_pe_uses_only_reported_quarters(self):
        closes = [(f'{y}-{m:02d}', 40.0) for y in range(2021, 2027) for m in range(1, 13)]
        out = si.valuation_history(self.quarters, closes, price=60.0, today='2026-12-08')
        self.assertEqual((out['now'], out['median'], out['n'], out['below']), (15.0, 10.0, 60, 1.0))
        self.assertIsNone(si.ttm(self.quarters[:3], '2026-12-08'))
        self.assertIsNone(si.ttm([('2020-02-15', 1), ('2022-02-15', 1), ('2024-02-15', 1), ('2026-02-15', 1)], '2026-03-01'))

    def test_dividends_by_full_year_and_last_twelve_months(self):
        paid = [('2025-03-01', 1.0), ('2025-12-20', 1.0), ('2026-03-01', 2.0)]
        out = si.dividend_summary(paid, 100.0, today='2026-12-08')
        self.assertEqual((out['years']['2025'], out['last12'], out['yield']), (2.0, 3.0, 0.03))
        self.assertIsNone(si.dividend_summary([], 100.0))

    def test_reports_split_into_past_and_next(self):
        frame = pd.DataFrame({'EPS Estimate': [2.9, 2.0], 'Reported EPS': [float('nan'), 2.1], 'Surprise(%)': [float('nan'), 5.0]},
                             index=['2027-01-28', '2026-11-02'])
        self.assertEqual(si.reports(frame, today='2026-12-08'), ([['2026-11-02', 2.0, 2.1, 5.0]], '2027-01-28'))


class CalendarTests(unittest.TestCase):
    def test_official_dates(self):
        events = macro_calendar.events()
        by = {(e['date'], e['key']) for e in events}
        self.assertTrue({('2026-12-09', 'fed'), ('2026-12-10', 'cpi'), ('2027-01-08', 'jobs'), ('2026-12-23', 'gdp')} <= by)
        self.assertEqual(sum(e['key'] == 'cpi' for e in events), 24)
        self.assertEqual(sum(e['key'] == 'fed' for e in events), 16)


if __name__ == '__main__':
    unittest.main()
