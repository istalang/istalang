---
status: done
---
PHASE p1b — done

SHIPPED: `ista run x -- args` gives `main(args: Array<String>)` its texts. `programs` maps names to `Program{main, hosts}`; `ista run` loads the listed modules only, after the program compiled, or `--host` in their place. A linked package's host module is read by the keys that package spells, symlinks followed; `istalang/externs` (`mountedExterns`) gives a `createRuntime` host the same, by an interface's `packages`. Errors at their place in the manifest: 6027 no file, 6028 not linked, 6029 linked from Git, 6030 two hosts of one extern (known only to `ista run`), 6031 a file of a nested package.

DEVIATED: extern keys now put a function in a union, and an `any` in a meet, in parentheses, so a key reads back to one type (hana approved).

PLAN IMPACT:
- A program's hosts are named from the root: `hosts: ["/lib/orm/host/database.ts"]`, `/lib/orm` linked by `Source.Path`. Their keys are the package's own: `'/pkg/running/externs.execute(…)'`.
- `ista run ./file.ista` has no hosts; name the program, or give `--host`.
- `main` is found by syntax: its parameter must be written `Array<String>`, not an alias.
- `compileProgram` gives `main: { takesArguments } | undefined` in place of `hasMain`; an interface's `packages` also hold each one's `links`.
- The CLI's host code is in `src/cli/hosts/`.

DEFERRED: none

DEBT FILED: `ista run` with an unresolved import crashes the compiler after reporting 3000 (older than this task; hana fixes it on the task branch). The key spelling is paid.

QA: VERDICT pass (recorded). No violations of § P1b found.
E2E TESTS ADDED (208e9bf6ea): src/cli/hosts/host-keys.test.ts — hostile extern key shapes (generic, static, constant, literal text, tuples, anonymous struct) bound through a linked package's host; unlisted extern constant named; host of a copy a linked package shares with the root; host of an unimported package doesn't block start.
UNCOVERED: editor loading no host JS checked only by reading (single loadHostModule caller). Full suite not run.
NOTES (not violations): a host naming a non-JS file (/pkg/main.ista) passes check and fails only at run ("failed to load"); spec lists no such check. A deep dependency's host is listable only via a root symlink, since imports can't spell chained paths.
OUT OF SCOPE (in debts.md, same on base): `ista run` with an unresolved import crashes the compiler (Unreachable) after error 3000.
ROOT CAUSES: none for this phase.

REVIEW: first round, changes required: the ambiguous key grammar, `hostFileOf` repeating the file loader, two catches of `Refusal`, a test manifest patched by text, a false 6027 for a nested package, a stale citation. Recheck (56ce9cdd42): approve. All my findings are fixed: function members of a union (and any beside & or -) are parenthesized, and the reader property test now covers them; fileAt and importedPlace are shared, which also removed the copy in the editor completion; unlessRefused is shared; listing uses manifestText; nested hosts get their own error, 6031; stale citation gone; the minor points are done too. No new must-fix findings. I ran the related quick tests (267 pass) and tsc on the root project (clean), not lint or the full verify. Note: extern keys with those shapes changed text, so if anything persisted or a host table spells one, it needs the new form.

RISK: the quick suite passed whole before the last small move (`importedPlace`), and its folders' tests after it; the slow tier ran for the CLI, language server, packages, docs and site, not for the rest. `npm run verify` is the lead's.
