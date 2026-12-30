from datetime import date
import unittest

import yahoo_statements as ys


def block(name, *rows):
    return {'meta': {'type': [name]}, name: [{'asOfDate': d, 'currencyCode': c, 'reportedValue': {'raw': v}} for d, v, c in rows]}


class StatementTests(unittest.TestCase):
    def test_parse_orders_rows_and_drops_old_or_foreign_figures(self):
        payload = {'timeseries': {'result': [
            block('trailingFreeCashFlow', ('2026-09-30', 80, 'USD'), ('2025-06-30', 70, 'USD')),
            block('quarterlyTotalDebt', ('2022-01-31', 5, 'USD')),
            block('annualOperatingRevenue', ('2025-12-31', 9, 'EUR'))]}}
        out = ys.parse(payload, today=date(2026, 12, 30))
        self.assertEqual(out, {'trailingFreeCashFlow': [('2025-06-30', 70.0), ('2026-09-30', 80.0)]})
        self.assertEqual(ys.parse(None), {})

    def test_figures_are_named_like_company_statistics(self):
        day = '2026-09-30'
        data = {'trailingOperatingRevenue': [(day, 1000.0)], 'trailingNetIncomeCommonStockholders': [(day, 100.0)],
                'quarterlyOrdinarySharesNumber': [(day, 10.0)], 'quarterlyStockholdersEquity': [(day, 500.0)],
                'quarterlyTotalDebt': [(day, 250.0)], 'quarterlyCashAndCashEquivalents': [(day, 50.0)],
                'annualOperatingRevenue': [('2024-12-31', 800.0), ('2025-12-31', 1000.0)], 'trailingCashDividendsPaid': [(day, -20.0)]}
        info = ys.to_info(data, price=200.0, beta=1.1)
        self.assertEqual((info['trailingEps'], info['bookValue'], info['dividendRate'], info['marketCap']), (10.0, 50.0, 2.0, 2000.0))
        self.assertEqual((info['debtToEquity'], info['revenueGrowth'], info['payoutRatio'], info['dividendYield']), (50.0, 0.25, 0.2, 0.01))
        self.assertNotIn('ebitda', info)                      # what the statements do not give stays missing
        self.assertNotIn('freeCashflow', info)
        self.assertEqual(info['statementDate'], day)
        other_class = ys.to_info(data, price=200.0, implied_shares=1000.0)
        self.assertEqual(other_class['sharesOutstanding'], 1000.0)
        self.assertIn('share class', other_class['shareNote'])
        self.assertEqual(ys.to_info({}), {})

    def test_growth_is_not_bought_with_new_shares(self):
        years = ['2022-12-31', '2023-12-31', '2024-12-31', '2025-12-31']
        data = {'annualOperatingRevenue': [(d, 1000.0 * 1.2 ** i) for i, d in enumerate(years)],
                'annualFreeCashFlow': [(d, 100.0 * 1.2 ** i) for i, d in enumerate(years)],
                'annualOrdinarySharesNumber': [(d, 10.0 * 1.1 ** i) for i, d in enumerate(years)]}
        margins, growth, basis = ys._history(data, None, None)
        self.assertEqual([round(m, 6) for m in margins], [0.1, 0.1, 0.1])
        self.assertEqual((round(growth, 3), basis), (round(1.2 / 1.1 - 1, 3), 'revenue per share'))
        data['annualOrdinarySharesNumber'][-1] = ('2025-12-31', 100.0)          # a split that was not restated
        _, growth, basis = ys._history(data, None, None)
        self.assertEqual((round(growth, 3), basis), (0.2, 'total revenue'))
        self.assertEqual(ys._history({}, None, None), (None, None, None))

    def test_beta_from_daily_closes(self):
        market, stock = [100.0], [50.0]
        for i in range(200):
            move = 0.01 if i % 2 else -0.008
            market.append(market[-1] * (1 + move))
            stock.append(stock[-1] * (1 + 2 * move))
        out = ys.betas({'series': {'^GSPC': market, 'AAA': stock, 'NEW': [None] * 190 + [1.0] * 11}})
        self.assertEqual(out, {'AAA': round(0.67 * 2 + 0.33, 3)})
        self.assertEqual(ys.betas({}), {})


if __name__ == '__main__':
    unittest.main()
