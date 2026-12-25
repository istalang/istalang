/**
 * The module paths completion offers in an import's path, in a project the file loader reads: by
 * one segment from the importer's folder or a root, the starts of a path before any `/`, and,
 * over any text written so far, hostile included, exactly the modules that load by the path they
 * complete, the importer aside, and the folders that go on with more.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  isStdModuleId,
  type ModuleId,
  stdNameOf,
} from '../../../../../compiler/program/module-ids.ts';
import { inOnePackage, isInternalModule } from '../../../../../compiler/program/modules.ts';
import {
  buildProgram,
  type LocatedModule,
  type Program,
} from '../../../../../compiler/program/program.ts';
import { moduleIdIn } from '../../../../../project/file-loader.test-kit.ts';
import { fileLoader, locateFile } from '../../../../../project/file-loader.ts';
import { noPackages } from '../../../../../project/packages/package-layout.ts';
import type { ProjectFiles } from '../../../../../project/project-files.ts';
import {
  importableStdModules,
  stdEnvironment,
  stdlibLoader,
} from '../../../../../stdlib/stdlib-loader.ts';
import { completionsAt } from '../../index.ts';

const root = '/p';
const project = [
  'purchase/approve',
  'purchase/reject',
  'purchase/rules/limits',
  'tools',
  'tools.test',
  'a b',
];
/** The project's files that are modules: no path segment holds a space. */
const modules = project.filter((name) => !name.includes(' '));
const fileOf = (name: string) => `/p/${name}.ista`;

const loaders = [
  stdlibLoader(),
  fileLoader({ root, cwd: root, packages: noPackages }, filesWith('tools', '')),
];

/** The project's files, `importer`'s holding `importerText`. */
function filesWith(importer: string, importerText: string): ProjectFiles {
  const texts = new Map(
    project.map((name) => [fileOf(name), name === importer ? importerText : '']),
  );
  return {
    isFile: (path) => texts.has(path),
    read: (path) => texts.get(path) ?? '',
    resolvedPath: () => undefined,
  };
}

let previous: Program | undefined;

/** `text` in single quotes. */
const quoted = (text: string) => `'${text}'`;

/** The paths offered at the end of `written`, the path's text in an import of `importer`. */
function offeredAt(
  written: string,
  importer = 'purchase/approve',
): readonly { readonly name: string; readonly kind: string }[] {
  // Quoted apart from the import's words, so the path written is the test's input, which no
  // rewrite of the repository's import paths takes for one of its own.
  const text = `from ${quoted(written)} import a\n`;
  const files = filesWith(importer, text);
  previous = buildProgram(
    {
      roots: modules.flatMap(
        (name) => locateFile(fileOf(name), { root, cwd: root, packages: noPackages }, files) ?? [],
      ),
      ...stdEnvironment([fileLoader({ root, cwd: root, packages: noPackages }, files)]),
    },
    previous,
  );
  const module: ModuleId = moduleIdIn(fileOf(importer), root);
  const offset = text.indexOf("'") + 1 + written.length;
  return completionsAt(previous, module, offset, { stdModules: importableStdModules }).items;
}

const importerId = moduleIdIn(fileOf('purchase/approve'), root);

/** The module `path`, written in the module `purchase/approve`, names, as a loader finds it. */
function loaded(path: string): LocatedModule | undefined {
  return loaders.map((load) => load(path, importerId)).find((module) => module !== undefined);
}

/** Whether `path`, written in the module `purchase/approve`, names a module a loader finds. */
function loads(path: string): boolean {
  return loaded(path) !== undefined;
}

/** Every name a path may go on with here: the project's folders and modules, and the std's. */
const nextNames = [
  ...new Set([
    ...modules.flatMap((name) => name.split('/')),
    ...importableStdModules,
    'prelude',
    'pkg',
    'std',
  ]),
];

/**
 * Whether `path` names a module an import of `purchase/approve` may name: not itself, nor the
 * prelude, nor a module internal to another package.
 */
function namesImportable(path: string): boolean {
  const module = loaded(path);
  return (
    module !== undefined &&
    module.id !== importerId &&
    (!isInternalModule(module.id) || inOnePackage(importerId, module.id)) &&
    (!isStdModuleId(module.id) || importableStdModules.includes(stdNameOf(module.id) ?? ''))
  );
}

/**
 * Whether `path` is a folder holding a project module, at any depth: the module loads through it.
 */
