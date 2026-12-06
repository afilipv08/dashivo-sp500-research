import json
import math
import unittest

import numpy as np
import pandas as pd

import fear_greed as fg


def prices(values, start='2020-01-01'):
    return pd.Series(values, index=pd.bdate_range(start, periods=len(values)), dtype=float)


class CategoryTests(unittest.TestCase):
    def test_cnn_bands_on_rounded_values(self):
        cases = {0: 'xfear', 24: 'xfear', 24.4: 'xfear', 24.5: 'fear', 44: 'fear', 44.6: 'neutral', 45: 'neutral', 55: 'neutral',
                 55.5: 'greed', 75: 'greed', 75.4: 'greed', 76: 'xgreed', 100: 'xgreed'}
        for value, key in cases.items():
            self.assertEqual(fg.category(value), key, value)
        self.assertIsNone(fg.category(float('nan')))
        self.assertIsNone(fg.category(None))

    def test_vix_buckets(self):
        self.assertEqual(fg.vix_bucket(12), 'v1')
        self.assertEqual(fg.vix_bucket(15), 'v2')
        self.assertEqual(fg.vix_bucket(29.99), 'v4')
        self.assertEqual(fg.vix_bucket(80), 'v5')

    def test_parse_drops_bad_rows_and_duplicates(self):
        text = 'Date,Fear Greed,Rating\n2021-01-04,40,fear\n2021-01-05,x,fear\n2021-01-04,41,fear\n2021-01-06,150,greed\n2021-01-07,60.5,greed\n'
        s = fg.parse_fear_greed(text)
        self.assertEqual(list(s.values), [41.0, 60.5])
        with self.assertRaises(ValueError):
            fg.parse_fear_greed('Date,Fear Greed\n')


class WindowTests(unittest.TestCase):
    def test_entry_is_the_next_close_and_exit_the_first_close_after_the_horizon(self):
        p = prices(np.arange(100, 140, dtype=float))           # weekdays from Wed 2020-01-01
        signal_day = p.index[0]
        w = fg.forward_windows(p, [signal_day], 7)[0]
        self.assertEqual(w['e'], 1)                              # never the signal day's own close (no look-ahead)
        self.assertGreaterEqual((p.index[w['x']] - p.index[w['e']]).days, 7)
        self.assertLess((p.index[w['x'] - 1] - p.index[w['e']]).days, 7)
        self.assertAlmostEqual(w['ret'], p.iloc[w['x']] / p.iloc[w['e']] - 1)
        self.assertEqual(w['mdd'], 0.0)                         # a rising series never draws down

    def test_incomplete_windows_are_dropped(self):
        p = prices([100.0] * 10)
        self.assertIsNone(fg.forward_windows(p, [p.index[-1]], 7)[0])     # no next close
        self.assertIsNone(fg.forward_windows(p, [p.index[5]], 30)[0])     # exit beyond the data

    def test_drawdown_while_held(self):
        p = prices([100, 100, 120, 90, 110, 115, 118, 119, 121, 125])
        w = fg.forward_windows(p, [p.index[0]], 7)[0]
        self.assertAlmostEqual(w['mdd'], 90 / 120 - 1)

    def test_non_overlapping_waits_for_the_exit(self):
        trades = [{'e': 0, 'x': 5}, {'e': 2, 'x': 7}, {'e': 5, 'x': 9}, {'e': 6, 'x': 12}, {'e': 9, 'x': 14}]
        self.assertEqual([t['e'] for t in fg.non_overlapping(trades)], [0, 5, 9])

    def test_summary_and_wilson(self):
        trades = [{'ret': r, 'mdd': -0.01, 'date': '2020-01-0%d' % (i + 1)} for i, r in enumerate([0.1, -0.05, 0.02, 0.03])]
        s = fg.summarize(trades)
        self.assertEqual((s['n'], s['wins']), (4, 3))
        self.assertAlmostEqual(s['winRate'], .75)
        self.assertAlmostEqual(s['median'], 0.025)
        self.assertAlmostEqual(s['max'], 0.1)
        self.assertAlmostEqual(s['min'], -0.05)
        lo, hi = fg.wilson(3, 4)
        self.assertLess(lo, .75)
        self.assertGreater(hi, .75)
        self.assertEqual(fg.summarize([]), {'n': 0})


