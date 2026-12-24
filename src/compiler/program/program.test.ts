/**
 * The loading core's own rules: which modules a program holds, that an import names exactly one
 * module, and what a rebuild reuses. Loaders are the host's: most cases use the in-memory loader,
 * whose paths are module keys verbatim, and loaders of other shapes are exercised on their own.
 * Graphs are generated where the rule is general, so the cases cover more than the shapes written.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  type Reported,
  reportedIn,
  reportedNothing,
  reportedOnce,
} from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { textOf } from '../../foundation/text/span.ts';
import { stdLiterals } from '../../stdlib/std-literals.ts';
import { diagnoseModule } from '../compile.ts';
import { spanIn } from '../syntax/tree/positions.ts';
import { programDiagnostics } from './diagnostics.ts';
import { type ModuleId, projectModuleId, stdModuleId } from './module-ids.ts';
import { modulesLoadedWith } from './modules.ts';
import {
  type Files,
  idOf,
  loadedPaths,
  memoryLoader,
  moduleAt,
  programOf,
} from './program.test-kit.ts';
import { buildProgram, type LocatedModule, type ModuleLoader, type Program } from './program.ts';

const { ambiguousImport } = programDiagnostics;

/** The label of the module each import of `key` resolved to, keyed by the import's path text. */
function resolvedImportsOf(program: Program, key: string): Record<string, string | undefined> {
  const { tree, directiveTargets: imports } = moduleAt(program, key);
  return Object.fromEntries(
    [...imports].map(([item, target]) => [
      textOf(tree.source, spanIn(tree, item.path.span)),
      program.modules.get(target)?.tree.source.path,
    ]),
  );
}

describe('loading', () => {
  it('loads everything the roots import, transitively, each module once', () => {
    const program = programOf({
      main: "from '/pkg/a' import a\nfrom '/pkg/b' import b",
      a: "from '/pkg/c' import c",
      b: "from '/pkg/c' import c",
      c: 'fn c(): 1',
      unused: 'fn u(): 1',
    });
    expect(loadedPaths(program)).toEqual(['main', 'a', 'b', 'c']);
  });

  it('follows import cycles without looping', () => {
    const program = programOf({
      a: "from '/pkg/b' import b",
      b: "from '/pkg/a' import a\nfrom '/pkg/b' import b",
    });
    expect(loadedPaths(program)).toEqual(['a', 'b']);
    expect(resolvedImportsOf(program, 'b')).toEqual({ "'/pkg/a'": 'a', "'/pkg/b'": 'b' });
  });

  it('starts from every root, each once', () => {
    const program = programOf({ a: '', b: '' }, { roots: ['b', 'a', 'b'] });
    expect(loadedPaths(program)).toEqual(['b', 'a']);
    expect(program.roots).toEqual([idOf('b'), idOf('a')]);
  });

  it('leaves an import without a path to the parser, which already reported it', () => {
    const program = programOf({ main: 'import a from' });
    expect(moduleAt(program, 'main').diagnostics).toEqual([]);
    expect(moduleAt(program, 'main').tree.diagnostics).not.toEqual([]);
  });
});

