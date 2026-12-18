#!/bin/sh
# Builds the leave app into $1 (default /tmp/hosted-app): the whole program, which a server and every
# browser deploy alike, and its wiring (the app constant and the doors, with their start keys).
# run.mjs drives what this writes.
set -e
out=${1:-/tmp/hosted-app}
mkdir -p "$out"
out=$(cd "$out" && pwd)
cd "$(dirname "$0")/leave"
ista check
ista build app.ista --out "$out/whole.mjs" --interface "$out/whole.json"
ista build app.ista --out "$out/wiring.mjs" --interface "$out/wiring.json" --const app --const doors
# The module imports the runtime as `istalang/live`: this checkout's, built.
mkdir -p "$out/node_modules"
ln -sfn "$(cd ../../.. && pwd)" "$out/node_modules/istalang"
echo "$out"
