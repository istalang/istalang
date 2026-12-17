#!/bin/sh
# usage: r.sh name [check|run]  (reads main.ista from stdin)
d=/private/tmp/claude-501/s/347412794989/scratchpad/tb/$1; mkdir -p $d; cat > $d/main.ista; cd $d && node /Users/arash/Projects/istalang/dist/cli/main.js ${2:-check} main.ista 2>&1 | head -30
