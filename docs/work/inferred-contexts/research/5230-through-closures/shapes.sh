#!/bin/bash
S=/private/tmp/claude-501/s/792263702522/scratchpad; R=/Users/arash/Projects/istalang/.work/inferred-contexts--p6
cd $S/shapes
for n in wrapped generic inert lambda viaCall viaNest stored local; do
  a=$(node $R/dist/cli/main.js test $n.test.ista 2>&1)
  b=$(node --disable-warning=ExperimentalWarning --import $S/repoA/scripts/ista-text-hook.ts $S/repoA/src/cli/main.ts check $n.test.ista 2>&1)
  v="other: ${a:0:200}"; [[ $a == *"error 5230"* ]] && v="reported"; [[ $a == *'no `clone` making'* ]] && v="MISSED, fails at runtime"
  p="clean"; [[ $b == *"error 5230"* ]] && p="reported"; [[ $p == clean && $b == *error* ]] && p="other: ${b:0:160}"
  printf '%-8s HEAD: %-26s prototype: %s\n' "$n" "$v" "$p"
done
