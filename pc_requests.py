"""Runs the PC programs (TradingAgents, Vibe-Trading) for requests made from the online site (see web/SPEC.md,
"Run requests from the online site").

The site opens a GitHub issue labelled `pc-run` whose body carries `program:` and `symbols:` lines. launchd starts this
script every two minutes on the owner's Mac (`com.dashivo.sp500.pc-requests`): it takes the oldest open request made by
the repository owner, runs the program with the dashboard's own runner, publishes Output/pc_analysis.json to GitHub
through the contents API (the local working tree is not touched), comments the outcome and closes the issue.
Uses the GitHub CLI login already on the Mac; no token is stored.
"""
import base64
import fcntl
import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

import agents_bridge

REPO = os.environ.get('DASHIVO_REPO', 'afilipv08/dashivo-sp500-research')
OWNER = REPO.split('/')[0]
LABEL, RUNNING = 'pc-run', 'pc-running'
GH = os.environ.get('GH_BIN') or '/opt/homebrew/bin/gh'
LOCK = Path(__file__).resolve().parent / 'Output' / '.pc_requests.lock'
STORE_PATH = 'Output/pc_analysis.json'
NAMES = {'tradingagents': 'TradingAgents', 'vibe': 'Vibe-Trading', 'all': 'TradingAgents + Vibe-Trading'}


def stamp(*parts):
    print(datetime.now().strftime('%Y-%m-%d %H:%M:%S'), *parts, flush=True)


def gh(*args, data=None):
    result = subprocess.run([GH, *args], input=data, capture_output=True, text=True, timeout=120)
    if result.returncode != 0:
        raise RuntimeError((result.stderr or result.stdout).strip()[:300])
    return result.stdout


def parse(issue):
    """(program, symbols) from a request, or raise ValueError with the reason."""
    text = (issue.get('body') or '') + '\n' + (issue.get('title') or '')
    program = re.search(r'^\s*program:\s*([a-z]+)\s*$', text, re.M | re.I)
    symbols = re.search(r'^\s*symbols:\s*(.+)$', text, re.M)
    if not program or program.group(1).lower() not in NAMES:
        raise ValueError('The request names no known program (tradingagents, vibe or all).')
    clean = []
    for s in re.split(r'[,\s]+', symbols.group(1) if symbols else ''):
        s = s.strip().upper()
        if agents_bridge.SYMBOL.match(s) and s not in clean:
            clean.append(s)
    if not clean:
        raise ValueError('The request lists no valid symbol.')
    return program.group(1).lower(), clean[:agents_bridge.MAX_SYMBOLS]


def pending():
    issues = json.loads(gh('issue', 'list', '--repo', REPO, '--label', LABEL, '--state', 'open', '--limit', '20',
                           '--json', 'number,title,body,author,createdAt'))
    return sorted(issues, key=lambda i: i['createdAt'])


def comment(number, text):
    gh('issue', 'comment', str(number), '--repo', REPO, '--body', text)


def publish(number):
    """Put the local results file on GitHub as one commit (the site rebuilds on every push)."""
    content = agents_bridge.STORE.read_bytes()
    try:
        sha = json.loads(gh('api', f'repos/{REPO}/contents/{STORE_PATH}'))['sha']
    except RuntimeError:
        sha = None
    payload = {'message': f'Save the PC program results for request #{number}', 'content': base64.b64encode(content).decode('ascii')}
    if sha:
        payload['sha'] = sha
    gh('api', '-X', 'PUT', f'repos/{REPO}/contents/{STORE_PATH}', '--input', '-', data=json.dumps(payload))


def run(program, symbols, queue=None, poll=10):
    """Run with the dashboard's runner and wait; returns its final state (done, errors)."""
    queue = queue or agents_bridge.Queue()
    if not queue.start(symbols, program=program):
        raise RuntimeError('Another run is already in progress.')
    while queue.snapshot()['running']:
        time.sleep(poll)
    return queue.snapshot()


def summary(program, symbols, state):
    store = agents_bridge.read_store()
    lines = [f'**{NAMES[program]}** finished on the PC at {datetime.now().strftime("%Y-%m-%d %H:%M")}.', '']
    for p in (['tradingagents', 'vibe'] if program == 'all' else [program]):
        lines.append(f'{NAMES[p]}:')
        for s in symbols:
            r = store.get(p, {}).get(s) or {}
            err = state.get('errors', {}).get(s)
            lines.append(f'- {s}: ' + (f'error: {err}' if err and not r else (r.get('rating') or r.get('ratingText') or 'no rating') + (f' ({r["date"]})' if r.get('date') else '')))
    lines += ['', 'The site shows the answers on the AI agents page after its rebuild (a few minutes).']
    return '\n'.join(lines)


def process(issue, runner=run):
    number = issue['number']
    if (issue.get('author') or {}).get('login', '').lower() != OWNER.lower():
        comment(number, 'Only the owner of this repository can start the programs on the PC; this request was not run.')
        gh('issue', 'close', str(number), '--repo', REPO)
        stamp(f'#{number}: not the owner, closed')
        return
    try:
        program, symbols = parse(issue)
    except ValueError as exc:
        comment(number, f'Not run: {exc}')
        gh('issue', 'close', str(number), '--repo', REPO)
        stamp(f'#{number}: {exc}')
        return
    gh('issue', 'edit', str(number), '--repo', REPO, '--add-label', RUNNING)
    comment(number, f'Started on the PC: {NAMES[program]} for {", ".join(symbols)}. This takes a few minutes per stock.')
    stamp(f'#{number}: {program} {symbols}')
    try:
        state = runner(program, symbols)
    except Exception as exc:
        comment(number, f'Could not run: {exc}')
        gh('issue', 'edit', str(number), '--repo', REPO, '--remove-label', RUNNING)
        stamp(f'#{number}: failed: {exc}')
        return
    try:
        publish(number)
        published = True
    except RuntimeError as exc:
        published = False
        stamp(f'#{number}: publish failed: {exc}')
    comment(number, summary(program, symbols, state) + ('' if published else '\n\nPublishing to the site failed; the results are kept on the PC.'))
    gh('issue', 'edit', str(number), '--repo', REPO, '--remove-label', RUNNING)
    gh('issue', 'close', str(number), '--repo', REPO)
    stamp(f'#{number}: done, published={published}')


def main():
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    with open(LOCK, 'w') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return 0     # the previous run is still working
        try:
            issues = pending()
        except RuntimeError as exc:
            stamp('cannot read the requests:', exc)
            return 1
        for issue in issues:
            process(issue)
    return 0


if __name__ == '__main__':
    sys.exit(main())
