#!/bin/bash
# Pushes the Agent Architecture page to the GitHub wiki.
# Run from the repo root:  bash docs/wiki/push-wiki.sh
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
git clone -q https://github.com/marimbel/fitted.wiki.git "$TMP/wiki"
mkdir -p "$TMP/wiki/images"
cp "$HERE/Agent-Architecture.md" "$HERE/Home.md" "$TMP/wiki/"
cp "$HERE/images/agent-architecture.png" "$TMP/wiki/images/"
cd "$TMP/wiki"
git add -A
git commit -qm "Add Agent Architecture page (16 agents, 3 helpers, diagram, voice Q&A)" || echo "Nothing new to commit."
git push -q origin HEAD
echo "Done: https://github.com/marimbel/fitted/wiki/Agent-Architecture"