describe('a path names exactly one module', () => {
  const main = projectModuleId('modules/main');
  const library = projectModuleId('modules/library');
  const other = projectModuleId('other/library');

  function moduleOf(id: ModuleId, text = ''): LocatedModule {
    return { id, label: `<${id}>`, read: () => text };
  }

  function load(text: string, ...loaders: ModuleLoader[]): Program {
    return buildProgram({ stdLiterals, roots: [moduleOf(main, text)], loaders });
  }

  function reportedFor(program: Program): Reported | undefined {
    const module = program.modules.get(main);
    return module && reportedIn(module.tree.source, module.diagnostics);
  }

  it('leaves an import no loader answers unresolved', () => {
    const program = load("from '/pkg/nowhere' import a", () => undefined);
    expect(program.modules.get(main)?.directiveTargets.size).toBe(0);
  });

  it('accepts paths in whatever syntax a loader understands, under its own scheme', () => {
    const program = load("from 'pkg:library@2' import lib", (path) =>
      path === 'pkg:library@2' ? moduleOf(library) : undefined,
    );
    expect(program.modules.get(main)?.directiveTargets.size).toBe(1);
    expect(program.modules.has(library)).toBe(true);
  });

  it('reports a path two loaders answer with different modules, naming both', () => {
    const program = load(
      "from '/pkg/library' import lib",
      () => moduleOf(library),
      () => moduleOf(other),
    );
    const [diagnostic] = program.modules.get(main)?.diagnostics ?? [];
    expect(reportedFor(program)).toEqual(reportedOnce(ambiguousImport.code, "'/pkg/library'"));
    expect(diagnostic?.message).toContain(`<${library}>`);
    expect(diagnostic?.message).toContain(`<${other}>`);
  });

  it("takes two loaders answering with the same module as one answer, the first one's", () => {
    const program = load(
      "from '/pkg/library' import lib",
      () => moduleOf(library, 'fn open(): 1'),
      () => moduleOf(library, 'fn saved(): 1'),
    );
    expect(reportedFor(program)).toEqual(reportedNothing);
    expect(program.modules.get(library)?.tree.source.text).toBe('fn open(): 1');
  });
});

describe('reading', () => {
  it('reads each module once per build, however many imports name it', () => {
    // Paths in a host loader's own syntax: `mem:` and the module's key.
    const files = {
      main: "from 'mem:a' import a\nfrom 'mem:b' import b",
      a: "from 'mem:b' import b\nfrom 'mem:main' import main",
      b: "from 'mem:a' import a",
    };
    const reads = new Map<string, number>();
    const counting: ModuleLoader = (path) => {
      const key = path.slice('mem:'.length);
      return key in files
        ? {
            id: idOf(key),
            label: key,
            read: () => {
              reads.set(key, (reads.get(key) ?? 0) + 1);
              return files[key as keyof typeof files];
            },
          }
        : undefined;
    };
    const roots = [counting('mem:main', idOf('main'))].filter((root) => root !== undefined);
    buildProgram({ stdLiterals, roots, loaders: [counting] });
    expect(Object.fromEntries(reads)).toEqual({ main: 1, a: 1, b: 1 });
  });

  it('never reads a module whose import is ambiguous', () => {
    let read = false;
    const located = (id: ModuleId): LocatedModule => ({
      id,
      label: id,
      read: () => {
        read = true;
        return '';
      },
    });
    const main = { id: idOf('main'), label: 'main', read: () => "from '/pkg/x' import x" };
    buildProgram({
      stdLiterals,
      roots: [main],
      loaders: [() => located(idOf('one')), () => located(idOf('two'))],
    });
    expect(read).toBe(false);
  });
});

