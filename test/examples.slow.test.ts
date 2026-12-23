/**
 * The example projects (examples/) check with no error and every test module of theirs passes under
 * `ista test`, each run in its package as its author runs it (a project of several packages, such as
 * hosted-app, checks and tests each package where it stands), one module a test so that no test
 * compiles a whole project's suites, each project holding one at least: they show the language as it
 * stands, so a change to it that breaks one fails here rather than leaving the example to rot. A
 * test module declaring no suite only helps those importing it (§18), so it is run through them.
 * FormBuilder's forms also run through their live functions as their hosts start them (`ista run
 * --host`): a suite's tests are ista code, which calls nothing live. Its generator, run as its
 * users run it (Node's type stripping, the built formatter), gives the generated modules checked
 * in, so they never drift from it, and its schema's types pass the type tests beside them; the rest
 * of the examples' TypeScript is the root `typecheck`'s (examples/tsconfig.json). The examples are
 * those examples/examples.ts finds, as their hosting serves them.
 *
 * Each package is loaded and checked once for the file, and its test modules compile from those checks.
 */

import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execPath } from 'node:process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { exampleFolders } from '../examples/examples.ts';
import { ista, istaWith } from '../src/cli/cli.test-kit.ts';
import { loadedSideRunner } from '../src/cli/compile-entry.ts';
import { checkerOf, diagnose, suitesOf } from '../src/compiler/compile.ts';
import { projectModuleId } from '../src/compiler/program/module-ids.ts';
import { isError } from '../src/foundation/diagnostics/diagnostic.ts';
import { renderDiagnostics } from '../src/foundation/diagnostics/render.ts';
import { sourceExtension } from '../src/foundation/language/names/source-files.ts';
import { testModuleSuffix } from '../src/foundation/language/well-known/testing.ts';
import { memo } from '../src/foundation/structures/memo/index.ts';
import { holdsManifestIn } from '../src/project/package-root.ts';
import { loadProject, type Project } from '../src/project/project.ts';
import { diskFiles } from '../src/project/project-files.ts';
import { findProjectSources, findSources } from '../src/project/sources.ts';
import { formBuilder, sampleForm, sampleForms } from './form-builder.ts';
import { longTestTimeout } from './timeouts.ts';

const examples = fileURLToPath(new URL('../examples/', import.meta.url));
const tsc = fileURLToPath(new URL('../node_modules/typescript/bin/tsc', import.meta.url));

const projects = exampleFolders(examples);

/**
 * A package of an example: the example itself when it has a manifest, else each folder of it, or of
 * one of its folders, that has one (hosted-app's `ista/<package>`).
 */
interface ExamplePackage {
  readonly project: string;
  readonly folder: string;
}

/** A test module of an example, and the package folder `ista test` runs it in. */
interface ExampleSuite extends ExamplePackage {
  readonly module: string;
}

/** The packages of example project `name`, as `ista check` and `ista test` run in them. */
function packagesOf(name: string): readonly ExamplePackage[] {
  const root = `${examples}${name}`;
  const holdsManifest = holdsManifestIn(diskFiles);
  const foldersIn = (folder: string) =>
    readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(folder, entry.name));
  const folders = holdsManifest(root)
    ? [root]
    : foldersIn(root).flatMap((folder) =>
        holdsManifest(folder) ? [folder] : foldersIn(folder).filter(holdsManifest),
      );
  return folders.map((folder) => ({ project: name, folder }));
}

const sideRunner = await loadedSideRunner();
const loaded = new Map<string, Project>();

/**
 * The example package in `folder` as `ista check` run in it loads it, its checks starting from the
 * package's loaded before it: the std and the packages they share are checked once.
 */
function examplePackage(folder: string): Project {
  return memo(loaded, folder, () => {
    const previous = [...loaded.values()].at(-1)?.program;
    const project = loadProject(folder, findProjectSources(folder), { sideRunner, previous });
    checkerOf(project.program, { previous, tentative: true });
    return project;
  });
}

/** The test modules of example project `name` declaring a suite, each in its package. */
function suiteModulesOf(name: string): readonly ExampleSuite[] {
  return packagesOf(name).flatMap(({ project, folder }) => {
    const { program } = examplePackage(folder);
    const checker = checkerOf(program);
    const declaring = new Set(
      suitesOf(program, checker).map(({ declaration }) => checker.moduleOf(declaration)),
    );
    return findSources(folder, testModuleSuffix)
      .map((file) => relative(folder, file))
      .filter((module) => declaring.has(projectModuleId(module.slice(0, -sourceExtension.length))))
      .map((module) => ({ project, folder, module }));
  });
}

/** What the example package in `folder` couldn't load, and the errors it reports. */
function checked(folder: string) {
  const { program, unloadable } = examplePackage(folder);
  return { unloadable, errors: renderDiagnostics(diagnose(program), isError) };
}

const clean = { unloadable: [], errors: [] };