class ScoreTests(unittest.TestCase):
    base = {'all': {'n': 1000, 'winRate': .6, 'median': .01, 'std': .04, 'avgMdd': -.03}}

    def test_same_as_any_day_scores_50(self):
        same = {'independent': {'n': 100, 'winRate': .6, 'median': .01, 'avgMdd': -.03}}
        self.assertEqual(fg.horizon_score(same, self.base)['score'], 50.0)

    def test_better_history_scores_higher_and_small_samples_shrink(self):
        good = {'independent': {'n': 100, 'winRate': .7, 'median': .03, 'avgMdd': -.02}}
        small = {'independent': {'n': 5, 'winRate': .7, 'median': .03, 'avgMdd': -.02}}
        big, little = fg.horizon_score(good, self.base), fg.horizon_score(small, self.base)
        self.assertGreater(big['score'], 70)
        self.assertEqual(big['raw'], little['raw'])
        self.assertLess(little['score'], big['score'])
        self.assertIsNone(fg.horizon_score({'independent': {'n': 2, 'winRate': 1, 'median': .1, 'avgMdd': 0}}, self.base))

    def test_reward_risk(self):
        self.assertAlmostEqual(fg.reward_risk({'n': 10, 'winRate': .6, 'avgGain': .05, 'avgLoss': -.025}), .6 * .05 / (.4 * .025), places=3)
        self.assertEqual(fg.reward_risk({'n': 3, 'winRate': 1, 'avgGain': .05, 'avgLoss': None}), 'inf')


class ComputeTests(unittest.TestCase):
    def test_payload_on_synthetic_series_is_complete_and_json_safe(self):
        rng = np.random.default_rng(7)
        days = pd.bdate_range('2010-01-04', '2023-12-29')
        spx = pd.Series(1000 * np.exp(np.cumsum(rng.normal(.0003, .01, len(days)))), index=days)
        vix = pd.Series(np.clip(18 + np.cumsum(rng.normal(0, .5, len(days))) * .1, 9, 80), index=days)
        f = pd.Series(np.clip(50 + np.cumsum(rng.normal(0, 3, len(days[days >= '2011-01-03']))), 0, 100), index=days[days >= '2011-01-03'])
        data = fg.clean(fg.compute(f, spx, vix))
        json.dumps(data, allow_nan=False)
        self.assertEqual(data['current']['category'], fg.category(f.iloc[-1]))
        for sample in ('full', 'cnn'):
            s = data['samples'][sample]
            self.assertEqual(set(s['groups']), {c[0] for c in fg.CATEGORIES})
            for k, g in s['groups'].items():
                for hz in map(str, fg.HORIZONS):
                    ind, allv = g[hz]['independent'], g[hz]['all']
                    self.assertLessEqual(ind['n'], allv['n'])
                    self.assertLessEqual(ind['n'], allv['n'])
            total = sum(s['groups'][k]['30']['all']['n'] for k in s['groups'])
            self.assertEqual(total, s['baseline']['30']['all']['n'])      # every completed day lands in exactly one band
            for o in s['opportunity'].values():
                self.assertTrue(o['score'] is None or 0 <= o['score'] <= 100)
        self.assertEqual(data['samples']['cnn']['period']['from'] >= fg.CNN_ERA, True)
        self.assertEqual(len(data["series"]["gaps"]), len(data["series"]["fg"]))


