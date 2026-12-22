/**
 * Which grammar position a `grammar` place is: what the placeholder's parse made of a name there,
 * and the tokens before it where the parser can't tell.
 *
 * - Off a line's start, the tokens before the cursor decide first: after a modifier, only its
 *   follower may come (`async fn`, `transient let`); after a `for`'s or a comprehension's target, its
 *   `in`; after an operand, what goes on after one, once a space parts them, and nothing right
 *   against it (`plus(1)‸`), where a word would be glued to the operand. The parser cut off
 *   whatever it could not finish there (a header before its `:`, a guard, a template's `${…}`, a
 *   call's argument), so its tree can't. After an operand shaped as a short form's head (§6.5),
 *   a name starting that call may come too, read from the cursor's tree, which already holds a
 *   name written before its arguments as the head's short form.
 * - A name the parser can't place (an `Invalid` node) stands in a `match` or `select` body, which
 *   holds only cases, or in a line of a module or a block.
 * - A name starting a block's item, first on its line or after `;`, `:` or `{`, starts a
 *   statement, whatever is written after it on the line.
 * - A name in a header or an operand is an operand, unless what holds it asks for a narrower
 *   kind of name: a label, or a place a call's argument passes by reference.
 */

import type { TypeBinder } from '../../../../../compiler/syntax/declarations/binders.ts';
import { canTakeTrailing } from '../../../../../compiler/syntax/expressions/calls/trailing-lambdas.ts';
import { moduleItemWords } from '../../../../../compiler/syntax/items.ts';
import type { Loop } from '../../../../../compiler/syntax/statements/loops.ts';
import type { Token } from '../../../../../compiler/syntax/tokens/index.ts';
import { endsOperand } from '../../../../../compiler/syntax/tokens/operand-ends.ts';
import {
  followers,
  type Modifier,
  topLevelFollowers,
} from '../../../../../compiler/syntax/tokens/words/followers.ts';
import {
  infixWords,
  type Word,
} from '../../../../../compiler/syntax/tokens/words/grammar-words.ts';
import { isKeyword } from '../../../../../compiler/syntax/tokens/words/keywords.ts';
import { isModifierWord } from '../../../../../compiler/syntax/tokens/words/modifiers.ts';
import type { SyntaxNode, SyntaxTree } from '../../../../../compiler/syntax/tree/index.ts';
import type { Identifier, Invalid } from '../../../../../compiler/syntax/tree/node.ts';
import { childrenOf, extentIn, nodesAt } from '../../../../../compiler/syntax/tree/traversal.ts';
import { relationsAt } from '../../../../../compiler/syntax/types/conditions.ts';
import { codeTokensOf, tokenBefore } from '../../../reading/tokens.ts';
import { adjoins, adjoinsBefore, type Cursor, touchingBefore, writingStart } from '../../cursor.ts';
import type { ParsedPlace } from '../../placeholder/index.ts';
import { holderIn } from './chain.ts';
import { itemStartedBy, startsItem, startsItemOf } from './item-starts.ts';
import { type Surroundings, surroundingsOf } from './surroundings.ts';

export type GrammarPosition =
  /** Only these words may be written. */
  | { readonly kind: 'words'; readonly words: readonly Word[] }
  /**
   * After a short form's head (§6.5): a name starting the call it is given, or one of the
   * words going on after the head as an operand.
   */
  | { readonly kind: 'shortForm'; readonly words: readonly Word[] }
  /** A block's item starts; `continuesIf` when it follows an `if` chain with no `else` yet. */
  | {
      readonly kind: 'statement';
      readonly surroundings: Surroundings;
      readonly continuesIf: boolean;
    }
  | { readonly kind: 'operand'; readonly surroundings: Surroundings }
  /** The place a `&` passes (§7.3). */
  | { readonly kind: 'referenced' }
  | { readonly kind: 'labels'; readonly labels: readonly Identifier[] };

type GrammarPlace = Extract<ParsedPlace, { readonly kind: 'grammar' }>;
type Parse = GrammarPlace['parsed'];

export function grammarPositionAt(cursor: Cursor, { parsed }: GrammarPlace): GrammarPosition {
  const { tree, chain } = parsed;
  const node = chain.at(-1);
  const parent = chain.at(-2);
  if (node === undefined || parent === undefined) {
    return words(moduleItemWords);
  }
  const startsLine = startsItem(cursor);
  const after =
    startsLine || adjoinsBefore(cursor) === undefined
      ? undefined
      : positionAfter(cursor, parsed, parent, node);
  if (after !== undefined) {
    return after;
  }
  const surroundings = surroundingsOf(tree, chain);
  if (node.kind === 'Invalid') {
    return unplacedIn(cursor, parsed, node, surroundings);
  }
  const item = itemStartedBy(parsed, node);
  if (item !== undefined && startsLine) {
    return statement(parsed, item.block, item.node, surroundings);
  }
  return heldIn(parsed, parent, surroundings);
}

