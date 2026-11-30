/**
 * Completion over every corpus and std module, through the protocol: at every name the binder
 * resolved by looking it up in scope, the name is offered, unless checking rejects it as no
 * annotation, which an annotation's place doesn't offer; at every member the identifier query
 * answers, after its `.`, `?.`, `->` or `?->`, or as a qualified name's later segment in a type or
 * a pattern, the member is offered. A name inside an error the checker reports, or inside a pattern
 * or comparison its operands' types rule out (§11.3, §11.1), is aside: completion offers what fits
 * where it is written, as a pattern offers what its subject may hold, not a type the subject can't
 * be. So is a pattern's bare name given type arguments (`case Some<Int>(n)`), which select among a
 * union's instances of one enum: a pattern's start offers only what selects alone (§11.3).
 *
 * It runs in slices, one per `completion-corpus-<n>.sweep.test.ts` beside this module
 * (test/slices.ts), each with a server of its own. The names are dealt round the slices, not the
 * documents, so a module with many names (the prelude) spreads over every slice.
 */

import { describe, expect, it } from 'vitest';
import { type CompletionItem, CompletionRequest } from 'vscode-languageserver/node';
import { sliceOf } from '../../../../test/slices.ts';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import { isLookedUp, resolvedNames } from '../../../compiler/binder/bind.test-kit.ts';
import { checkProgram } from '../../../compiler/checker/check.ts';
import { checkerDiagnostics } from '../../../compiler/checker/diagnostics/index.ts';
import type { NamePattern } from '../../../compiler/syntax/patterns/index.ts';
import { patternHead } from '../../../compiler/syntax/patterns/readings.ts';
import type {
  StructPattern,
  VariantCallPattern,
} from '../../../compiler/syntax/patterns/structs.ts';
import type { SyntaxNode } from '../../../compiler/syntax/tree/index.ts';
import type { Identifier } from '../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import { insideReportedError } from '../../language-service/language-service.test-kit.ts';
import {
  programDocuments as documents,
  type ProgramDocument,
  corpusProgram as program,
  sharedCorpusClient,
} from '../corpus-client.test-kit.ts';
import { rangeOf } from '../locations.ts';

const checker = checkProgram(program);

/** The names of `document` completion must offer where they are written. */
function namesToOffer({ module, tree }: ProgramDocument): readonly Identifier[] {
  const notAnnotations = checker
    .diagnosticsOf(module)
    .filter(({ code }) => code === checkerDiagnostics.notAnnotation.code)
    .map(({ span }) => span.start);
  const scoped = resolvedNames(program, module)
    .filter((resolved) => isLookedUp(program, resolved))
    .map(({ name }) => name)
    .filter((name) => !notAnnotations.includes(spanIn(tree, name.span).start));
  const nodes = nodesUnder(tree, tree.root);
  const members = nodes
    .flatMap((node) => {
      if (node.kind === 'MemberAccess') {
        return [node.member];
      }
      return node.kind === 'NamedType' || node.kind === 'NamePattern' ? node.path.slice(1) : [];
    })
    .filter((member) => checker.lookup.denotationsOf(module, member).length > 0);
  const selectedByTypes = new Set(
    nodes.flatMap((node) => {
      const head = isHeadedPattern(node) ? patternHead(node) : undefined;
      return head !== undefined && head.path.length === 1 && head.typeArguments.length > 0
        ? head.path
        : [];
    }),
  );
  const inError = insideReportedError({ program, module, tree });
  return [...scoped, ...members].filter((name) => !(inError(name) || selectedByTypes.has(name)));
}

/** Whether `node` is a pattern headed by a name. */
function isHeadedPattern(
  node: SyntaxNode,
): node is NamePattern | StructPattern | VariantCallPattern {
  return (
    node.kind === 'NamePattern' ||
    node.kind === 'StructPattern' ||
    node.kind === 'VariantCallPattern'
  );
}

/** Every name to offer, with its document. */
const names = documents.flatMap((document) =>
  namesToOffer(document).map((name) => ({ document, name })),
);

/** Registers the names of the slice `file` (its `import.meta.url`), against a server of its own. */
export function completionCorpusSlice(file: string): void {
  const client = sharedCorpusClient();
  const dealt = sliceOf(file).of(names);
  const byDocument = documents.flatMap((document) => {
    const own = dealt.filter((each) => each.document === document).map(({ name }) => name);
    return own.length === 0 ? [] : [{ uri: document.uri, tree: document.tree, names: own }];
  });

  describe('completion over the corpus', () => {
    it.each(byDocument)(
      '$uri',
      async ({ uri, tree, names: own }) => {
        const unoffered = await Promise.all(
          own.map(async (name) => {
            const position = rangeOf(tree.source, spanIn(tree, name.span)).end;
            const items = await client().connection.sendRequest(CompletionRequest.type, {
              textDocument: { uri },
              position,
            });
            const offered = (Array.isArray(items) ? items : (items?.items ?? [])).some(
              ({ label }: CompletionItem) => label === name.text,
            );
            return offered ? [] : [`${position.line}:${position.character} ${name.text}`];
          }),
        );
        expect(unoffered.flat()).toEqual([]);
      },
      slowTestTimeout,
    );
  });
}
