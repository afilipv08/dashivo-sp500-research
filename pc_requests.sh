#!/bin/bash
# launchd entry for pc_requests.py (runs the PC programs for requests made from the online site; see web/SPEC.md).
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
exec ./.venv/bin/python pc_requests.py