/**
 * What alone may follow the tokens before the cursor, where those decide it: the words after a
 * modifier or a loop's target; after an operand, the words going on after it, and where the
 * operand is a short form's head, a name starting its call (§6.5).
 */
function positionAfter(
  cursor: Cursor,
  parsed: Parse,
  parent: SyntaxNode,
  node: SyntaxNode,
): GrammarPosition | undefined {
  const modifier = modifierBefore(cursor, parsed);
  if (modifier !== undefined) {
    const topLevel = startsItemOf('Module', parsed.tree, modifier.word)
      ? (topLevelFollowers[modifier.text] ?? [])
      : [];
    return words([...followers[modifier.text], ...topLevel]);
  }
  if (iteratesOver(parent, node) && !writesIn(parsed, parent)) {
    return words(['in']);
  }
  const binder = binderNamedBefore(cursor);
  if (binder !== undefined) {
    return words(relationsAt(cursor.tree, binder));
  }
  if (!endsOperand(cursor.before)) {
    return undefined;
  }
  if (touchingBefore(cursor) !== undefined) {
    return words([]);
  }
  const going = goingOn(cursor);
  return followsTrailingHead(cursor) ? { kind: 'shortForm', words: going } : words(going);
}

/**
 * Whether the operand the cursor follows on its line may take a trailing lambda, whose short form
 * a name there starts (§6.5): an expression ending at the token before the cursor may, and so does
 * a call already parsed as taking that short form, `head(x) na‸me()`, its trailing lambda starting
 * at the cursor's name.
 */
function followsTrailingHead(cursor: Cursor): boolean {
  const { tree, before } = cursor;
  if (before === undefined) {
    return false;
  }
  const start = writingStart(cursor);
  return nodesAt(tree, before.span.start).some(
    (node) =>
      canTakeTrailing(node) &&
      (extentIn(tree, node).end === before.span.end ||
        (node.kind === 'Call' &&
          node.trailing !== undefined &&
          extentIn(tree, node.trailing).start === start)),
  );
}

/**
 * The type parameter whose name the cursor follows with no condition yet, where a condition's
 * relation word may follow it (`<T within Int?>`, proposal 22, Rule 7); `:` before a bare part
 * the user writes.
 */
function binderNamedBefore({ tree, before }: Cursor): TypeBinder | undefined {
  if (before === undefined) {
    return undefined;
  }
  return nodesAt(tree, before.span.start).find(
    (node): node is TypeBinder =>
      node.kind === 'TypeBinder' &&
      node.condition === undefined &&
      extentIn(tree, node.name).end === before.span.end,
  );
}

/** Whether `node` is the iterable of `parent`, a `for` loop or a comprehension. */
function iteratesOver(parent: SyntaxNode, node: SyntaxNode): boolean {
  return (parent.kind === 'For' || parent.kind === 'Comprehension') && parent.iterable === node;
}

/** What a name held as `node` by `parent` may be, where it starts no item. */
function heldIn(parsed: Parse, parent: SyntaxNode, surroundings: Surroundings): GrammarPosition {
  const operand: GrammarPosition = { kind: 'operand', surroundings };
  switch (parent.kind) {
    case 'Break':
    case 'Continue':
      return labels(surroundings.scopes);
    case 'Reference':
      return passesArgument(parsed, parent) ? { kind: 'referenced' } : operand;
    default:
      return operand;
  }
}

/** Whether `reference` is a call's argument, the only place a `&` may stand (§7.3). */
function passesArgument({ chain }: Parse, reference: SyntaxNode): boolean {
  const holder = holderIn(chain, reference);
  return holder?.kind === 'Call' || holder?.kind === 'NamedArgument';
}

function words(admitted: readonly Word[]): GrammarPosition {
  return { kind: 'words', words: admitted };
}

function labels(scopes: readonly Loop[]): GrammarPosition {
  return {
    kind: 'labels',
    labels: scopes.flatMap(({ label }) => (label === undefined ? [] : [label])),
  };
}

function statement(
  { tree }: Parse,
  block: SyntaxNode,
  item: SyntaxNode,
  surroundings: Surroundings,
): GrammarPosition {
  return { kind: 'statement', surroundings, continuesIf: continuesIf(tree, block, item) };
}

/** A name the parser could make nothing of, as `unplaced`, an item of what holds it. */
function unplacedIn(
  cursor: Cursor,
  parsed: Parse,
  unplaced: Invalid,
  surroundings: Surroundings,
): GrammarPosition {
  const parent = holderIn(parsed.chain, unplaced);
  switch (parent?.kind) {
    case 'Match':
      return words(['case']);
    case 'Select':
      return words(parent.awaits || parent.elseClause !== undefined ? ['case'] : ['case', 'else']);
    case 'Module':
      return words(startsItem(cursor) ? moduleItemWords : []);
    default:
      if (parent !== undefined && startsItem(cursor)) {
        return statement(parsed, parent, unplaced, surroundings);
      }
      return cursor.before !== undefined && isKeyword(cursor.before.kind)
        ? { kind: 'operand', surroundings }
        : words([]);
  }
}

