---
status: done
---
PHASE p1f — done
SHIPPED:      B113: a mistake in a std body a program uses is reported in that std module, and the
              compile fails instead of throwing `Unreachable` in lowering (name error) or compiling
              silently (type error). A module's check entry keeps the diagnostics it reached in every
              module (`ModuleChecks`); compile.ts `checkedWhole` is the one home of which modules a
              compile checks whole (every module but a std one the program names no root), and asks
              the checker what those reached in the rest (`Checker.diagnosticsReachedIn(module, from)`).
              No extra checking: checking all of std costs ~27s, so it stays in std-modules.test.ts.
              B114/B267: a named path that is the source of one of the running toolchain's std modules
              (project/toolchain-files.ts `stdModuleSourcedAt`, compared through realpath) loads as that
              std module, its text from the disk laid over the shipped ones, checked whole as a root:
              `ista check src/stdlib/time/time.ista` and `ista check` inside `src/stdlib` report no error.
              `toolchainFile` is the one home of "the toolchain's root, two levels up" (toolchain-version
              uses it); stdlib-loader's `roleModule` became the exported `stdModuleOf`. Tracker rows
              B113, B114, B267 deleted.
DEVIATED:     none
PLAN IMPACT:  a std body's warnings (e.g. 5009) now show in a user's `ista check` when the program uses
              that body (QA: unspecified, not a violation). `Checker.diagnosticsReachedIn` is new on the
              checker contract (architecture.md updated).
DEFERRED:     none
DEBT FILED:   none
QA (mava, r26): "VERDICT: pass … Name error and type error, `ista check` and `ista run`: both report the
              error in the std module (`std:strings:198:33: error 5103`, `error 5001`) with exit 1 and no
              `Unreachable`. Generic std body … reported. Prelude bodies: errors in them are reported
              when reached through `toString(true)`, a template `${b}`, `"v: " + true`,
              `.map(toString)`, `for x in array` … and `array.includes` … Same bad body from two program
              modules: it is reported once … Std source named as a root: `ista check` and `ista run` on
              `src/stdlib/time/time.ista`, with a type and a name error appended, report both. The clean
              file checks clean, from a different cwd with an absolute path as well. … UNCOVERED:
              Warnings from std bodies a program uses: they now show in the user's `ista check` output
              … unspecified rather than a violation." Rechecks of 30902e811 and e9f977140: "VERDICT: pass".
REVIEW (peni, r25): first round "changes required (small, one structural item)": "which modules a compile
              checks whole now has two homes in two layers … They already disagree: `ista check
              src/stdlib/time/time.ista` checks `time` whole as a root, but what that check reaches in a
              non-root std module … is dropped"; nit: `stdNamedAt` computed twice; questions: realpath,
              the slow test's warning filter. "CORRECTNESS … a direct call, a function value, a generic
              call, an `any(Trait)` witness, and a top-level constant were all reported … No defect
              found." Recheck 30902e811: "APPROVE … The rule for which modules a compile checks whole
              now lives only in compile.ts (`checkedWhole`) … Optional nit … `realpathSync.native` when
              the module is imported". Recheck e9f977140: "APPROVE … importing the module reads no disk
              now … Nothing new found."
RISK:         lowering might still reach a std body no check reached (none found by reviewer or QA);
              it would throw `Unreachable` as before. Lint on the merged base has errors from p1e
              (87b3e7423): noImportCycles in checker/rules/flow/build/expressions/calls.ts, literals.ts,
              loops.ts and useDestructuring at calls.ts:146; plus pre-existing covertable and
              FormBuilder `build/*.live.js`. Commit 30902e811 is labeled `refactor` but also makes a std
              root's reach into other std modules count (the reviewer's case).
