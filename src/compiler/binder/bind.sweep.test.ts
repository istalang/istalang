/** The module declaring each entity (`moduleOf`), for every name of the corpus and the std modules. */

import { describe, expect, it } from 'vitest';
import { programModule } from '../program/modules.ts';
import { nodesUnder } from '../syntax/tree/traversal.ts';
import { boundCorpus, declaringName, resolvedNames } from './bind.test-kit.ts';
import { bindProgram } from './bind.ts';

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
});
