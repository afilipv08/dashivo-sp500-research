import unittest
from datetime import datetime, timedelta, timezone

import pandas as pd

import price_charts


def frame(index, closes):
    cols = pd.MultiIndex.from_product([['AAA', 'BRK-B'], ['Open', 'High', 'Low', 'Close', 'Volume']])
    data = []
    for c in closes:
        data.append([c, c, c, c, 1, c * 2, c * 2, c * 2, float('nan') if c == closes[0] else c * 2, 1])
    return pd.DataFrame(data, index=index, columns=cols)


class PriceChartsTest(unittest.TestCase):
    def fetch(self, tickers, period, interval):
        self.calls.append((tuple(tickers), period, interval))
        if interval == '5m':
            idx = pd.DatetimeIndex([datetime(2026, 11, 27, 14, 30, tzinfo=timezone.utc) + timedelta(minutes=5 * i) for i in range(3)])
        else:
            idx = pd.DatetimeIndex([datetime(2026, 11, 24 + i) for i in range(3)])
        return frame(idx, [10.0, 11.0, 12.5])

    def setUp(self):
        self.calls = []

    def test_series_formats(self):
        out = price_charts.download(['AAA', 'BRK.B'], 'intraday', self.fetch)
        self.assertEqual(out['AAA']['c'], [10.0, 11.0, 12.5])
        self.assertEqual(out['AAA']['t'][1] - out['AAA']['t'][0], 300)
        self.assertEqual(out['BRK.B']['c'], [22.0, 25.0])        # NaN dropped; dotted symbol mapped to Yahoo's dash
        daily = price_charts.download(['AAA'], 'daily', self.fetch)['AAA']
        self.assertEqual(daily['d'][0], int(datetime(2026, 11, 24, tzinfo=timezone.utc).timestamp() // 86400))

    def test_build_reuses_fresh_daily_and_refetches_intraday(self):
        fresh = {'at': price_charts.now(), 'd': [1], 'c': [5.0]}
        old = {'AAA': {'daily': fresh, 'monthly': fresh}, 'BRK.B': {}}
        out = price_charts.build(['AAA', 'BRK.B'], previous=old.get, fetch=self.fetch)
        self.assertEqual(out['AAA']['daily'], fresh)
        self.assertEqual(out['AAA']['intraday']['c'][-1], 12.5)
        kinds = {(c[2], c[0]) for c in self.calls}
        self.assertIn(('5m', ('AAA', 'BRK-B')), kinds)
        self.assertIn(('1d', ('BRK-B',)), kinds)                 # only the stale stock is downloaded again

    def test_failed_download_keeps_previous_series(self):
        old_intraday = {'at': '2020-01-01T00:00:00+00:00', 't': [1], 'c': [3.0]}
        out = price_charts.build(['AAA'], previous={'AAA': {'intraday': old_intraday}}.get,
                                 fetch=lambda *a: (_ for _ in ()).throw(RuntimeError('rate limited')))
        self.assertEqual(out['AAA']['intraday'], old_intraday)

    def test_chart_rejects_bad_symbols(self):
        with self.assertRaises(ValueError):
            price_charts.chart('../etc', fetch=self.fetch)
        self.assertEqual(price_charts.chart('aaa', fetch=self.fetch)['symbol'], 'AAA')


if __name__ == '__main__':
    unittest.main()
