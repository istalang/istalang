/**
 * What every profiling script measures, in one place:
 * - The built modules: imported as their `src/` paths, loaded from `dist/` (from-dist.ts).
 * - The form builder with a synthetic `main` entry, since the prototype declares none.
 * - A test module repeated to scale, each copy's declarations renamed so the copies don't clash.
 * - The programs a whole check or compile is measured on: the form builder, the std test modules,
 *   every std module, a scaled test module, each corpus program, and each hosted-app package.
 * - The edits an editor's re-check is measured on: each a module's text as opened, and a change to
 *   one function's body, toggled.
 */

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ModuleId } from '../../src/compiler/program/module-ids.ts';
import { projectModuleId } from '../../src/compiler/program/module-ids.ts';
import type { LocatedModule, Program } from '../../src/compiler/program/program.ts';
import { buildProgram } from '../../src/compiler/program/program.ts';
import type { Workspace } from '../../src/editor/language-service/workspace.ts';
import { languageModules } from '../../src/foundation/language/well-known/index.ts';
import { loadProject } from '../../src/project/project.ts';
import { findProjectSources, findSources } from '../../src/project/sources.ts';
import { testSideRunner } from '../../src/runtime/host/side-program.test-kit.ts';
import { stdModuleSources } from '../../src/stdlib/std-sources.ts';
import { stdEnvironment } from '../../src/stdlib/stdlib-loader.ts';
import { programRunning } from '../../test/main-runs.test-kit.ts';

export const repoRoot = resolve(import.meta.dirname, '../..');
export const formBuilderDir = resolve(repoRoot, 'examples/FormBuilder');
export const hostedAppDir = resolve(repoRoot, 'examples/hosted-app');
const stdDir = resolve(repoRoot, 'src/stdlib');
const decimalTestsPath = resolve(stdDir, 'decimal/decimal.test.ista');

const declaredName =
  /^(?:(?:extern|shared|sendable|live|ista|async) )*(?:fn|struct|enum|type|const|trait) (?<name>[A-Za-z_]\w*)\b(?!\.)/gmu;

/** `text`'s imports once, then its other lines `times` over, each copy's declarations suffixed. */
export function repeated(text: string, times: number): string {
  const lines = text.split('\n');
  const imports = lines.filter((line) => line.startsWith('from '));
  const rest = lines.filter((line) => !line.startsWith('from ')).join('\n');
  const declared = [...rest.matchAll(declaredName)]
    .map((match) => match.groups?.name ?? '')
    .filter((name, index, all) => all.indexOf(name) === index);
  const copies = Array.from({ length: times }, (_, copy) =>
    declared.reduce(
      (renamed, name) => renamed.replaceAll(new RegExp(`\\b${name}\\b`, 'gu'), `${name}${copy}`),
      rest,
    ),
  );
  return [...imports, ...copies].join('\n');
}

/** The std decimal tests, whose overloaded arithmetic makes a call-heavy module to scale. */
export function decimalTests(): string {
  return readFileSync(decimalTestsPath, 'utf8');
}

/** The form builder's synthetic entry: a `main` reaching both generated forms. */
export function formBuilderEntry(): {
  readonly mainId: ModuleId;
  readonly mainBuffer: LocatedModule;
} {
  const mainId = projectModuleId('main-entry');
  const mainLines = [
    programRunning(
      'Int',
      'const _f1 = sup.supplierForm\nconst _f2 = ord.orderForm\n0',
      "from './src/forms/supplier/supplier.gen' import * as sup",
      "from './src/forms/order/order.gen' import * as ord",
    ),
    '',
  ];
  return {
    mainId,
    mainBuffer: {
      id: mainId,
      label: 'main-entry.ista',
      read: () => mainLines.join('\n'),
    },
  };
}

/** The form builder's program with its synthetic entry, and that entry's id. */
export function formBuilderProgram(): { readonly program: Program; readonly mainId: ModuleId } {
  const { mainId, mainBuffer } = formBuilderEntry();
  const { program } = loadProject(formBuilderDir, findProjectSources(formBuilderDir), {
    sideRunner: testSideRunner,
    buffers: [mainBuffer],
  });
  return { program, mainId };
}

