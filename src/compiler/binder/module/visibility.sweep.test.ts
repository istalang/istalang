/**
 * The names visible at an offset are what a name written there resolves to (§7.1, §11.3, §13.1), at
 * every name the binder resolved through its scopes, the prelude or a bare variant, and at the start
 * of every block, over the whole corpus and every std module.
 */

import { describe, expect, it } from 'vitest';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import { programModule } from '../../program/modules.ts';
import { textSpanOf } from '../../program/program.test-kit.ts';
import type { Block } from '../../syntax/statements/index.ts';
import { nodesUnder } from '../../syntax/tree/traversal.ts';
import { boundCorpus, type CorpusProgram, isLookedUp, resolvedNames } from '../bind.test-kit.ts';
import { bindProgram } from '../bind.ts';
import type { Entity } from '../entities/index.ts';

/** What a header ends with before its block: a line break or space, or its `:`. */
const parting = /[\s:]/u;

/**
 * The blocks of `modules` whose first statement sees a name the spot just before it doesn't, but
 * for a local function's own, visible in its declaration (§6.4).
 */
function blocksSeeingMoreThanBefore({ program, modules }: CorpusProgram): readonly string[] {
  const bindings = bindProgram(program);
  const seesMore = (module: ModuleId, block: Block) => {
    const { start } = textSpanOf(program, module, block);
    const before = bindings.visibleAt(module, start - 1);
    const declaredByFirst = (entity: Entity) =>
      entity.kind === 'variable' && entity.owner === block.statements[0];
    return [...bindings.visibleAt(module, start)].some(
      ([name, entity]) => before.get(name) !== entity && !declaredByFirst(entity),
    );
  };
  return modules.flatMap((module) => {
    const { tree } = programModule(program, module);
    // A broken parse can start a block right where its header's binding ends (a missing `:`), so
    // no offset lies between them to ask: the rule holds where something parts the two.
    const parted = (block: Block) =>
      parting.test(tree.source.text[textSpanOf(program, module, block).start - 1] ?? '');
    return nodesUnder(tree, tree.root)
      .filter((node): node is Block => node.kind === 'Block' && node.span.from < node.span.to)
      .filter((block) => parted(block) && seesMore(module, block))
      .map((block) => `${module}:${textSpanOf(program, module, block).start}`);
  });
}

describe('visibleAt', () => {
  it('holds, at every name a lookup resolved, that name as it resolved', {
    timeout: longTestTimeout,
  }, () => {
    const unseen = boundCorpus().flatMap(({ program, modules }) => {
      const bindings = bindProgram(program);
      return modules.flatMap((module) =>
        resolvedNames(program, module)
          .filter((resolved) => isLookedUp(program, resolved))
          .filter(
            ({ name, entity }) =>
              bindings.visibleAt(module, textSpanOf(program, module, name).start).get(name.text) !==
              entity,
          )
          .map(({ name }) => `${module}:${name.span.from} ${name.text}`),
      );
    });
    expect(unseen).toEqual([]);
  });

  it("holds before a block's first statement what its first statement sees", {
    timeout: longTestTimeout,
  }, () => {
    expect(boundCorpus().flatMap(blocksSeeingMoreThanBefore)).toEqual([]);
  });
});
