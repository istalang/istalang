/**
 * Inlay hints over every corpus and std module, through the protocol: exactly the names declared
 * with no written type, each with the type checking declared it with. Which names those are is the
 * provider's one rule (`untypedNamesDeclaredBy`, its cases in inlay-hints.test.ts); what this sweep
 * holds independently is the walk, every node of the module against the provider's walk pruned to
 * a range, and the type, the body's declared one against the identifier query's.
 */

import { describe, expect, it } from 'vitest';
import { InlayHintRequest } from 'vscode-languageserver/node';
import { mentionsError } from '../../../compiler/checker/types/parts/type-parts.ts';
import { typeText } from '../../../compiler/checker/types/text/type-text.ts';
import { checkProgram } from '../../../compiler/checker/wiring/program/program-checking.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { untypedNamesDeclaredBy } from '../../language-service/inlay-hints.ts';
import {
  type CorpusSweep,
  programDocuments as documents,
  corpusProgram as program,
} from '../corpus-client.test-kit.ts';
import { rangeOf } from '../locations.ts';

const checker = checkProgram(program);

/** Registers the documents `slice` runs. */
export const inlayHintsSweep: CorpusSweep = (slice, client) => {
  describe('inlay hints over the corpus', () => {
    it.each(slice.of(documents))('$name', async ({ uri, module, tree }) => {
      const hintAt = (offset: number, label: string) => {
        const { line, character } = rangeOf(tree.source, { start: offset, end: offset }).start;
        return `${line}:${character}${label}`;
      };
      const nodes = nodesUnder(tree, tree.root);
      const contextConstantTypes = new Map(
        nodes.flatMap((node) =>
          node.kind === 'ContextConstantDeclaration'
            ? [[node.name, checker.contextConstants.typeOf(node)] as const]
            : [],
        ),
      );
      const expected = nodes.flatMap(untypedNamesDeclaredBy).flatMap((name) => {
        const type =
          checker.lookup.bodyHolding(module, name)?.declaredTypeOf(name) ??
          contextConstantTypes.get(name);
        return type === undefined || mentionsError(type)
          ? []
          : [hintAt(spanIn(tree, name.span).end, `: ${typeText(type)}`)];
      });
      const hints = await client().connection.sendRequest(InlayHintRequest.type, {
        textDocument: { uri },
        range: rangeOf(tree.source, { start: 0, end: tree.source.text.length }),
      });
      const shown = (hints ?? []).map(
        ({ position, label }) => `${position.line}:${position.character}${String(label)}`,
      );
      expect(shown.toSorted()).toEqual(expected.toSorted());
    });
  });
};
