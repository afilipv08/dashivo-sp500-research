import unittest

import pandas as pd

import global_stocks as g


class GlobalStocksTests(unittest.TestCase):
    def test_list_is_ranked_by_market_cap_and_keeps_missing_price_empty(self):
        text = '"Rank","Name","Symbol","marketcap","price (USD)","country"\n"2","B","BBB","10","","Romania"\n"1","A","AAA","20","5","Japan"\n"3","C","CCC","0","1","Japan"\n'
        rows = g.parse_list(text)
        self.assertEqual([(r['rank'], r['symbol'], r['price']) for r in rows], [(1, 'AAA', 5.0), (2, 'BBB', None)])

    def test_moves_use_the_close_at_the_start_of_each_period(self):
        days = pd.bdate_range('2024-01-01', '2026-12-07')
        closes = pd.Series(100.0, index=days)
        closes.iloc[-1] = 110.0
        closes.iloc[-2] = 105.0
        out = g.moves(closes, now='2026-12-08')
        self.assertEqual(out['today'], round(110 / 105 - 1, 4))
        self.assertEqual((out['m1'], out['y1'], out['ytd'], out['y2']), (0.1, 0.1, 0.1, 0.1))
        self.assertIsNone(out['y3'])          # the history starts less than 3 years ago
        self.assertIsNone(out['y5'])

    def test_a_listing_that_stopped_trading_shows_no_moves(self):
        closes = pd.Series([1.0, 2.0], index=pd.to_datetime(['2026-01-05', '2026-01-06']))
        self.assertEqual(set(g.moves(closes, now='2026-12-08').values()), {None})

    def test_history_before_a_unit_break_is_ignored(self):
        closes = pd.Series(5000.0, index=pd.bdate_range('2024-01-01', '2026-12-07'))
        closes[closes.index >= '2026-06-01'] = 50.0
        out = g.moves(closes, now='2026-12-08')
        self.assertEqual((out['m1'], out['y1'], out['ytd']), (0.0, None, None))

    def test_a_throttled_chunk_is_asked_again_after_waiting(self):
        closes = pd.Series([1.0, 2.0], index=pd.to_datetime(['2026-01-05', '2026-01-06']))
        answers, waits = [{}, {'AAA': closes, 'BBB': closes}], []
        found = g.collect(['AAA', 'BBB'], fetch=lambda s: answers.pop(0), log=lambda *_: None, sleep=waits.append)
        self.assertEqual(sorted(found), ['AAA', 'BBB'])
        self.assertEqual(waits[0], g.BACKOFF[0])


if __name__ == '__main__':
    unittest.main()