describe('a random module graph', () => {
  /** Modules 0..count-1; module i imports the indexes in imports[i], some of which don't exist. */
  const graph = fc.integer({ min: 1, max: 6 }).chain((count) =>
    fc.tuple(
      fc.constant(count),
      fc.array(fc.array(fc.nat({ max: count + 1 }), { maxLength: 3 }), {
        minLength: count,
        maxLength: count,
      }),
    ),
  );

  function filesOf(imports: readonly (readonly number[])[]): Files {
    return Object.fromEntries(
      imports.map((targets, index) => [
        `m${index}`,
        targets.map((target) => `from './m${target}' import x`).join('\n'),
      ]),
    );
  }

  function reachableFrom0(count: number, imports: readonly (readonly number[])[]): Set<number> {
    const seen = new Set([0]);
    for (const index of seen) {
      for (const target of imports[index] ?? []) {
        if (target < count) {
          seen.add(target);
        }
      }
    }
    return seen;
  }

  it('loads exactly the modules reachable from the root, and reports every missing target', () => {
    fc.assert(
      fc.property(graph, ([count, imports]) => {
        const program = programOf(filesOf(imports), { roots: ['m0'] });
        const reachable = reachableFrom0(count, imports);
        expect(new Set(program.modules.keys())).toEqual(
          new Set([...reachable].map((index) => idOf(`m${index}`))),
        );
        for (const index of reachable) {
          const targets = imports[index] ?? [];
          const { diagnostics } = moduleAt(program, `m${index}`);
          expect(diagnostics.length).toBe(targets.filter((target) => target >= count).length);
        }
      }),
    );
  });

  it('says a module loads with it exactly what a program of it alone holds', () => {
    fc.assert(
      fc.property(graph, ([, imports]) => {
        const files = filesOf(imports);
        const whole = programOf(files, { roots: Object.keys(files) });
        for (const key of Object.keys(files)) {
          const alone = programOf(files, { roots: [key] });
          expect(modulesLoadedWith(whole, idOf(key))).toEqual(new Set(alone.modules.keys()));
        }
      }),
    );
  });

  it('never throws, whatever a second loader answers', () => {
    const answer = fc.option(fc.constantFrom('m0', 'm1', 'elsewhere'), { nil: undefined });
    fc.assert(
      fc.property(graph, answer, ([, imports], key) => {
        const files = filesOf(imports);
        const extra: ModuleLoader = () =>
          key === undefined
            ? undefined
            : { id: idOf(key), label: key, read: () => files[key] ?? '' };
        const load = memoryLoader(files);
        const roots = [load('./m0', idOf('m0'))].filter((root) => root !== undefined);
        const program = buildProgram({ stdLiterals, roots, loaders: [load, extra] });
        expect(program.modules.has(idOf('m0'))).toBe(true);
      }),
    );
  });
});

describe('rebuilding from a previous snapshot', () => {
  const files = {
    main: "from '/pkg/a' import a\nfrom '/pkg/b' import b",
    a: 'fn a(): 1',
    b: 'fn b(): 2',
  };

  it('reuses every unchanged tree and re-parses the edited one', () => {
    const before = programOf(files);
    const after = programOf({ ...files, a: 'fn a(): 3' }, { previous: before });
    expect(moduleAt(after, 'main').tree).toBe(moduleAt(before, 'main').tree);
    expect(moduleAt(after, 'b').tree).toBe(moduleAt(before, 'b').tree);
    expect(moduleAt(after, 'a').tree).not.toBe(moduleAt(before, 'a').tree);
  });

  it('reuses a tree when a loader hands back equal text in a new SourceText', () => {
    const before = programOf(files);
    const after = programOf({ ...files }, { previous: before });
    expect(moduleAt(after, 'a').tree).toBe(moduleAt(before, 'a').tree);
  });

  it('parses each std module once, whatever programs hold it, while its text stays', () => {
    const std = (text: string) => {
      const id = stdModuleId('shared-by-programs');
      const located: LocatedModule = { id, label: 'std:shared-by-programs', read: () => text };
      const { modules } = buildProgram({ stdLiterals, roots: [located], loaders: [] });
      return modules.get(id)?.tree;
    };
    const first = std('fn a(): 1');
    expect(std('fn a(): 1')).toBe(first);
    expect(std('fn a(): 2')?.source.text).toBe('fn a(): 2');
  });

  it('drops a module nothing imports any more', () => {
    const before = programOf(files);
    const after = programOf({ ...files, main: "from '/pkg/a' import a" }, { previous: before });
    expect(loadedPaths(after)).toEqual(['main', 'a']);
  });
});

it('validates regex syntax against this program even when it reuses an unchanged tree', () => {
  const files = { main: 'fn f(): if false: /a(/ else: /ok/' };
  const first = programOf(files);
  expect(diagnoseModule(first, idOf('main')).diagnostics.map((d) => d.code)).toContain(
    programDiagnostics.invalidRegex.code,
  );
  const acceptAll = { ...first.stdLiterals, checkRegex: () => undefined };
  const second = programOf(files, { previous: first, stdLiterals: acceptAll });
  expect(moduleAt(second, 'main').tree).toBe(moduleAt(first, 'main').tree);
  expect(diagnoseModule(second, idOf('main')).diagnostics.map((d) => d.code)).not.toContain(
    programDiagnostics.invalidRegex.code,
  );
});