function holdsModule(path: string): boolean {
  return modules.some((name) => {
    const parts = name.split('/');
    const id = moduleIdIn(fileOf(name), root);
    return parts.some(
      (_part, start) => start > 0 && loaded(`${path}/${parts.slice(start).join('/')}`)?.id === id,
    );
  });
}

const names = (written: string, importer?: string) =>
  offeredAt(written, importer).map(({ name }) => name);

const piece = fc.constantFrom(
  '.',
  '..',
  '',
  'purchase',
  'rules',
  'tools',
  'pkg',
  'std',
  'a:b',
  'x\\y',
  '#?',
  '/',
);
/** What would end the path's string, or escape in it. */
const endsString = /['\n\r\\]/u;

/** Texts written in a path so far: pieces of paths, hostile ones included, or any text. */
const writtenTexts = fc.oneof(
  fc.array(piece, { maxLength: 5 }).map((pieces) => pieces.join('/')),
  fc.string({ maxLength: 10 }).filter((text) => !endsString.test(text)),
);

describe('module paths in an import', () => {
  it("go on from the importer's folder by one segment, never out of the package", () => {
    expect(names('./')).toEqual(['reject', 'rules/']);
    expect(names('./rules/')).toEqual(['limits']);
    expect(names('../')).toEqual(['purchase/', 'tools']);
    expect(names('../../')).toEqual([]);
    expect(names('./nowhere/')).toEqual([]);
    expect(names('./')).toEqual(['reject', 'rules/']);
  });

  it('go on from a root, reading `.` and `..` by position', () => {
    expect(names('/', 'tools')).toEqual(['pkg/', 'std/']);
    expect(names('/pkg/purchase/', 'tools')).toEqual(['approve', 'reject', 'rules/']);
    expect(names('/pkg/purchase/rules/')).toEqual(['limits']);
    expect(names('/pkg/purchase/../')).toEqual(['purchase/', 'tools']);
    expect(names('/pkg/../../')).toEqual([]);
    expect(names('purchase/')).toEqual([]);
  });

  it("start a path before any `/`, and offer the std modules under `/std`, `testing` in a test module's alone", () => {
    expect(names('', 'tools')).toEqual(['./', '../', '/']);
    const offered = names('/std/', 'tools');
    expect(offered).toEqual(expect.arrayContaining(['time', 'json', 'inbox']));
    expect(offered).not.toContain('testing');
    expect(offered).not.toContain('prelude');
    expect(names('/std/', 'tools.test')).toContain('testing');
    expect(names('/pkg/purchase/', 'tools')).not.toContain('time');
  });

  it('offer, over any text written, modules that load and folders that go on', () => {
    fc.assert(
      fc.property(writtenTexts, (text) => {
        const folder = text.slice(0, text.lastIndexOf('/') + 1);
        const goesNowhere = ({ name, kind }: { readonly name: string; readonly kind: string }) =>
          kind === 'folder'
            ? offeredAt(`${folder}${name}`).length === 0
            : kind !== 'module' || !loads(`${folder}${name}`);
        expect(offeredAt(text).filter(goesNowhere)).toEqual([]);
      }),
      {
        numRuns: 60,
        examples: [
          ['./'],
          ['../'],
          [''],
          ['//'],
          ['http://[/'],
          ['/'],
          ['/pkg/purchase/../'],
          ['a:b/'],
        ],
      },
    );
  });

  it('offer, over any text written, every module that loads by one name more, and its folders', () => {
    fc.assert(
      fc.property(writtenTexts, (text) => {
        const folder = text.slice(0, text.lastIndexOf('/') + 1);
        const offered = names(text);
        const expected = nextNames.flatMap((name) => [
          // `testing` and a test module are a test module's to import alone (§18), as the binder
          // refuses them (program/import-rules.ts `importRefusal`).
          ...(namesImportable(`${folder}${name}`) && name !== 'testing' && !name.endsWith('.test')
            ? [name]
            : []),
          ...(holdsModule(`${folder}${name}`) ? [`${name}/`] : []),
        ]);
        expect(expected.filter((name) => !offered.includes(name))).toEqual([]);
      }),
      {
        numRuns: 60,
        examples: [['./'], ['../'], [''], ['/pkg/purchase/'], ['./rules/'], ['/'], ['/std/']],
      },
    );
  });
});
