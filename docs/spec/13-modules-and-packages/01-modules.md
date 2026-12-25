---
description: modules, exports, imports, paths, project sources, argument-dependent lookup, the prelude's names; read before changing imports or name lookup
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-28
last_updated: 2026-12-25
tags: [language, spec]
---

# 13.1 Modules

A program is made of modules, one per file; source files use the `.ista` extension. The compiler merges the entry module and everything it imports, directly or transitively, into a single definition. A program's code therefore never changes partially: a deploy always replaces the whole set. Code from other projects comes in as packages (§13.2).

```ista
from '/pkg/purchase/approve' import approve, Verdict
from '/pkg/purchase/requests' import (
    approvePurchaseRequest
    rejectPurchaseRequest
    PurchaseVerdict
    notifyReviewers as notify             # bound as `notify`
)
from '/std/runtime' import * as runtime

fn _normalize(id: String) -> String:     # private to this module
    …
```

- **Exports.** Every top-level declaration is exported, except names starting with `_`, which only a test module (§18) of the same package may also name, from the modules it imports. A module can forward another module's public declarations with `from 'path' export a, b`, `from 'path' export a as b`, or `from 'path' export *`. A list may combine a bare star with named items, including renamed ones. Parentheses allow a multiline list as in an import. A re-export adds names to the public interface only. Code in that module imports any forwarded name it needs in its own scope. Multiple paths to the same declaration expose it once. Distinct functions with one public name form an overload set (§6.3). Conflicting overloads or non-function declarations are errors. Private names stay private across re-exports, including those written in test modules.
- **Internal modules.** A module whose file, or a folder on its path within its package, starts with `_` is internal to its package: only that package's modules may name it in an import or re-export path, test modules included, so `/std/_endings` is the standard library's own. A public module may re-export an internal module's names, which are then public, and argument-dependent lookup and conformance reach an internal module as they reach any.
- **Imports.** `from 'path' import a, b` brings named exports into scope, its items on the import's line. The path comes first, so an editor knows the module before the names are written. In parentheses, `from 'path' import (a, b)`, they are a list (§2.1), which may span lines, with no `,` at a line's end. In either form an item is one of:
  - `name`, or `name as alias`, which binds the export `name` as `alias`; only the alias is in scope, so one export may be bound under several names;
  - `* as m`, which binds the module as a namespace, used as `m.name`. In a test module, `m._helper` may name a private declaration of the directly imported module (§18).
  - `*`, which binds every export under its own name, as if the import listed each. The names starting with `_` aren't exports, so it binds none of them, even in a test module.

  So `from '/std/json' import (* as json, encode, decode)` binds `json`, `encode` and `decode`. A name bound twice by imports that name it, or clashing with a local declaration, is a compile error. A name a `*` brings that something else gives too, another `*`, a declaration or import of the module, or the prelude, is an error only where it is used, as ambiguous: nothing shadows implicitly, and a module adding an export breaks no importer that doesn't use it. Two ways to the same export are one, and a function a `*` brings joins the prelude's overloads of its name, as one imported by name does.
- **Paths.** Each path must name exactly one module: a path that names none, or several, is a compile error. Which module a path names is decided by the module loaders of whatever runs the compiler, much as a bundler resolves imports, so a host may use its own paths and its own module store.
- **The toolchain's paths.** The `ista` toolchain reads a path as segments separated by `/`, with the `.ista` extension implied. A segment holds letters, digits, `_`, `-` and `.`, but never starts or ends with `.`, so `order.gen` and `main.test` are segments. A path is absolute or relative, and nothing else is one: a bare `'json'` names no module.
  - An absolute path starts at a root: `/std/json` is a standard-library module, and `/pkg/billing/invoice` a module of the importing package, under its root. The package root is the nearest directory at or above where the toolchain runs that holds a `package.ista`, the package's manifest (§13.2), or that directory when none does. The manifest is the module `/pkg/package`, which any module of the package may import to read it, as `package.version`; the root's lockfile, `package-lock.ista`, is no module. `/ista` is held for the toolchain, so nothing under it is a module. The two roots never meet, so a project file can't shadow a std module: `/std/math` and a project's `/pkg/math` are two modules.
  - Any other root is a mount (§13.2): `/lib/forms/form` is the module `form` of the package that the importing package's manifest links at `/lib/forms`, so inside a dependency, `/pkg` and its mounts are that dependency's own. A package imports only its own mounts, never its dependencies' dependencies.
  - A relative path starts with `./` or `../` and goes from the importing module's folder. It never climbs out of the importing package: `../x` written at the package root names no module.
  - `.` and `..` may stand anywhere and are read by position, and a trailing `/` is dropped: `/pkg/../std/json` is `/std/json`. The formatter writes each path simplified this way, a relative one as short as it is from the importing module's folder, but never turns a relative path absolute or an absolute one relative. Written in `/pkg/billing/invoice`, `../billing/tax` becomes `./tax`, while `/pkg/billing/tax` stays as written. The compiler reads every form alike.
  - Imports and re-exports written inside a standard-library module resolve within the standard library, where `/pkg` names the standard library itself. A missing standard dependency is a missing module even when the project supplies a file of that name.
- **Project sources.** Without explicit files, `ista check` checks every `.ista` file under the package root, skipping the lockfile, the project's `vendor/` folder (§13.2), every `node_modules/` folder, hidden directories, and every folder holding a `package.ista` of its own, which is another package. The package's own modules are checked whole. Of a dependency, as of the standard library, only the code they use is checked, at any depth (§17.3): a mistake in the rest is reported by the dependency's own check. A dependency's module that doesn't parse, or imports what isn't there, is always reported.
- **Cycles.** Modules contain only declarations, never top-level code, so imports and re-exports may form cycles. A public name must lead to a declaration. A cycle of named re-exports without an originating declaration reports a missing export.
- **Argument-dependent lookup.** A function is also found through the modules that declare its arguments' types. `a + b` on two `Duration`s finds `op_add` in `Duration`'s module without an explicit import. Only the arguments' own types count, not their type arguments, so `Inbox<T>`, a handle the `inbox` module declares (§5.4), finds that module's functions, while an `Array<Duration>` doesn't find `Duration`'s. A primitive or literal argument finds its primitive's home (§4.1). For example, `s.trim()` finds `strings.trim` and `sqrt(4)` finds `math.sqrt`. A local function that clashes with a function from an argument's home is diagnosed at its declaration (§6.3). The functions a type records its operators by (§10.2) are found in its module alone: none visible where the operator is written joins them. Only exported functions are found this way, and a call through a namespace (`m.f(x)`) looks only in `m`. An anonymous struct (§5.2) or a union (§4.2) has no module, so argument-dependent lookup finds nothing for it: its functions are found as any function is, by import.
- **Externs** are bound by their module's path and their name, so two modules can declare externs with the same short name.
- The toolchain loads `/std/regex` for slash literals (§3.1). To refer to the type by name, import it from `'/std/regex'`.
- **The prelude** is imported implicitly into every module. A module's top-level declarations and the names its imports bind can't reuse a prelude name, with one exception: a top-level function, declared locally or imported under its public spelling in the source module, joins the prelude's overloads of its name, as `fn op_add(left: Time, right: Duration)` does (§10.2). A function imported under another name joins nothing, so an alias can't take a prelude name.
