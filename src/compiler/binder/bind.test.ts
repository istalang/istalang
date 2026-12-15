/**
 * The binder through its own API: the prelude and §20 binding cleanly; totality on broken programs;
 * reuse of unchanged modules' bindings across snapshots; and the module declaring each entity, at
 * the top level or inside a declaration. Its rules, each refusal reported once at the offending name,
 * are conformance tests (test/conformance/, under §4.1, §5.2, §7.1, §11.3, §13.1).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { brokenText } from '../../../test/broken.ts';
import namesLib from '../../../test/conformance/13-modules-and-packages/01-modules/names-lib.ista';
import namesMain from '../../../test/conformance/13-modules-and-packages/01-modules/names-main.ista';
import { specCode, specExamples } from '../../../test/spec-examples.ts';
import { reportedNothing } from '../../foundation/diagnostics/diagnostic.test-kit.ts';
import { unreachable } from '../../foundation/structures/unreachable.ts';
import { preludeModule } from '../../stdlib/stdlib-loader.ts';
import { programModule } from '../program/modules.ts';
import { idOf, moduleAt } from '../program/program.test-kit.ts';
import { nodesUnder } from '../syntax/tree/traversal.ts';
import {
  boundCorpus,
  boundReport,
  declaringName,
  entityOfName,
  preludeProgramOf,
  resolvedNames,
} from './bind.test-kit.ts';
import { bindProgram } from './bind.ts';
import { bindModule } from './module/bind-module.ts';

const corpus = { 'names-main': namesMain, 'names-lib': namesLib };

describe('valid programs bind without diagnostics', () => {
  it('the prelude', () => {
    const program = preludeProgramOf({ main: '' });
    const { id } = preludeModule();
    expect(program.roles.prelude).toBe(id);
    expect(bindProgram(program).diagnosticsOf(id)).toEqual([]);
  });

  it('§20.1, its examples joined into one module', () => {
    const purchase = specCode('20.1 Purchase approval').join('\n');
    expect(boundReport({ main: purchase })).toEqual(reportedNothing);
  });
});

describe('totality', () => {
  const texts = [
    namesMain,
    ...specExamples.filter(({ form }) => form === 'module').map(({ code }) => code),
  ];

  /** The prelude and `names-lib`, parsed once: each run's program reuses them as an edit would. */
  const unbroken = preludeProgramOf({ 'names-lib': namesLib });

  it('binds programs broken at random without throwing, every diagnostic within the source', () => {
    fc.assert(
      fc.property(brokenText(texts), (text) => {
        const program = preludeProgramOf({ main: text, 'names-lib': namesLib }, unbroken);
        const diagnostics = bindProgram(program).diagnosticsOf(idOf('main'));
        const outside = diagnostics.filter(({ span }) => span.start < 0 || span.end > text.length);
        expect(outside).toEqual([]);
      }),
      { numRuns: 300 },
    );
  });
});

describe('incremental', () => {
  it('reuses the bindings and entities of every module an edit did not touch', () => {
    const before = preludeProgramOf(corpus);
    const after = preludeProgramOf({ ...corpus, 'names-main': `${namesMain}\n` }, before);
    const treeOf = (program: typeof before, key: string) => moduleAt(program, key).tree;
    const bound = (program: typeof before, key: string) =>
      bindModule(treeOf(program, key), idOf(key));
    expect(bound(after, 'names-lib')).toBe(bound(before, 'names-lib'));
    expect(bound(after, 'names-main')).not.toBe(bound(before, 'names-main'));
    const shapeIn = (program: typeof before) =>
      bindProgram(program).exportsOf(idOf('names-lib')).get('Shape');
    expect(shapeIn(after)).toBe(shapeIn(before));
  });
});

describe('moduleOf', () => {
  /** The corpus bound once: its programs are immutable, and each is bound once however asked. */
  const corpusBound = boundCorpus();

  it('answers for every entity a name of the corpus denotes, but primitives and candidates', () => {
    const undeclared = corpusBound.flatMap(({ program, modules }) => {
      const bindings = bindProgram(program);
      return modules
        .flatMap((module) => resolvedNames(program, module))
        .filter(({ entity }) => {
          if (entity.kind === 'primitive' || entity.kind === 'variants') {
            return false;
          }
          if (entity.kind === 'functions' && entity.origin === undefined) {
            return (
              bindings.moduleOf(entity) !== undefined ||
              entity.overloads.some((fn) => bindings.declarationModuleOf(fn) === undefined)
            );
          }
          return bindings.moduleOf(entity) === undefined;
        });
    });
    expect(
      undeclared.map(({ module, name }) => `${module}:${name.span.from} ${name.text}`),
    ).toEqual([]);
  });

  it('answers, for every entity a name of the corpus declares, the module declaring it', () => {
    const misplaced = corpusBound.flatMap(({ program, modules }) => {
      const bindings = bindProgram(program);
      return modules.flatMap((module) => {
        const { tree } = programModule(program, module);
        const names = new Set(nodesUnder(tree, tree.root));
        return resolvedNames(program, module).filter(({ entity }) => {
          const declaring = declaringName(entity);
          return declaring !== undefined && names.has(declaring)
            ? bindings.moduleOf(entity) !== module
            : false;
        });
      });
    });
    expect(misplaced.map(({ module, name }) => `${module}:${name.span.from} ${name.text}`)).toEqual(
      [],
    );
  });

  it('answers for an unnamed parameter and a repeated declaration', () => {
    const program = preludeProgramOf({ main: 'const a = 1\nconst a = 2\nfn f(_: Int): 1\n' });
    const bindings = bindProgram(program);
    const entities = [
      ['a', 1],
      ['_', 0],
    ].map(([text, index]) => entityOfName(program, 'main', String(text), Number(index)));
    expect(entities.map((entity) => entity?.kind)).toEqual(['variable', 'variable']);
    expect(entities.map((entity) => entity && bindings.moduleOf(entity))).toEqual(
      entities.map(() => idOf('main')),
    );
  });

  it('answers for locals too, which alone are not top-level', () => {
    const program = preludeProgramOf({
      main: 'const limit = 3\nfn f<T>(x: T, n: Int) -> Int:\n  let y = n + limit\n  y\n',
    });
    const bindings = bindProgram(program);
    const named = (text: string) =>
      entityOfName(program, 'main', text, 0) ?? unreachable(`Nothing named ${text}.`);
    const locals = ['T', 'x', 'y'].map(named);
    expect(locals.map((entity) => bindings.moduleOf(entity))).toEqual(
      locals.map(() => idOf('main')),
    );
    expect(locals.map((entity) => bindings.isTopLevel(entity))).toEqual([false, false, false]);
    expect(['limit', 'f'].map((text) => bindings.isTopLevel(named(text)))).toEqual([true, true]);
  });
});
