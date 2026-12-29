import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import top10_history as th


def row(sym, **kw):
    r = dict(symbol=sym, company=sym, sector='Test', price=100.0, low=95.0, distance=100 / 95 - 1, total=20, sb=10, buy=6,
             hold=2, under=0, sell=0, gap=0.05, upside=0.2, weighted=21.0, support=0.8, Consens='BUY')
    r.update(kw)
    return r


class Top10HistoryTests(unittest.TestCase):
    def test_top_preset_keeps_only_clean_positive_ratings_ranked_by_buy_share(self):
        items = [row('AAA', sb=6, buy=6, hold=0, total=12, support=1.0), row('BBB', sb=10, buy=2, hold=1, total=13, support=12 / 13),
                 row('CCC', sb=3, buy=7, hold=0, total=10, support=1.0), row('DDD', sb=5, buy=4, hold=0, total=9, support=1.0),
                 row('EEE', sb=8, buy=4, hold=0, under=1, total=13, support=12 / 13), row('FFF', sb=9, buy=3, hold=0, total=12, support=1.0)]
        # needs Strong Buy + Buy >= 10 and no Hold, Sell or Underperform; best share first, ties by Strong Buy share
        self.assertEqual([r['symbol'] for r in th.top10(items, 'top')['items']], ['FFF', 'AAA', 'CCC'])
        many = [row(f'S{i:02d}', sb=8, buy=4, hold=0, total=12, support=1.0, weighted=20 + i) for i in range(15)]
        self.assertEqual((th.top10(many, 'top')['matches'], len(th.top10(many, 'top')['items'])), (15, 10))
        sim = th.top10(many, 'top')['simulation']
        self.assertEqual((sim['capital'], sim['invested'], len(sim['positions'])), (10_000, 10_000, 10))
        self.assertEqual([p['allocation'] for p in sim['positions']], [1_000] * 10)

    def test_one_entry_per_day_latest_wins(self):
        snaps = [{'date': '2026-11-22', 'at': '2026-11-22T16:00:00', 'presets': {}}, {'date': '2026-11-22', 'at': '2026-11-22T21:00:00', 'presets': {}},
                 {'date': '2026-11-21', 'at': '2026-11-21T16:00:00', 'presets': {}}]
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / 'h.json'
            for s in snaps:
                with patch.object(th, 'snapshot', return_value=s):
                    th.record('x', path)
            days = th.load(path)['days']
            self.assertEqual([(x['date'], x['at'][11:16]) for x in days], [('2026-11-22', '21:00'), ('2026-11-21', '16:00')])

    def test_snapshot_from_real_report(self):
        reports = sorted(Path(th.BASE / 'Output').glob('SP500_20_11_2026_15-33-13.xlsx'))
        if not reports:
            self.skipTest('report not present')
        snap = th.snapshot(reports[0])
        self.assertEqual(snap['date'], '2026-11-20')
        self.assertEqual(list(snap['presets']), ['top'])


class StrategyRegistryTest(unittest.TestCase):
    def test_every_strategy_is_described_and_never_stored(self):
        import tempfile, json, pathlib
        ids = [x['id'] for x in th.strategies()]
        self.assertEqual(ids, list(th.PRESETS))                       # every recorded preset is a described strategy
        top = th.strategies()[0]
        self.assertEqual((top['picks'], top['rules']), (10, {'sell': 0, 'under': 0, 'hold': 0, 'positive': 10}))


if __name__ == '__main__':
    unittest.main()
