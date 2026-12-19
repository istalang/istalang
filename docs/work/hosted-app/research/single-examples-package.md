---
description: raw findings for hosting every example under one npm workspace package — every place the repo wires examples/FormBuilder, FormBuilder's hosting files, Istalang package nesting, Vite/Tailwind options, Node .ts precedent, quality notes; read before planning the examples-package restructure
owner: tech-lead
status: active
last_updated: 2026-12-18
---

# One npm package for all examples: research

Read in the main checkout (`/Users/arash/Projects/istalang`). Its working tree at the time: `examples/bpms-app`
deleted, `examples/hosted-app/`, `test/forms-library/`, `test/hosted-app.slow.test.ts` untracked;
`test/examples.slow.test.ts`, `test/AGENTS.md`, `generate.slow.test.ts` modified (bpms-app → hosted-app /
forms-library in comments only).

Key: **[pkg-root]** = assumes the npm package root is the FormBuilder folder; **[/pkg]** = assumes the
Istalang package root (`package.ista`) is the FormBuilder folder; **[path]** = hard-codes the folder path or a
relative depth to it.

## 1. Where the repo wires `examples/FormBuilder`

### Root `package.json`
- `"workspaces": ["examples/FormBuilder"]` — [path]. Only wiring; no root script or dep names the example.
- Root scripts never `cd` into the example; `verify` = typecheck, lint, cohesion, citations, knip, test:full,
  build, test:std. Example coverage comes only through vitest includes + `test/examples.slow.test.ts`.
- Root devDeps (biome, typescript 7.0.2, vitest 5.0.5, fast-check 4.10.2…) do not include React/Vite/Tailwind;
  those come only from the workspace.

### `package-lock.json`
- `packages[""].workspaces: ["examples/FormBuilder"]` (l.10–12).
- `packages["examples/FormBuilder"]`: `name: "form-builder-example"`, its deps incl. `"istalang": "file:../.."` (l.51–63).
- `packages["node_modules/form-builder-example"]: { resolved: "examples/FormBuilder", link: true }` (l.3293).
- `packages["node_modules/istalang"]: { resolved: "", link: true }` (l.3836) → on disk `node_modules/istalang -> ..`.
- All three regenerate on `npm install` after a rename/move; the name `form-builder-example` is used nowhere else
  (no `-w`/`--workspace` invocation in the repo).