class ReconstructionTests(unittest.TestCase):
    def setUp(self):
        rng = np.random.default_rng(3)
        self.days = pd.bdate_range('1990-01-01', '2000-12-29')
        self.spx = pd.Series(300 * np.exp(np.cumsum(rng.normal(.0003, .011, len(self.days)))), index=self.days)
        self.vix = pd.Series(np.clip(18 + np.cumsum(rng.normal(0, .6, len(self.days))) * .2, 9, 80), index=self.days)
        self.tnx = pd.Series(np.clip(6 + np.cumsum(rng.normal(0, .03, len(self.days))), 1, 12), index=self.days)
        self.volume = pd.Series(rng.uniform(1e8, 3e8, len(self.days)), index=self.days)
        self.credit = pd.Series(np.clip(1 + np.cumsum(rng.normal(0, .01, len(self.days))), .3, 4), index=self.days)

    def test_no_look_ahead_future_data_never_changes_past_values(self):
        full = fg.reconstruct(fg.components(self.spx, self.vix, self.volume, self.tnx, self.credit))
        cut = self.days[1800]
        past = lambda x: x[x.index <= cut]
        short = fg.reconstruct(fg.components(past(self.spx), past(self.vix), past(self.volume), past(self.tnx), past(self.credit)))
        pd.testing.assert_series_equal(full[full.index <= cut], short, check_names=False)

    def test_components_are_0_to_100_and_need_three(self):
        comps = fg.components(self.spx, self.vix, self.volume, self.tnx, self.credit)
        self.assertEqual(set(comps.columns), {'momentum', 'strength', 'volatility', 'breadth', 'safehaven', 'junk', 'options'})
        vals = comps.stack()
        self.assertGreaterEqual(vals.min(), 0)
        self.assertLessEqual(vals.max(), 100)
        rec = fg.reconstruct(comps)
        self.assertTrue((comps.loc[rec.index].notna().sum(axis=1) >= fg.MIN_COMPONENTS).all())
        only_price = fg.components(self.spx)
        self.assertEqual(set(only_price.columns), {'momentum', 'strength', 'volatility'})

    def test_monthly_credit_is_used_only_after_its_month(self):
        m = pd.Series([2.0, 3.0], index=pd.to_datetime(['1980-01-01', '1980-02-01']))
        a = pd.Series([1.0, 1.0], index=m.index)
        spread = fg.credit_spread(m, a)
        self.assertEqual(list(spread.index), list(pd.to_datetime(['1980-02-01', '1980-03-01'])))   # January's average from 1 February
        d = pd.Series([5.0, 5.5], index=pd.to_datetime(['1980-02-15', '1980-02-18']))
        both = fg.credit_spread(m, a, d, d * 0 + 1)
        self.assertEqual(both.index[0], pd.Timestamp('1980-02-01'))
        self.assertEqual(both.loc['1980-02-18'], 4.5)
        self.assertNotIn(pd.Timestamp('1980-03-01'), both.index)

    def test_monthly_credit_fills_every_trading_day(self):
        months = pd.date_range('1985-01-01', '1990-12-01', freq='MS')
        rng = np.random.default_rng(1)
        credit = fg.credit_spread(pd.Series(rng.uniform(1, 2, len(months)), index=months), pd.Series(np.zeros(len(months)), index=months))
        days = pd.bdate_range('1985-01-01', '1990-12-31')
        spx = pd.Series(np.linspace(100, 200, len(days)), index=days)
        junk = fg.components(spx, credit=credit)['junk']
        first = junk.first_valid_index()
        self.assertLess(first, pd.Timestamp('1987-01-01'))
        self.assertEqual(int(junk[junk.index >= first].isna().sum()), 0)

    def test_validation_against_itself_is_perfect(self):
        s = pd.Series(np.linspace(5, 95, 200), index=pd.bdate_range('2021-03-01', periods=200))
        v = fg.validate(s, s)
        self.assertEqual(v['full']['corr'], 1.0)
        self.assertEqual(v['full']['sameBand'], 1.0)
        self.assertEqual(v['full']['mae'], 0.0)

    def test_parse_fred(self):
        s = fg.parse_fred('observation_date,DBAA\n1986-01-02,11.2\n1986-01-03,.\n1986-01-06,11.1\n')
        self.assertEqual(list(s.values), [11.2, 11.1])


if __name__ == '__main__':
    unittest.main()