/** hosted-app's packages, by folder under it: the kit, then each app. */
export function hostedAppPackages(): readonly string[] {
  const apps = readdirSync(resolve(hostedAppDir, 'ista'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `ista/${entry.name}`);
  return ['uikit', ...apps];
}

/** The hosted-app package in folder `name`, loaded as `ista check` run in it loads it. */
export function hostedAppProgram(name: string): Program {
  const folder = resolve(hostedAppDir, name);
  return loadProject(folder, findProjectSources(folder), { sideRunner: testSideRunner }).program;
}

/**
 * An edit an editor's re-check is timed on: the module at `file` in hosted-app package `pkg`,
 * opened as `open` makes its text, and `from` in it changed to `to` and back.
 */
export interface Edit {
  readonly pkg: string;
  readonly file: string;
  readonly open: (text: string) => string;
  readonly from: string;
  readonly to: string;
}

/** `teamView`'s head, its clause written or not (a baseline before §6.1's inference writes it). */
const teamViewHead = /fn teamView\(p: TeamProps\)[^\n]*:\n/u;

/** `team.ista`'s text with a call to `_note` first in `teamView`, and `_note` as `body` declares it. */
const withNote = (body: string) => (text: string) => {
  if (!teamViewHead.test(text)) {
    throw new Error(
      "teamView's head moved: the note edit would no longer measure caller re-solving",
    );
  }
  return `${text.replace(teamViewHead, (head) => `${head}  const _n = _note()\n`)}\nfn _note():${body}\n`;
};

/**
 * Edits inside one body of hosted-app's leave app. Inferring `using` clauses (§6.1) shows in what
 * an edit re-checks: a body whose clause is inferred is checked twice (`caller`), and an edit
 * changing a callee's inferred clause re-solves its callers' (`clause` against `body`, the same
 * callee's edit that keeps its clause).
 */
export const leaveEdits = {
  caller: {
    pkg: 'ista/leave',
    file: 'balances/team.ista',
    open: (text) => text,
    from: 'Searching',
    to: 'Looking',
  },
  plain: {
    pkg: 'ista/leave',
    file: 'balances/days-left.ista',
    open: (text) => text,
    from: 'days.left * 100',
    to: 'days.left * 101',
  },
  body: {
    pkg: 'ista/leave',
    file: 'balances/team.ista',
    open: withNote(' 0'),
    from: 'fn _note(): 0',
    to: 'fn _note(): 1',
  },
  clause: {
    pkg: 'ista/leave',
    file: 'balances/team.ista',
    open: withNote(' 0'),
    from: 'fn _note(): 0',
    to: 'fn _note():\n  const _kept = state(0)\n  0',
  },
} satisfies Record<string, Edit>;

/**
 * An edit toggled in `workspace`, one step a call: `module`'s text set to `edited`, then back to
 * `text` on the next, its diagnostics read each time, as an editor's re-check after an edit.
 */
export function togglingEdit(
  workspace: Workspace,
  module: ModuleId,
  text: string,
  edited: string,
): () => void {
  let next = edited;
  return () => {
    workspace.write(module, next);
    workspace.diagnosticsOf(module);
    next = next === edited ? text : edited;
  };
}

/** Every std test module, as `ista test` loads them. */
export function stdTestsProgram(): Program {
  return loadProject(repoRoot, findSources(stdDir, '.test.ista'), { sideRunner: testSideRunner })
    .program;
}

/** One module of `text` named `name`, over the std library; a test module when `isTest`. */
export function programOf(
  name: string,
  text: string,
  isTest: boolean,
  previous?: Program,
): Program {
  const id = projectModuleId(name);
  return buildProgram(
    {
      roots: [{ id, label: `${name}.ista`, isTest, read: () => text }],
      ...stdEnvironment(),
    },
    previous,
  );
}

/** A program importing every std module, so each one is loaded and can be checked whole. */
export function everyStdProgram(): Program {
  const imports = Object.keys(stdModuleSources)
    .filter((name) => name !== languageModules.prelude)
    .map((name) => `from '/std/${name}' import * as ${name}`);
  return programOf('main', imports.join('\n'), false);
}

/** Every conformance module's path, one module per file. */
export function corpusPaths(): readonly string[] {
  return findSources(resolve(repoRoot, 'test/conformance'), '.ista');
}

/** The program of the corpus file at `path`, loaded as `ista check` would. */
export function corpusProgram(path: string): Program {
  return loadProject(resolve(path, '..'), [path], { sideRunner: testSideRunner }).program;
}
