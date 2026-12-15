import unittest

import numpy as np
import pandas as pd

import crypto_fear_greed as cf


def daily(values, start='2020-01-01'):
    return pd.Series(values, index=pd.date_range(start, periods=len(values), freq='D'), dtype=float)


class ParseTests(unittest.TestCase):
    def test_parse_keeps_good_rows_sorted_and_drops_bad_ones(self):
        rows = [{'value': '40', 'timestamp': '1577923200'}, {'value': 'x', 'timestamp': '1577836800'}, {'value': '150', 'timestamp': '1578009600'},
                {'value': '20', 'timestamp': '1577836800'}, {'timestamp': '5'}]
        s = cf.parse_index(rows)
        self.assertEqual([d.strftime('%Y-%m-%d') for d in s.index], ['2020-01-01', '2020-01-02'])
        self.assertEqual(list(s.values), [20.0, 40.0])
        with self.assertRaises(ValueError):
            cf.parse_index([])


class ComputeTests(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(1)
        n = 900
        self.btc = daily(100 * np.exp(np.cumsum(rng.normal(0.001, 0.03, n))))
        self.index = daily(np.clip(50 + 30 * np.sin(np.arange(n) / 25) + rng.normal(0, 5, n), 0, 100), start='2020-01-31')

    def test_payload_shape_and_current_band(self):
        out = cf.compute(self.index, self.btc)
        self.assertEqual(out['schema'], cf.SCHEMA)
        self.assertEqual(out['current']['category'], cf.fg.category(self.index.iloc[-1]))
        self.assertEqual(sum(out['sample']['counts'].values()), len(self.index))
        self.assertEqual(len(out['series']['fg']), len(out['series']['btc']))
        self.assertGreaterEqual(out['current']['streak'], 1)
        for key in ('xfear', 'fear', 'neutral', 'greed', 'xgreed'):
            self.assertIn('30', out['sample']['groups'][key])
        self.assertIn('90', out['sample']['simulator']['fear'])

    def test_no_look_ahead_entry_is_the_next_close(self):
        # a rising price and a signal on day 0: entry is day 1, so the 7-day return is close[8] / close[1] - 1
        btc = daily(np.arange(100.0, 200.0))
        index = daily([10.0] + [50.0] * 99, start='2020-01-01')
        trades = cf.fg.forward_windows(btc, [index.index[0]], 7)
        self.assertAlmostEqual(trades[0]['ret'], btc.iloc[8] / btc.iloc[1] - 1)


if __name__ == '__main__':
    unittest.main()
