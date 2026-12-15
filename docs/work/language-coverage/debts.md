---
description: debts the language-coverage task made or found, each paid before the task is done
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [debts, language-coverage]
---

# Debts

- [ ] Rename `slowTestTimeout` to `longTestTimeout` (test/timeouts.ts calls it the long limit since p1b; "slow" now names the slow project). One `tsm rename`. Left in p1b because it rewrites the test files P1a and P3 edit side by side; P5, after the moves.
- [ ] The conformance tree keys a test module `<name>.test.ista` (`test/conformance/harness/tree.ts` `moduleKeyOf`, and `src/compiler/program/program.test-kit.ts`, whose in-memory loader tells a test module by its key's `.test.ista`), while a project keys it `/pkg/<name>.test`, as §17.3 spells a module's path. So the tree runs test modules under ids no project gives them: a test module's own places read `/pkg/…/x.test.ista:l:c` where `ista test` reads `/pkg/…/x.test:l:c`, and B804 (a check by a module id's `.test.ista`) passes in the tree while failing every project. Key test modules as a project does, the in-memory loader taking `isTest` from the file, not the key. Found in p3h, whose tests name places in non-test modules only (`18-testing/00-testing/program-under-test.ista`).
