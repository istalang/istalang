/**
 * Completion over every corpus and std module, through the protocol: at every name the binder
 * resolved by looking it up in scope, the name is offered, unless checking rejects it as no
 * annotation, which an annotation's place doesn't offer; at every member the identifier query
 * answers, after its `.`, `?.`, `->` or `?->`, or as a qualified name's later segment in a type or
 * a pattern, the member is offered. A name inside an error the checker reports, or inside a pattern
 * or comparison its operands' types rule out (§11.3, §11.1), is aside: completion offers what fits
 * where it is written, as a pattern offers what its subject may hold, not a type the subject can't
 * be. So is a pattern's bare name given type arguments (`case Some<Int>(n)`), which select among a
 * union's instances of one enum: a pattern's start offers only what selects alone (§11.3); a bare
 * variant where nothing is expected, which completion leaves to be typed (§5.3); an import's name
 * another import of its module lists too, offered to one of them; and a name of an item the parser
 * refused, where completion offers what the grammar admits.
 *
 * It runs in slices, one per `completion-corpus-<n>.sweep.test.ts` beside this module
 * (test/slices.ts), each with a server of its own. The names are dealt round the slices, not the
 * documents, so a module with many names (the prelude) spreads over every slice.
 */

import { describe, expect, it } from 'vitest';
import { sliceOf } from '../../../../test/slices.ts';
import { slowTestTimeout } from '../../../../test/timeouts.ts';
import { isLookedUp, resolvedNames } from '../../../compiler/binder/bind.test-kit.ts';
import { checkProgram } from '../../../compiler/checker/check.ts';
import { checkerDiagnostics } from '../../../compiler/checker/diagnostics/index.ts';
import { importedNames } from '../../../compiler/syntax/declarations/module-directives.ts';
import { callOfCallee } from '../../../compiler/syntax/expressions/calls/readings.ts';
import type { SyntaxNode } from '../../../compiler/syntax/tree/index.ts';
import type { Identifier } from '../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { ancestorsOf, nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import {
  insideReportedError,
  nameSelectedByTypes,
} from '../../language-service/language-service.test-kit.ts';
import {
  programDocuments as documents,
  type ProgramDocument,
  corpusProgram as program,
  sharedCorpusClient,
} from '../corpus-client.test-kit.ts';
import { rangeOf } from '../locations.ts';

const checker = checkProgram(program);

/** The names of `document` completion must offer where they are written. */
function namesToOffer(document: ProgramDocument): readonly Identifier[] {
  const { module, tree } = document;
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
  const selectedByTypes = new Set(nodes.flatMap((node) => nameSelectedByTypes(node) ?? []));
  const inError = insideReportedError({ program, module, tree });
  const importedAgain = new Set(namesImportedAgain(tree));
  const misparsed = misparsedItems(tree);
  return [...scoped, ...members].filter(
    (name) =>
      !(
        inError(name) ||
        selectedByTypes.has(name) ||
        importedAgain.has(name) ||
        misparsed(name) ||
        isUnaskedBareVariant(document, name)
      ),
  );
}

/**
 * Whether `name` is a bare variant written where nothing is expected: checking takes the only enum
 * the module names having it (§5.3), which completion leaves to be typed, never offers
 * (docs/work/done/completion/values.md, ET-11).
 */
function isUnaskedBareVariant({ module, tree }: ProgramDocument, name: Identifier): boolean {
  if (checker.bindings.entityOf(module, name)?.kind !== 'variants') {
    return false;
  }
  const value = callOfCallee(name, ancestorsOf(tree, name).slice(1)) ?? name;
  return checker.lookup.bodyHolding(module, value)?.expectedOf(value) === undefined;
}

/**
 * Whether a node lies in a top-level item the parser reported an error in: completion there offers
 * what the grammar admits, which a text it refused needn't write (`fn get Box.size`, a getter on a
 * static, offers no type before the `.`).
 */
function misparsedItems(tree: ProgramDocument['tree']): (node: SyntaxNode) => boolean {
  const spans = tree.root.items
    .map((item) => spanIn(tree, item.span))
    .filter((item) =>
      tree.diagnostics.some(({ span }) => item.start <= span.start && span.end <= item.end),
    );
  return (node) => {
    const { start, end } = spanIn(tree, node.span);
    return spans.some((item) => item.start <= start && end <= item.end);
  };
}

/**
 * The names an import lists that another import of the same module lists too: completion offers
 * each export to one import of a module, leaving out what the file imports from it already
 * (places/imports/import.ts).
 */
function namesImportedAgain(tree: ProgramDocument['tree']): readonly Identifier[] {
  const imports = tree.root.items.filter((item) => item.kind === 'ImportDeclaration');
  const listed = imports.flatMap((directive) =>
    importedNames(directive).map(({ name }) => ({ directive, name })),
  );
  return listed
    .filter(({ directive, name }) =>
      listed.some(
        (other) =>
          other.directive !== directive &&
          other.name.text === name.text &&
          other.directive.path.kind === 'StringLiteral' &&
          directive.path.kind === 'StringLiteral' &&
          other.directive.path.value === directive.path.value,
      ),
    )
    .map(({ name }) => name);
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
    return own.length === 0
      ? []
      : [{ name: document.name, uri: document.uri, tree: document.tree, names: own }];
  });

  describe('completion over the corpus', () => {
    it.each(byDocument)(
      '$name',
      async ({ uri, tree, names: own }) => {
        const unoffered = await Promise.all(
          own.map(async (name) => {
            const position = rangeOf(tree.source, spanIn(tree, name.span)).end;
            const items = await client().completed({ textDocument: { uri }, position });
            const offered = items.some(({ label }) => label === name.text);
            return offered ? [] : [`${position.line}:${position.character} ${name.text}`];
          }),
        );
        expect(unoffered.flat()).toEqual([]);
      },
      slowTestTimeout,
    );
  });
}
