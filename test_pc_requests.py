import json
import unittest
from unittest import mock

import pc_requests as pr


class ParseTests(unittest.TestCase):
    def test_body_lines(self):
        issue = {'title': 'PC run: Vibe-Trading for the Top 10', 'body': 'program: vibe\nsymbols: CBRE, wy,BRK.B,../x,CBRE\n'}
        self.assertEqual(pr.parse(issue), ('vibe', ['CBRE', 'WY', 'BRK.B']))

    def test_rejects_unknown_program_and_empty_symbols(self):
        with self.assertRaises(ValueError):
            pr.parse({'body': 'program: rm\nsymbols: AAPL'})
        with self.assertRaises(ValueError):
            pr.parse({'body': 'program: all\nsymbols: ;;;'})


class ProcessTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        patcher = mock.patch.object(pr, 'gh', side_effect=lambda *a, data=None: self.calls.append(a) or '{}')
        patcher.start(); self.addCleanup(patcher.stop)
        for name in ('publish',):
            p = mock.patch.object(pr, name, side_effect=lambda n: self.calls.append(('publish', n))); p.start(); self.addCleanup(p.stop)
        p = mock.patch.object(pr.agents_bridge, 'read_store', return_value={'vibe': {'CBRE': {'rating': 'Neutral', 'date': '2026-11-28'}}}); p.start(); self.addCleanup(p.stop)

    def test_only_the_owner_can_start_a_run(self):
        ran = []
        pr.process({'number': 7, 'author': {'login': 'someone'}, 'body': 'program: vibe\nsymbols: CBRE'}, runner=lambda *a: ran.append(a))
        self.assertEqual(ran, [])
        self.assertIn(('issue', 'close', '7', '--repo', pr.REPO), self.calls)

    def test_owner_request_runs_publishes_and_closes(self):
        ran = []
        pr.process({'number': 8, 'author': {'login': pr.OWNER}, 'body': 'program: vibe\nsymbols: CBRE'},
                   runner=lambda program, symbols: ran.append((program, symbols)) or {'done': symbols, 'errors': {}})
        self.assertEqual(ran, [('vibe', ['CBRE'])])
        self.assertIn(('publish', 8), self.calls)
        summary = [c for c in self.calls if c[:2] == ('issue', 'comment') and 'finished' in c[-1]][0][-1]
        self.assertIn('CBRE: Neutral (2026-11-28)', summary)
        self.assertEqual(self.calls[-1], ('issue', 'close', '8', '--repo', pr.REPO))


if __name__ == '__main__':
    unittest.main()
