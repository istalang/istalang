/**
 * The one-way run-path rules (docs/reuse/testing.md), held mechanically, each shown to catch every
 * spelling it bans before it scans the sources:
 *
 * - a TS test spells the live `main` that runs ista code through `test/main-runs.test-kit.ts` alone,
 *   so the runtime's import and the context run appear in no other TS file (`.ista` files are
 *   programs, which write both);
 * - a snippet checked as `main.ista` beside the std is diagnosed by the checker's kit alone
 *   (`diagnosedMain`, `codesOf`), never by a `diagnosedAt` over a `stdProgramOf` of a test's own;
 * - a test builds a test module's tests through the batched primitive alone (the main-runs kit's
 *   `testDefinitionOf`), and the corpus sweep builds a suite project on disk as `ista test` does;
 * - a test's codes reader (a function named for codes) reads them through the one reader,
 *   `codesIn` (or the checker kit's `codesOf` over it), never mapping diagnostics by hand;
 * - a corpus sweep check observes a program's run through `observedWith` (../sweep/swept.ts), its
 *   compile's start and Definition or one lowered again; only the formatting check, which compiles
 *   the program's formatted text, a program of its own, observes that one itself;
 * - an editor sweep module opens no language server or workspace: the editor corpus slices open
 *   one each, shared by every sweep (test/editor-sweeps.test.ts holds which files are sweeps).
 *
 * Which tests may call `startToEnd` stays a review rule: a test reading what only a host shows
 * (its store's commits, a wake, an instance's logs, a Definition run as given) needs it, and no
 * import or folder tells such a test from one that only wants a run's value.
 */

import { globSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../', import.meta.url);

// `scripts/` holds tools rewriting `.ista` programs, whose text they write as programs do; this
// file writes each banned spelling, to show its rule catches it.
const sources = globSync('{src,test}/**/*.ts', { cwd: root })
  .filter((path) => path !== 'test/run-path.test.ts')
  .map((path) => ({ path, text: readFileSync(new URL(path, root), 'utf8') }));

/** A test's or a test kit's file name. */
const testFile = /\.test(?:-kit)?\.ts$/u;

/** Whether `path` is test code: a test, a test kit, or anything under `test/`. */
const isTestCode = (path: string) => testFile.test(path) || path.startsWith('test/');

/** A program of `main` beside the std, as a test writes one: `'main.ista': …`, `main: …` or `{ main }`. */
const stdMain = String.raw`stdProgramOf\(\{\s*(?:'main(?:\.ista)?'\s*:|main\s*[:,}])`;

/** The key a snippet's diagnostics are read at. */
const mainKey = String.raw`\s*,\s*'main(?:\.ista)?'`;

interface Rule {
  /** The one file allowed what the rule bans. */
  readonly allowed: readonly string[];
  /** What it bans, found in a file's text; the first spelling found, or undefined. */
  readonly found: (text: string) => string | undefined;
  /** Each spelling it bans, which `found` must catch. */
  readonly banned: readonly string[];
  /** The sources it reads, every one unless it says. */
  readonly reads?: (path: string) => boolean;
}

/** The first match of any of `patterns` in `text`. */
const firstOf =
  (...patterns: readonly RegExp[]) =>
  (text: string) =>
    patterns.map((each) => each.exec(text)?.[0]).find((found) => found !== undefined);

/** A snippet diagnosed in place: over its program as written, or over a name bound to it. */
function snippetDiagnosis(text: string): string | undefined {
  const bound = [...text.matchAll(new RegExp(String.raw`const (\w+) = ${stdMain}`, 'gu'))].map(
    ([, name]) => new RegExp(String.raw`diagnosedAt\(\s*${name}${mainKey}`, 'u'),
  );
  return firstOf(new RegExp(String.raw`diagnosedAt\(\s*${stdMain}`, 'u'), ...bound)(text);
}

/** A function named for codes, declared or bound, its body up to its end. */
const codesReader =
  /(?:function \w*[Cc]odes\w*\(|const \w*[Cc]odes\w* = (?:\([^)]*\)|\w+)(?::[^=]*)? =>)(?<body>[\s\S]*?)(?:\n\}|;\n)/gu;

/** A body reading a diagnostic's code. */
const readsCode = /\.code\b|\{ code \}/u;

