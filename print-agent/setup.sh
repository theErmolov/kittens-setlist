#!/bin/sh
# Installs the print agent's dependencies on this Mac: a Python virtualenv (.venv) and the upstream PT-P300BT driver
# (.upstream, cloned at a pinned commit — it is not part of this repository). Safe to run again. See docs/printing.md.
set -eu
cd "$(dirname "$0")"

UPSTREAM_REPO=https://github.com/Ircama/PT-P300BT.git
UPSTREAM_COMMIT=96d3cf44fd952eba940cc0dc669115d95389d05d

if [ "$(uname)" != Darwin ]; then
  echo "The print agent runs on macOS (it uses the Mac's native Bluetooth)." >&2
  exit 1
fi

if [ ! -d .upstream/.git ]; then
  git clone --quiet "$UPSTREAM_REPO" .upstream
fi
if ! git -C .upstream cat-file -e "$UPSTREAM_COMMIT^{commit}" 2>/dev/null; then
  git -C .upstream fetch --quiet origin
fi
git -C .upstream -c advice.detachedHead=false checkout --quiet "$UPSTREAM_COMMIT"

python3 -m venv .venv
.venv/bin/python -m pip install --quiet --upgrade pip
.venv/bin/python -m pip install --quiet -r requirements.txt

echo "Print agent installed. Next: ./kittens-print pair"
