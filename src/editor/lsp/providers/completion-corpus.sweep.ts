/**
 * Completion over every corpus and std module, through the protocol: at every name the binder
 * resolved by looking it up in scope, the name is offered, unless checking rejects it as no
 * annotation, which an annotation's place doesn't offer; at every member the identifier query
 * answers, after its `.`, `?.`, `->` or `?->`, or as a qualified name's later segment in a type or
 * a pattern, the member is offered.
 *
 * Some names are withheld instead, and the sweep checks that they are, so neither side of the rule
 * erodes as the corpus grows: a pattern's bare name given type arguments (`case Some<Int>(n)`),
 * which select among a union's instances of one enum, since a pattern's start offers only what
 * selects alone (§11.3); a bare variant where nothing is expected, which completion leaves to be
 * typed (§5.3, ET-11); and an import's name another import of its module lists too, which the file
 * imports already. Each is read of the syntax, binder and checker, never of completion.
 *
 * A name in text the toolchain refused has no expectation: inside an error the checker reports,
 * inside a pattern or comparison its operands' types rule out (§11.3, §11.1), or in an item the
 * parser refused, completion offers what fits where it is written, which that text needn't.
 *
 * It runs in slices, one per `completion-corpus-<n>.sweep.test.ts` beside this module
 * (test/slices.ts), each with a server of its own. The names are dealt round the slices, not the
 * documents, so a module with many names (the prelude) spreads over every slice.
 */

import { describe, expect, it } from 'vitest';
import { sliceOf } from '../../../../test/slices.ts';
import { longTestTimeout } from '../../../../test/timeouts.ts';
import { isLookedUp, resolvedNames } from '../../../compiler/binder/bind.test-kit.ts';
import { checkProgram } from '../../../compiler/checker/check.ts';
import { checkerDiagnostics } from '../../../compiler/checker/diagnostics/index.ts';
import { programModule } from '../../../compiler/program/modules.ts';
import { importedNames } from '../../../compiler/syntax/declarations/module-directives.ts';
import { callOfCallee } from '../../../compiler/syntax/expressions/calls/readings.ts';
import type { Identifier } from '../../../compiler/syntax/tree/node.ts';
import { spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { ancestorsOf, nodesUnder } from '../../../compiler/syntax/tree/traversal.ts';
import {
  insideMisparsedItem,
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

/** A name completion must offer where it is written, or must withhold there. */
interface Expected {
  readonly name: Identifier;
  readonly offered: boolean;
}

/** The names of `document` completion must offer, or withhold, where they are written. */
function namesExpected(document: ProgramDocument): readonly Expected[] {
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
  const importedAgain = new Set(namesImportedAgain(document));
  const misparsed = insideMisparsedItem(tree);
  return [...scoped, ...members]
    .filter((name) => !(inError(name) || misparsed(spanIn(tree, name.span))))
    .map((name) => ({
      name,
      offered: !(
        selectedByTypes.has(name) ||
        importedAgain.has(name) ||
        isUnaskedBareVariant(document, name)
      ),
    }));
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
 * The names an import lists that another import of the same module lists too: completion offers
 * each export to one import of a module, leaving out what the file imports from it already
 * (places/imports/import.ts). Imports name one module by what they load, however their paths read.
 */
function namesImportedAgain({ module }: ProgramDocument): readonly Identifier[] {
  const imports = [...programModule(program, module).directiveTargets].filter(
    ([directive]) => directive.kind === 'ImportDeclaration',
  );
  const listed = imports.flatMap(([directive, loaded]) =>
    importedNames(directive).map(({ name }) => ({ directive, loaded, name })),
  );
  return listed
    .filter(({ directive, loaded, name }) =>
      listed.some(
        (other) =>
          other.directive !== directive && other.loaded === loaded && other.name.text === name.text,
      ),
    )
    .map(({ name }) => name);
}

/** Every name expected, with its document. */
const names = documents.flatMap((document) =>
  namesExpected(document).map((expected) => ({ document, ...expected })),
);

/** Registers the names of the slice `file` (its `import.meta.url`), against a server of its own. */
export function completionCorpusSlice(file: string): void {
  const client = sharedCorpusClient();
  const dealt = sliceOf(file).of(names);
  const byDocument = documents.flatMap((document) => {
    const own = dealt.filter((each) => each.document === document);
    return own.length === 0
      ? []
      : [{ name: document.name, uri: document.uri, tree: document.tree, names: own }];
  });

  describe('completion over the corpus', () => {
    it.each(byDocument)(
      '$name',
      async ({ uri, tree, names: own }) => {
        const wrong = await Promise.all(
          own.map(async ({ name, offered }) => {
            const position = rangeOf(tree.source, spanIn(tree, name.span)).end;
            const items = await client().completed({ textDocument: { uri }, position });
            const shown = items.some(({ label }) => label === name.text);
            const at = `${position.line}:${position.character} ${name.text}`;
            return shown === offered ? [] : [offered ? `${at} unoffered` : `${at} offered`];
          }),
        );
        expect(wrong.flat()).toEqual([]);
      },
      longTestTimeout,
    );
  });
}