/** A body reading codes through the one reader. */
const readsThroughKit = /\bcodes(?:In|Of)\(/u;

/** A codes reader whose body reads codes but not through `codesIn` or `codesOf`. */
function handRolledCodes(text: string): string | undefined {
  return [...text.matchAll(codesReader)].find(
    ({ groups: { body = '' } = {} }) => readsCode.test(body) && !readsThroughKit.test(body),
  )?.[0];
}

const rules: Readonly<Record<string, Rule>> = {
  'spells the live main running ista code in the main-runs kit alone': {
    allowed: ['test/main-runs.test-kit.ts'],
    found: firstOf(
      /from\s*\\?['"]\/std\/runtime\\?['"]\s*import\s*\*\s*as\s+\w+/u,
      /\w+\.run\(\s*\w+\.id\(\s*\)\s*\)/u,
    ),
    banned: [
      "from '/std/runtime' import * as runtime",
      'from \\"/std/runtime\\" import * as rt',
      'await rt.run( rt.id() ) _main()',
    ],
  },
  'diagnoses a main snippet beside the std in the checker kit alone': {
    allowed: ['src/compiler/checker/check.test-kit.ts'],
    found: snippetDiagnosis,
    banned: [
      "diagnosedAt(stdProgramOf({ 'main.ista': text }), 'main.ista')",
      "diagnosedAt(\n  stdProgramOf({ main: text }),\n  'main',\n)",
      "diagnosedAt(stdProgramOf({ main }), 'main')",
      "const program = stdProgramOf({ 'main.ista': text });\ndiagnosedAt(program, 'main.ista')",
      "const p = stdProgramOf({ main });\nconst { diagnostics } = diagnosedAt(p, 'main');",
    ],
  },
  'reads codes through the one codes reader': {
    allowed: [
      'src/foundation/diagnostics/diagnostic.test-kit.ts',
      'src/compiler/checker/check.test-kit.ts',
    ],
    found: handRolledCodes,
    banned: [
      'function codesOf(text: string): number[] {\n  return diagnoseModule(p, m).diagnostics.map(({ code }) => code);\n}',
      'const codesIn = (diagnostics: readonly Diagnostic[]) =>\n  diagnostics.map((each) => each.code);\n',
      'const codesOfMain = (program: Program) =>\n  bindProgram(program).diagnosticsOf(main).map(({ code }) => code);\n',
    ],
    reads: isTestCode,
  },
  "builds a test module's tests through the batched primitive alone": {
    allowed: ['test/conformance/harness/batch.ts', 'test/sweep/swept.ts'],
    found: firstOf(/\bcompileTests\(/u),
    banned: ['const compiled = compileTests(program);'],
    reads: isTestCode,
  },
  'opens a language server or workspace for the editor sweeps in their slices alone': {
    allowed: ['src/editor/lsp/editor-corpus.sweep.ts'],
    found: firstOf(
      /\b(?:connectedClient|startedClient|sharedClient|sharedCorpusClient|serveLanguage)\(/u,
      /\bnew Workspace\(/u,
    ),
    banned: [
      'const client = sharedCorpusClient();',
      'await connectedClient(corpus.directory)',
      'const { client } = await startedClient(corpus.directory);',
      'const workspace = new Workspace(projectProgramLoader(root));',
    ],
    reads: (path) => path.startsWith('src/editor/') && path.endsWith('.sweep.ts'),
  },
  'observes a program in a sweep check through observedWith alone': {
    allowed: ['test/sweep/checks/formatting.ts'],
    found: firstOf(/\bobserveCompiled\(/u),
    banned: ['await observeCompiled(definition, subject, start, observing)'],
    reads: (path) => path.startsWith('test/sweep/checks/'),
  },
};

it('reads the TS sources it checks', () => {
  expect(sources.length).toBeGreaterThan(1000);
});

describe.each(Object.entries(rules))('a TS test %s', (_, rule) => {
  it.each(rule.banned)('catches %j', (spelling) => {
    expect(rule.found(spelling)).toBeDefined();
  });

  it('is kept by every source', () => {
    const breaking = sources
      .filter(({ path }) => !rule.allowed.includes(path))
      .filter(({ path }) => rule.reads?.(path) ?? true)
      .flatMap(({ path, text }) => {
        const found = rule.found(text);
        return found === undefined ? [] : [`${path}: ${found}`];
      });
    expect(breaking).toEqual([]);
  });
});
