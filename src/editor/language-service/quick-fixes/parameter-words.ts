/**
 * Fixes for parameter words a function's body or a parameter's type disagrees with (§6.1; proposal
 * 25B, rule 4): write `esc` on a parameter it keeps, keep a `clone` where it keeps one directly
 * instead, or drop a word it never needs or its type takes none of; and declare `confined` a
 * witness of a requirement that is. A diagnostic about a parameter
 * spans the whole parameter, words included; one about a word spans the words; one a `clone` fixes
 * carries the sites to wrap. The words are rewritten whole, in the order they print.
 */

import type { FunctionDeclaration } from '../../../compiler/syntax/declarations/functions.ts';
import {
  parameterWordsText,
  type WordsWritten,
} from '../../../compiler/syntax/tokens/words/parameter-words.ts';
import type { SyntaxTree } from '../../../compiler/syntax/tree/index.ts';
import { type AnchoredSpan, spanIn } from '../../../compiler/syntax/tree/positions.ts';
import { nodesAt } from '../../../compiler/syntax/tree/traversal.ts';
import type { ParameterWords } from '../../../compiler/syntax/types/signatures.ts';
import type { Edit } from '../../../foundation/text/edits.ts';
import { leadingSpaceCount } from '../../../foundation/text/line-map.ts';
import type { Span } from '../../../foundation/text/span.ts';
import { cloneEdit } from './clones.ts';
import type { Fix, QuickFix } from './quick-fix.ts';

/** Writes `esc` on the parameter the diagnostic spans, beside any word it writes. */
export const writeEsc: Fix<readonly [string, ...unknown[]]> = ([name], { span }, { tree }) => {
  const parameter = nodesAt(tree, span.start).findLast(
    (node) => node.kind === 'Parameter' && spanIn(tree, node.span).start === span.start,
  );
  if (parameter?.kind !== 'Parameter') {
    return [];
  }
  const { words } = parameter;
  const edit: Edit =
    words === undefined
      ? { span: { start: span.start, end: span.start }, text: 'esc ' }
      : { span: spanIn(tree, words.span), text: wordsText({ mut: words.mut, esc: true }) };
  return [{ kind: 'edits', title: `Write 'esc ${name}'`, edits: [edit] }];
};

/** Keeps a `clone` of the parameter at each site the diagnostic says it is kept directly. */
export const cloneKept: Fix<readonly [string, readonly AnchoredSpan[]]> = (
  [name, sites],
  _,
  { tree },
) => {
  if (sites.length === 0) {
    return [];
  }
  const edits = sites.map((site) => cloneEdit(tree, site));
  return [{ kind: 'edits', title: `Keep a clone of '${name}'`, edits }];
};

/**
 * Both fixes of a plain parameter a function keeps: `esc` on it, or a `clone` where it is kept. The
 * field the diagnostic offers to read first is the writer's to take: which fields, and under what
 * names, no edit can choose.
 */
export const escOrClone: Fix<readonly [string, readonly AnchoredSpan[], string | undefined]> = (
  [name, sites],
  diagnostic,
  site,
) => [...writeEsc([name], diagnostic, site), ...cloneKept([name, sites], diagnostic, site)];

/** Drops `word` from the words of the parameter, or the words, the diagnostic spans. */
export function dropWord(word: keyof WordsWritten): Fix<readonly unknown[]> {
  return (_, { span }, { tree }) => {
    const words = wordsAt(tree, span);
    if (words === undefined) {
      return [];
    }
    const at = spanIn(tree, words.span);
    const kept = wordsText({ ...words, [word]: false });
    const end = kept === '' ? at.end + leadingSpaceCount(tree.source.text.slice(at.end)) : at.end;
    const fix: QuickFix = {
      kind: 'edits',
      title: `Drop '${word}'`,
      edits: [{ span: { start: at.start, end }, text: kept }],
    };
    return [fix];
  };
}

/** The words written at `span`: a parameter's starting there, or the words themselves. */
function wordsAt(tree: SyntaxTree, span: Span): ParameterWords | undefined {
  for (const node of nodesAt(tree, span.start).toReversed()) {
    if (node.kind === 'ParameterWords') {
      return node;
    }
    if (node.kind === 'Parameter' && spanIn(tree, node.span).start === span.start) {
      return node.words;
    }
  }
  return undefined;
}

/** `words` as a parameter writes them, with no space after the last. */
function wordsText(words: WordsWritten): string {
  return parameterWordsText(words).trimEnd();
}

/** The blank text, newlines included, a declaration's head may follow its annotations by. */
const leadingWhitespace = /^\s*/u;

/**
 * Writes `confined` on the witness a diagnostic relates, when it stands in the module fixed: the
 * head starts past its annotations, where the formatter prints `confined` first (§6.1).
 */
export const writeConfined: Fix<readonly unknown[]> = (_, { related }, { tree, module }) => {
  const [witness] = related;
  if (witness === undefined || witness.module !== module) {
    return [];
  }
  const declaration = nodesAt(tree, witness.span.start).find(
    (node): node is FunctionDeclaration =>
      node.kind === 'FunctionDeclaration' && spanIn(tree, node.span).start === witness.span.start,
  );
  if (declaration === undefined) {
    return [];
  }
  const last = declaration.annotations?.at(-1);
  const after = last === undefined ? witness.span.start : spanIn(tree, last.span).end;
  const head = after + (leadingWhitespace.exec(tree.source.text.slice(after))?.[0].length ?? 0);
  const edits = [{ span: { start: head, end: head }, text: 'confined ' }];
  return [{ kind: 'edits', title: `Declare '${declaration.name.text}' confined`, edits }];
};