/**
 * The modifier right before the cursor, if the word there stands as one in the placeholder's
 * parse, which reads it alike whatever name is begun after it (`sendable fn‸` as `sendable ‸`).
 */
function modifierBefore(
  { before }: Cursor,
  { tree }: Parse,
): { readonly text: Modifier; readonly word: Token } | undefined {
  if (before === undefined) {
    return undefined;
  }
  const word = before;
  const text = tree.source.text.slice(word.span.start, word.span.end);
  return isModifier(text) && standsAsModifier[text](tree, word) ? { text, word } : undefined;
}

function isModifier(text: string): text is Modifier {
  return Object.hasOwn(followers, text);
}

/**
 * Where each modifier is one: `async` anywhere; a kind, `live` or `ista`, starting an item or an
 * operand, read as a type or after another modifier; `shared` starting a module's item; `hold` and
 * `transient` starting a block's item; `sendable` and `inert` read as a type; `not` after an
 * operand, only spaces and tabs between, starting `not in`: a line break or a template's `${`
 * between starts an operand instead.
 */
const standsAsModifier: Readonly<Record<Modifier, (tree: SyntaxTree, word: Token) => boolean>> = {
  live: (tree, word) => startsHead(tree, word),
  ista: (tree, word) => startsHead(tree, word),
  async: () => true,
  shared: (tree, word) => startsItemOf('Module', tree, word),
  transient: (tree, word) => startsItemOf('Block', tree, word),
  sendable: (tree, word) => readAsType(tree, word),
  inert: (tree, word) => readAsType(tree, word),
  not: (tree, word) => {
    const operand = tokenBefore(tree, word);
    return endsOperand(operand) && adjoins(tree, operand, word.span.start);
  },
};

/**
 * Whether `word` stands in a head: starting an item, a lambda or a function type, or after a
 * modifier.
 */
function startsHead(tree: SyntaxTree, word: Token): boolean {
  const previous = tokenBefore(tree, word);
  return (
    startsItemOf('Module', tree, word) ||
    startsItemOf('Block', tree, word) ||
    startsItemOf('TraitDeclaration', tree, word) ||
    readAsType(tree, word) ||
    takesAlone(tree, word) ||
    (previous !== undefined &&
      isModifierWord(tree.source.text.slice(previous.span.start, previous.span.end)))
  );
}

/**
 * Whether the parse read `word` alone as a name, as it reads a kind starting an operand when a name
 * follows it where a lambda's head would (§6.4).
 */
function takesAlone(tree: SyntaxTree, word: Token): boolean {
  return nodesAt(tree, word.span.start).some((node) => {
    const { start, end } = extentIn(tree, node);
    return node.kind === 'Identifier' && start === word.span.start && end === word.span.end;
  });
}

function readAsType(tree: SyntaxTree, word: Token): boolean {
  return nodesAt(tree, word.span.start).some(({ kind }) => kind === 'NamedType');
}

/**
 * What may go on after the operand right before the cursor: an infix word, and `by` after a range
 * with no step (§3.1, §19.1).
 */
function goingOn({ tree, before }: Cursor): readonly Word[] {
  if (before === undefined) {
    return infixWords;
  }
  const holding = nodesAt(tree, before.span.start);
  const ending = holding.filter((node) => extentIn(tree, node).end === before.span.end);
  const stepless = ending.some((node) => node.kind === 'Range' && node.step === undefined);
  return [...infixWords, ...(stepless ? rangeWords : [])];
}

const rangeWords: readonly Word[] = ['by'];

/** Whether `item` of `block` follows an item ending in an `if` chain that has no `else` yet. */
function continuesIf(tree: SyntaxTree, block: SyntaxNode, item: SyntaxNode): boolean {
  if (block.kind !== 'Block') {
    return false;
  }
  const previous = block.statements[(block.statements as readonly SyntaxNode[]).indexOf(item) - 1];
  return previous !== undefined && endsInOpenIf(tree, previous);
}

/**
 * Whether `node` ends in an `if` chain with no `else`, as a statement, a declared value or a
 * returned one does (§10.1): its last node, down to the first `if`, never into a block, whose `if`
 * takes its `else` deeper.
 */
function endsInOpenIf(tree: SyntaxTree, node: SyntaxNode): boolean {
  for (
    let last: SyntaxNode | undefined = node;
    last !== undefined && last.kind !== 'Block';
    last = childrenOf(tree, last).at(-1)
  ) {
    if (last.kind === 'If') {
      return last.elseClause === undefined;
    }
  }
  return false;
}

/** Whether `loop`'s `in` is written before the cursor. */
function writesIn({ tree, offset }: Parse, loop: SyntaxNode): boolean {
  const { start } = extentIn(tree, loop);
  return codeTokensOf(tree).some(
    ({ kind, span }) => kind === 'in' && span.start >= start && span.end <= offset,
  );
}