### `tsconfig.json` (root) / `tsconfig.declarations.json`
- Root `include: ["src", "test", "scripts", "*.ts"]` — examples not included.
- But `tsc --listFilesOnly` shows 5 FormBuilder files pulled in transitively (via
  `src/live/bench-programs.test-kit.ts`): `form-builder/renderer/{tree,form-session}.ts`,
  `src/forms/supplier/supplier-mocks.ts`, `src/library.ts`, `src/sources/mocks.ts`; and through
  `form-session.ts`'s `import type … from 'istalang/live'` ~70 `dist/**/*.d.ts`. So root `npm run typecheck`
  (verify's first step, before `build`) reads `dist/` declarations of a previous build.
- `tsconfig.declarations.json`: no example reference.

### `vitest.config.ts`
- Banner: "Unit tests live beside their code, the scripts' and the FormBuilder example's too".
- `tests = [..., 'examples/FormBuilder/**/*.test.ts']` — [path]; `slowTests` derives `examples/FormBuilder/**/*.{sweep,slow}.test.ts` from it.
- `typeTests = ['examples/FormBuilder/form-builder/schema/**']` excluded from quick ("checked by tsc, never run").
- Root plugins: only `istaTextPlugin()`; no React/Tailwind plugin. Example `.tsx` tests run under the root config.

### `biome.jsonc` (15 hits, all [path] `examples/FormBuilder/…`)
- l.105–115 `noDefaultExport` off: `examples/FormBuilder/vite.config.ts`, `…/renderer/built-program.d.ts` (generic `**/*.host.mjs`, `*.config.ts` only match at repo root).
- l.122–130 linter disabled: `form-builder/generator/**`, `form-builder/schema/**` ("a prototype written outside the toolchain").
- l.132–158 React domain + `noJsxPropsBind`/`noInlineStyles` off + PascalCase/`_type` naming: `form-builder/renderer/**`, `src/**`.
- l.161–165 CSS `tailwindDirectives`: `examples/FormBuilder/**/*.css`.
- l.167–171 `noHexColors` off: `src/app.css` (Chysta brand palette).
- l.173–180 `noMagicNumbers` off: `src/**/*mocks.ts`, `src/**/*.host.mjs`.
- l.182–186 `noUnresolvedImports` off: `src/main.tsx` (react `StrictMode` via `export =`).
- l.188–195 `noUnresolvedImports` off: `built-program.d.ts`, `src/forms/*/*.app.ts` (gitignored `build/`).
- Generic (would carry over to any example): Tailwind CSS parser, React domain, main.tsx StrictMode,
  built-module wildcard, default export of vite config. Example-specific: hex colors, generator/schema
  lint-off, mocks magic numbers.
- `biome ci examples/hosted-app`: 8 files, clean, under root rules today.

### `knip.jsonc`
- `workspaces["examples/FormBuilder"]`: `entry` = `form-builder/renderer/{form-session.ts,form-view.tsx,tree.ts}`,
  `form-builder/schema/*.ts`, `src/forms/*/*.app.ts`, `src/forms/*/*-demo.host.mjs`;
  `ignoreDependencies: ["buffer", "util"]` ("browser ports `istalang/live` needs, which vite.config.ts aliases by name").
- `ignoreFiles: ["test/golden/scenarios/*.host.mjs"]` (root; not example).
- `npx knip` now (main checkout) reports **Unused files (8)**: all `examples/hosted-app/{host/*.mjs,run.mjs,scenario.mjs}`
  — hosted-app sits in the root workspace and `test/hosted-app.slow.test.ts` imports `scenario.mjs` by URL only.

### `tsm.json` / cohesion
- No example path. tsm loads the nearest `tsconfig.json` (root), which excludes examples:
  `tsm cohesion examples/FormBuilder` → "cohesion of 0 files". **FormBuilder is not covered by cohesion
  today** (design.md l.38 says hosted-app should be covered "as they cover FormBuilder" — they don't).
- `citations` (`tsm mentions --stale docs/reuse`): docs/reuse names no example path.

### `.dependency-cruiser.mjs` / `dependency-layers.mjs`
- No example reference; `lint` runs `depcruise src` only.

### `.gitignore`
- Root: `node_modules/ dist/ coverage/ *.tsbuildinfo .DS_Store .claude/worktrees/ .vitest/` — nothing example-specific.
- `examples/FormBuilder/.gitignore`: `build/` (the built `*.live.js`).

### `test/`
- `test/form-builder.ts`: `formBuilder = fileURLToPath(new URL('../examples/FormBuilder/', …))`, doc: "FormBuilder's root,
  its Node and Istalang package's folder" — [pkg-root][/pkg][path]. `sampleForms()` reads `src/forms/*/`.
  Users: `examples.slow.test.ts`, `golden/subjects.ts`, `src/live/{bench-programs.test-kit,release-forms.sweep.test}.ts`.
- `test/examples.slow.test.ts`:
  - `projects = readdirSync('examples/')` dirs — every top-level folder of `examples/` is an example project.
    A shared hosting folder (e.g. a `node_modules/`, `scripts/`, `shared/` dir) under `examples/` would be
    picked up as a "project" and fail `'%s holds test modules'`.
  - `suitesOf(name)`: the project folder if it holds `package.ista`, else its **immediate** subfolders holding one
    (one level only), then `findSources(folder, '.test.ista')`; `ista test <module>` with cwd = that package.
  - `exampleProject(name)`: `loadProject(root, findProjectSources(root))` on the project folder. For hosted-app
    (no root manifest) `packageRootOf` falls back to `examples/hosted-app` and `findSources` skips the nested
    `appkit/` and `leave/` packages → **empty program; "hosted-app checks with no error" is vacuous**, and
    `leave` (no `.test.ista`) is never `ista check`ed by this file (only compiled by `hosted-app.slow.test.ts`'s build).
  - `tscInFormBuilder(...)`: spawns `node_modules/typescript/bin/tsc` with `cwd: formBuilder` — `--ignoreConfig --strict …
    form-builder/schema/form-spec{,.test}.ts` and `-p .` [pkg-root: FormBuilder's own tsconfig].
  - Generator: `spawnSync(execPath, ['form-builder/generator/generate.ts', form.json], { cwd: formBuilder })`, compared to checked-in `*.gen.ista`.
  - `ista(formBuilder, 'run', '--host', host, demo)` for order/supplier [/pkg].
- `test/hosted-app.slow.test.ts` (untracked): `example = new URL('../examples/hosted-app/')`, `leave/` as cwd of
  `ista build app.ista …`, dynamic `import(new URL('scenario.mjs', example))` [path].
- `test/golden/subjects.ts`: `formBuilderSubjects()` (`directory: formBuilder`), suite subject
  `{ name: 'examples/FormBuilder', project: { directory: formBuilder } }` (l.207). Golden data
  (`test/golden/form-builder.json`, 157 `/pkg/` keys) is keyed by `/pkg/…` module ids, not by disk path.
- `test/forms-library/` (untracked): `package.ista` links `"/lib/forms": Source.Path(dir: "../../examples/FormBuilder")`,
  `package-lock.ista` pins the same path [path][/pkg]; package name `github.com/istalang/istalang/examples/form-builder`.
- `test/teardowns.test.ts`: globs `{src,test,scripts,examples}/**/*.ts` excluding node_modules — generic.
- `test/AGENTS.md`: lines for `form-builder.ts` and `forms-library/`.

### `src/` and `scripts/`
- `src/live/bench-programs.test-kit.ts` l.21–25: imports TS straight out of the workspace —
  `../../examples/FormBuilder/form-builder/renderer/form-session.ts` (`formExternKeys`),
  `…/src/forms/supplier/supplier-mocks.ts`, `…/src/library.ts`, `…/src/sources/mocks.ts` [path]; l.136 a
  `/pkg/src/forms/supplier/…` key [/pkg].
- `src/live/browser-bundle.test.ts`: banner "FormBuilder's app installs `buffer` and `util`, which its workspace
  hoists"; `isShim = id.includes('/node_modules/<name>/')` — depends on *some* workspace depending on `buffer`/`util`
  so they hoist to root `node_modules`; no path.
- `src/live/release-forms.sweep.test.ts`: `loadProject(formBuilder, [demo], { root: formBuilder })` [/pkg].
- `src/live/supplier-folding.slow.test.ts`: 10 `/pkg/form-builder/forms/…` keys [/pkg].
- `src/live/form-builder.bench.ts`, `release-size.slow.test.ts`, `definition/values/builders.ts`,
  checker `conformance.test{,-kit}.ts`, `separation-messages.test.ts` (reads `test/forms-library`): comments / indirect.
- `scripts/profile/inputs.ts` l.24: `formBuilderDir = resolve(repoRoot, 'examples/FormBuilder')`; `loadProject(formBuilderDir, findProjectSources(formBuilderDir), …)` [path][/pkg]; used by `toolchain.ts`, `cold-compile.ts`, `check-workloads.ts`.
- `scripts/rewrite/repository.ts` l.39: `globSync('examples/FormBuilder/*.md')` [path]; l.5 rewrites `.ista` under `examples/` (generic).
- `scripts/rewrite/passes/{clones,parameter-words}/index.ts`: `'examples/'` (generic).

### Docs
- `AGENTS.md` l.3: "Its root is a workspace root too, holding `examples/FormBuilder` (a library and its React app), so one install and the root's `verify` cover both."
- `docs/arch/architecture.md` l.16: "…npm workspace root holding one more package, `examples/FormBuilder` … depends on `istalang` by path … The root lockfile therefore holds the example's React, Vite and Tailwind."
- `examples/FormBuilder/README.md`: "One Node package and one Istalang package (`package.ista`, so `/pkg/` is this folder…)", scripts section.
- `docs/reuse/*`: no example path (testing.md only generic "a whole example app → `*.slow.test.ts`").
- `docs/work/hosted-app/design.md` l.26–39 (worktree): plans hosted-app as "the root's second workspace, shaped like `examples/FormBuilder`".

## 2. Inside `examples/FormBuilder`

- `package.json`: `name: form-builder-example`, private, ESM. Scripts:
  - `generate`: `for json in src/forms/*/*.form.json; do node form-builder/generator/generate.ts "$json" > "${json%.form.json}.gen.ista" …` [pkg-root relative paths]
  - `build:forms`: `mkdir -p build && for dir in src/forms/*/; do … ista build "$dir$form-demo.ista" --start served --out "build/$form.live.js" --release …` [pkg-root]
  - `dev`: `npm run build:forms && vite`; `build`: `npm run build:forms && vite build`; `typecheck`: `tsc -p .`; `check`: `ista check`; `test`: `ista test`.
  - deps: `@fontsource-variable/inter 5.3.2`, `buffer 6.0.3`, `istalang file:../..`, `lucide-react`, `motion`, `react`/`react-dom 19.3.1`, `react-markdown`, `util 0.12.5`.
  - devDeps: `@tailwindcss/vite 4.3.5`, `@types/react(-dom)`, `@vitejs/plugin-react 6.3.1`, `fast-check 4.10.2`, `tailwindcss 4.3.5`, `vite 8.3.5`, `vitest 5.0.5` (fast-check/vitest duplicate root's, same versions).
- `tsconfig.json`: es2024 + dom libs, `module esnext`, `moduleResolution bundler`, `jsx react-jsx`, strict flags, `allowImportingTsExtensions`, `verbatimModuleSyntax`, `noEmit`, `types: ["vite/client"]`; `include: ["form-builder/renderer", "src", "vite.config.ts"]`. Lacks root's `erasableSyntaxOnly`, `noImplicitOverride`, `noImplicitReturns`, `noFallthroughCasesInSwitch`. Pulls `test/timeouts.ts` (via `styling.test.ts`) and `dist/**/*.d.ts` (via `istalang/live`).
- `vite.config.ts`: `plugins: [react(), tailwindcss()]`, `resolve.alias: { buffer: 'buffer/', util: 'util/' }`, `define: { 'process.env.NODE_DEBUG': 'false' }`, `server.fs.allow: ['../..']`. All four are generic hosting of `istalang/live` + React + Tailwind; nothing FormBuilder-specific.
- `index.html`: dark-mode pre-paint script (references `theme-toggle.tsx`), title "Form Builder · Istalang", inline SVG favicon, `<script type="module" src="/src/main.tsx">` (root-absolute → relative to the Vite root) — example-specific.
- `src/main.tsx`: `createRoot(#root).render(<StrictMode><App/></StrictMode>)` + `import './app.css'` — generic shape.
- `src/app.tsx`: samples via `import.meta.glob('./forms/*/*.app.ts', { eager: true })`; `*.app.ts` import `../../../build/<form>.live.js` (relative, stays valid if `build/` stays in FormBuilder).
- `src/app.css`: `@import "tailwindcss"; @import "@fontsource-variable/inter"; @import "../form-builder/renderer/renderer.css";` + Chysta palette. `renderer.css`: `@source "./";`, `@custom-variant dark …`, `@theme inline { --color-fb-* }`.
- `package.ista`: `name: "github.com/istalang/istalang/examples/form-builder"`, no links; no `package-lock.ista`.
- `/pkg/` resolution: `src/project/package-root.ts` — root = "the nearest [directory holding `package.ista`] at or above where the toolchain starts … with none, the starting directory is a root with no manifest. The root is `/pkg`". So `/pkg/` = `examples/FormBuilder` from any cwd under it, independent of where `package.json` is.
- `ista` bin: root `node_modules/.bin/ista -> ../istalang/dist/cli/main.js` (`node_modules/istalang -> ..`). `examples/FormBuilder/node_modules/` is empty; npm scripts in a workspace get ancestor `node_modules/.bin` on PATH, so `ista`/`vite`/`tsc` come from the root. README: build root `dist` before `npm install` ("links the `ista` bin only once its file exists"). `sample.slow.test.ts` runs `spawnSync('npm', ['run', 'build:forms'], { cwd: formBuilder })` relying on that PATH ("npm puts the workspace's dependencies' executables, `ista` among them, on the script's PATH") [pkg-root: npm finds FormBuilder's package.json from that cwd].
- `build/`: `order.live.js` (227 KB), `supplier.live.js` (504 KB), gitignored, written by `build:forms`.
- Tests inside: `src/sample.slow.test.ts`, `src/styling.test.ts`, `form-builder/renderer/value-text.test.ts`, `form-builder/generator/generate.slow.test.ts`, `form-builder/schema/form-spec.test.ts` (type test). Relative-depth imports: `../../../test/timeouts.ts`, `../../../../src/project/…test-kit.ts`, `../../../../dist/cli/main.js` [path depth = 2 below repo root].
- `styling.test.ts`: `vite.build({ root: app, build: { rollupOptions: { input: 'src/app.css' } } })` with `app` = FormBuilder folder → Vite finds `FormBuilder/vite.config.ts` from `root` [pkg-root: config file beside root]. Uses deprecated `rollupOptions` (Vite 8: "Use `rolldownOptions` instead").
- Generic hosting vs FormBuilder-specific: generic = vite.config.ts (all of it), main.tsx shape, tsconfig, the `ista`-on-PATH mechanism, `istalang` dep, React/Vite/Tailwind/buffer/util deps, biome React/Tailwind overrides. Specific = `form-builder/` library, `src/` app, `index.html` contents, `app.css` palette, `generate`/`build:forms` scripts, `lucide-react`/`motion`/`react-markdown`/`@fontsource-variable/inter` (used by renderer/app only), `build/`.

## 3. Istalang package nesting

- npm ignores `package.ista`; Istalang ignores `package.json`. Any number of `package.ista` folders can sit inside one npm package.
- `package-root.ts`: "A folder below the root holding a manifest of its own is another package, so none of its files is a module of this one: not a source `ista check` finds, and not a module an import names." `packageFileOf` → `'nested'`.
- `sources.ts` `findSources`: skips hidden folders, `**/node_modules`, root `vendor/`, the lockfile, and every folder with its own manifest.
- Lockfile: "at the root package's root" — each package `ista` runs in is the root, so each has its own `package-lock.ista` (appkit: `Lock{packages: [:]}`; leave: pins `/lib/appkit` → `Pinned.Path(dir: "../appkit")`).
- Path links are relative to the linking package's folder and may leave the npm package (`test/forms-library` → `../../examples/FormBuilder`).
- hosted-app today: no root manifest; `appkit/package.ista` (`…/examples/hosted-app/appkit`), `leave/package.ista` (`…/examples/hosted-app/leave`, link `/lib/appkit` → `../appkit`). `/pkg/` in leave = `leave/` (transcript: `/pkg/ista/process.run`).
- If an examples-level `package.ista` were ever added at the npm root, every example with its own manifest is excluded from it (nested) — no leak; examples without one would become its modules.
- `test/examples.slow.test.ts` discovery (see §1): example = top-level folder of `examples/`; packages = that folder or its direct subfolders with `package.ista`.

## 4. Vite / Tailwind

Facts:
- Vite 8.3.5 (rolldown): `build.rollupOptions` is a deprecated alias of `build.rolldownOptions`; multi-page = `rolldownOptions.input: { a: 'a/index.html', b: 'b/index.html' }`; dev serves any `.html` under `root`.
- `server.fs.allow` entries resolve against `root` (`resolvedAllowDir(root, dir) = path.resolve(root, dir)`); the default when unset is `[searchForWorkspaceRoot(root)]`, which stops at a `package.json` with `workspaces` → the repo root. FormBuilder's explicit `['../..']` equals that default.
- `resolve.alias { buffer: 'buffer/', util: 'util/' }` + `define 'process.env.NODE_DEBUG'` are needed by any example that bundles `istalang/live` (`browser-bundle.test.ts` pins the shim list to exactly `buffer`, `util`).
- Tailwind 4.3.5 `@tailwindcss/vite`: one compiler per CSS module id, so `@theme`, `@custom-variant`, variables of one example's entry CSS never reach another's. Candidate scanning per entry: no `source()` on `@import "tailwindcss"` → base = Vite `config.root`, pattern `**/*` (code: `compiler.root === null ? [{ base: this.base, pattern: "**/*" }]`); `source(none)` → no auto-scan; `source("dir")` → base relative to the CSS file; `@source` adds paths. With one Vite root over all examples, each example's CSS would get utilities for classes found in every example (bloat; no theme leak). Per-example Vite root, or `@import "tailwindcss" source("./")`/`source(none)` per example, scopes it.
- `index.html`'s `/src/main.tsx` is root-absolute: under a shared root it must become relative or `/FormBuilder/src/main.tsx`.

Options:
- **A. Multi-page, one config at the package root.** `root` = package root, `input` = each `*/index.html`. One `vite` / `vite build` for all; URLs `/FormBuilder/`, `/hosted-app/`. Needs: per-example `source(...)` on Tailwind import; root-absolute script paths rewritten; rolldown may emit shared chunks (React, `istalang/live`) across examples in `build`; one plugin set for all (a non-React example or per-example `define`/proxy must be conditional); hosted-app's backend proxy (`server.proxy`) lives in the shared config.
- **B. One shell page routing to examples.** Single `index.html` + router; each example a lazy chunk. Examples share one document, `<html>` classes (dark toggle), global CSS order, and one `main.tsx` — weakest isolation (two Tailwind outputs land in one page; `:root` variables collide, e.g. `--fb-*` vs another example's).
- **C. Per-example Vite configs.** `examples/<x>/vite.config.ts` each, run with `vite <x>` / `vite build <x>` or `--config`. Vite root = example folder → Tailwind auto-scan isolated, `/src/main.tsx` unchanged, separate builds, per-example plugins/proxy. Duplicate config bodies unless…
- **D. C + a shared config factory.** `examples/<shared>/vite.ts` exports e.g. `exampleConfig(dir, overrides)` (react, tailwind, buffer/util aliases, NODE_DEBUG) and each example's `vite.config.ts` is one call plus its own extras (hosted-app's backend proxy). `styling.test.ts`'s `build({ root: app })` keeps finding the example's config.
- Note for C/D with root-level `examples/<shared>/` folder: `test/examples.slow.test.ts` treats every top-level folder of `examples/` as a project.

## 5. Node backend precedent (`.ts` under Node)

- `engines.node ">=22.18.0"` — type stripping on by default.
- Root scripts: `"profile:analyze": "node scripts/profile/analyze.ts"`, `"profile:allocations": "node scripts/profile/allocations.ts"`, `"profile": "… node --import ./scripts/profile/from-dist.ts scripts/profile/toolchain.ts"`, `"rewrite": "node --import ./scripts/ista-text-hook.ts scripts/rewrite/main.ts"` (a loader hook for `.ista` text imports).
- FormBuilder `generate`: `node form-builder/generator/generate.ts …`; `examples.slow.test.ts` runs it the same way ("run as its users run it (Node's type stripping, the built formatter)"); it imports `istalang/formatter` → `node_modules/istalang` → `dist/` (build required).
- `examples/hosted-app/run.mjs` imports `../../dist/runtime/host/index.js` etc. by URL (plan.md forbids `dist/` paths after the port); `build.sh` calls `ista` from PATH and symlinks `<out>/node_modules/istalang` to the checkout.
- Constraints: Node type stripping needs `.ts` extensions in relative imports, erasable syntax only (root tsconfig has `erasableSyntaxOnly`; FormBuilder's doesn't), no `.tsx`/JSX, and won't strip files whose path is under `node_modules` (workspace links resolve to real paths, so fine).

## 6. Quality notes

- **Typecheck gaps**: `form-builder/generator/**` is typechecked by nothing (not in root or FormBuilder tsconfig include, not imported by included files) and its lint is off; schema only by the ad-hoc `tsc --ignoreConfig` in `examples.slow.test.ts`. The example's `tsc -p .` runs only in the slow tier, not in `npm run typecheck`.
- **Cohesion**: covers 0 example files (root tsconfig). design.md's premise is wrong.
- **Root typecheck reads `dist/`**: via `bench-programs.test-kit.ts` → FormBuilder `form-session.ts` → `istalang/live` types; verify typechecks before it builds.
- **Root → example coupling**: `src/live/bench-programs.test-kit.ts` imports example TS by relative path; `scripts/profile/inputs.ts` hard-codes the folder; 4 files hard-code relative depths back to repo root (`../../../test/timeouts.ts`, `../../../../dist/cli/main.js`, `../../../../src/project/…`).
- **Duplicated folder constants**: FormBuilder's folder is computed in `test/form-builder.ts`, `scripts/profile/inputs.ts`, `src/sample.slow.test.ts`, `src/styling.test.ts`, `generate.slow.test.ts` (5 homes).
- **Exceptions existing only because FormBuilder is its own package**: devDeps `vitest`, `fast-check` repeated at root versions; knip `workspaces["examples/FormBuilder"]` block; `server.fs.allow: ['../..']` (redundant with Vite's workspace-root default); `istalang: file:../..` dep.
- **Biome overrides are per-folder paths**: 8 of 15 entries repeat `examples/FormBuilder/…`; most are generic to any React/Tailwind example (could key on `examples/**/*.css`, `examples/**/main.tsx`, `examples/**/vite.config.ts`, `**/*.live.js` importers).
- **`examples.slow.test.ts`**: hosted-app "checks with no error" is vacuous (no root manifest → empty program); `leave` is never `ista check`ed there; package discovery is one level deep; every `examples/` subfolder is assumed an example.
- **knip** already fails on hosted-app's 8 `.mjs` files (unused files) in the main checkout.
- **`styling.test.ts`** uses deprecated `rollupOptions`.
- **What breaks on a move** (if `package.json` moves up but each example folder and its `package.ista` stay put): workspace path + lockfile, `istalang: file:` depth, knip workspace key, `sample.slow.test.ts`'s `npm run build:forms` cwd (npm would resolve the shared package's scripts), FormBuilder scripts' relative globs, `tscInFormBuilder('-p', '.')`, `styling.test.ts` config discovery (only if the config moves). `/pkg/` keys, golden data, extern keys, `test/forms-library` links stay valid as long as `examples/FormBuilder/package.ista` stays. Moving example folders one level deeper additionally breaks every [path]/depth reference above.