/** How tsc ends, run with `args` in FormBuilder's folder. */
function tscInFormBuilder(...args: readonly string[]) {
  const run = spawnSync(execPath, [tsc, ...args], { cwd: formBuilder, encoding: 'utf8' });
  return { code: run.status, out: run.stdout, err: run.stderr };
}

const cleanRun = { code: 0, out: '', err: '' };

describe('the examples', () => {
  it.each(projects.flatMap(packagesOf).map(({ folder }) => relative(examples, folder)))(
    '%s checks with no error',
    { timeout: longTestTimeout },
    (folder) => {
      expect(checked(join(examples, folder))).toEqual(clean);
    },
  );

  it.each(projects)('%s holds suites', (name) => {
    expect(suiteModulesOf(name)).not.toEqual([]);
  });

  it.each(projects.flatMap(suiteModulesOf))(
    '$project passes $module',
    {
      timeout: longTestTimeout,
    },
    async ({ folder, module }) => {
      const { code, err } = await istaWith(
        { localRepositories: true, snapshot: examplePackage(folder).program },
        folder,
        'test',
        module,
      );
      expect({ code, err }).toEqual({ code: 0, err: '' });
    },
  );

  it('FormBuilder schema types (form-spec.ts and its type tests) pass tsc --strict', () => {
    expect(
      tscInFormBuilder(
        '--ignoreConfig',
        '--strict',
        '--lib',
        'es2024',
        '--types',
        '--noEmit',
        'form-builder/schema/form-spec.ts',
        'form-builder/schema/form-spec.test.ts',
      ),
    ).toEqual(cleanRun);
  });

  it.each(sampleForms())('FormBuilder generates $generated from its JSON', (form) => {
    const run = spawnSync(execPath, ['form-builder/generator/generate.ts', form.json], {
      cwd: formBuilder,
      encoding: 'utf8',
    });
    expect({ code: run.status, err: run.stderr }).toEqual({ code: 0, err: '' });
    expect(run.stdout).toBe(readFileSync(`${formBuilder}${form.generated}`, 'utf8'));
  });

  it('FormBuilder serves and validates the order form through its live functions', {
    timeout: longTestTimeout,
  }, async () => {
    const { demo, host } = sampleForm('order');
    const run = await ista(formBuilder, 'run', '--host', host, demo);
    expect({ code: run.code, err: run.err }).toEqual({ code: 0, err: '' });
    const [served, empty, hidden] = (JSON.parse(JSON.parse(run.out)) as string[]).map(
      (text) => JSON.parse(text) as unknown,
    );
    expect(served).toEqual({
      _type: 'Ok',
      value: {
        city: 'ber',
        country: 'de',
        items: [{ qty: 2, sku: 'sku-1' }],
        note: null,
        payment: { tag: 'card', value: { card: { last4: '1234' }, wire: null } },
      },
    });
    expect(empty).toEqual({
      _type: 'Err',
      error: { n2: ['Required'], n4: ['Minimum items is 1'], n9: ['Required'] },
    });
    expect(hidden).toMatchObject({
      _type: 'Ok',
      value: { note: null, payment: { value: { card: { last4: '1234' }, wire: null } } },
    });
  });

  it('FormBuilder serves and validates the supplier form through its live functions', {
    timeout: longTestTimeout,
  }, async () => {
    const { demo, host } = sampleForm('supplier');
    const run = await ista(formBuilder, 'run', '--host', host, demo);
    expect({ code: run.code, err: run.err }).toEqual({ code: 0, err: '' });
    const [served, valid, empty, hidden] = (JSON.parse(JSON.parse(run.out)) as string[]).map(
      (text) => JSON.parse(text) as Record<string, unknown>,
    );
    expect(served).toMatchObject({
      confirmEmail: 'a@b.de',
      company: { legalForm: 'sole', capital: null, address: { zip: '10115' } },
      prices: [
        { sku: 'p1', name: 'Widget', amount: 1.5, regions: ['eu'] },
        { sku: 'p2', name: 'Gadget', amount: 2.5, regions: ['eu'] },
      ],
      history: [{ note: 'first' }, { note: null }], // an empty text is no answer
      extra: '{"answer":"yes"}',
    });
    const data = {
      company: { capital: null, city: 'ber', address: { street: 'Main 1' } },
      contacts: [{ name: 'Ada', primary: true, card: { phone: '+49 30 1234' } }],
      creditLimit: 5000,
      prices: [
        { sku: 'p1', amount: 1.5 },
        { sku: 'p2', amount: 2.5 },
      ],
      payment: { tag: 'card', value: { card: { holder: 'Ann', last4: '1234' } } },
      delivery: { tag: 'standard', value: { standard: { window: 'am' }, express: null } },
      score: 60,
      confirmEmail: null, // a local value: validated, not output
    };
    expect(valid).toMatchObject({ _type: 'Ok', value: data });
    expect(empty).toMatchObject({
      _type: 'Err',
      error: {
        n6: ['Required'],
        n30: ['Minimum items is 1'],
        n64: ['Mark one contact as primary'],
      },
    });
    expect(hidden).toMatchObject({ _type: 'Ok', value: data });
  });
});
