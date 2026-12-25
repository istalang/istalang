/**
 * What the formatter's tests read: the inputs its acceptance runs over (formatter.md, Acceptance),
 * and what they compare between an input and its output.
 */

import fc from 'fast-check';
import { conformanceFiles } from '../../test/conformance/harness/tree.ts';
import { specExamples } from '../../test/spec-examples.ts';
import { parsesClean } from '../compiler/parser/clean-examples.test-kit.ts';
import { parseText } from '../compiler/parser/parse.test-kit.ts';
import { scan } from '../compiler/parser/parse.ts';
import type { FunctionDeclaration } from '../compiler/syntax/declarations/functions.ts';
import {
  isBoundByAll,
  isModuleDirective,
  type ModuleDirective,
} from '../compiler/syntax/declarations/module-directives.ts';
import { isBlockLambda } from '../compiler/syntax/expressions/closures/lambdas.ts';
import { bodyOf, type SyntaxNode, type SyntaxTree } from '../compiler/syntax/tree/index.ts';
import { extentIn, nodesUnder } from '../compiler/syntax/tree/traversal.ts';
import { dump, dumpViewed } from '../compiler/syntax/tree/tree.test-kit.ts';
import { fieldsMarkOf } from '../compiler/syntax/types/conditions.ts';
import { namedTypeText } from '../compiler/syntax/types/readings.ts';
import type { FieldDeclaration } from '../compiler/syntax/types/structs.ts';
import { simplifiedImportOf } from '../foundation/language/names/import-paths.ts';
import { memo } from '../foundation/structures/memo/index.ts';
import { lineMapOf, splitLines } from '../foundation/text/line-map.ts';
import { textOf } from '../foundation/text/span.ts';
import { asksNothing } from './declarations.ts';
import { isStructShaped } from './expressions/struct-values.ts';
import { formatTree } from './format.ts';
import { nodesInBrackets } from './layout/brackets.ts';
import { takesEveryOperand } from './types.ts';

const printWidth = 100;

/** Lines joined into a module's text, ending in a line break as a formatted module does. */
export const lines = (...text: readonly string[]): string => `${text.join('\n')}\n`;

/**
 * Every corpus file and spec example that parses without diagnostics; the formatter refuses the
 * others.
 */
export const formattableInputs: readonly { readonly name: string; readonly text: string }[] = [
  ...conformanceFiles,
  ...specExamples.map(({ document, line, code }) => ({ name: `${document}:${line}`, text: code })),
].filter(({ text }) => parsesClean(text));

/**
 * Acceptance 1–3 for `text` (formatter.md): what its format re-parses to (diagnostics, tree,
 * comments) and formats to again, beside what each must be. Trees compare as `dumpAsFormatted`
 * reads them, and comments, which move with imports, as a sorted list.
 */
export function roundTripOf(text: string) {
  const tree = parseText(text);
  const formatted = formatTree(tree) ?? '';
  const reparsed = parseText(formatted);
  return {
    formatted,
    reparsed,
    actual: {
      diagnostics: reparsed.diagnostics,
      tree: dumpAsFormatted(reparsed),
      comments: commentTexts(reparsed).toSorted(),
      formattedAgain: formatTree(reparsed),
    },
    expected: {
      diagnostics: [],
      tree: dumpAsFormatted(tree),
      comments: commentTexts(tree).toSorted(),
      formattedAgain: formatted,
    },
  };
}

/**
 * `tree` dumped as formatting keeps it: its items other than imports, in order, then what its
 * imports bind, one entry per item and path, sorted, since the formatter merges and sorts them,
 * writes each path simplified and drops a name a `*` of its path binds too (imports.ts); a struct
 * value in braces or indented alike, whose form its width picks (expressions/struct-values.ts);
 * braces by the kind their site makes them, since `struct` is written only where it changes that,
 * an `any` that takes all its names and a `keyof` as called, their canonical form (types.ts), and a
 * binder's bare `_` as no condition, which the formatter leaves out (declarations.ts);
 * an expression with or without parentheses, which the formatter adds where they clarify
 * (expressions/clarifying-parentheses.ts) and the tree's shape already says; and a body holding
 * one braced block as that block's items, since a broken one drops its braces (layout/bodies.ts).
 */
function dumpAsFormatted(tree: SyntaxTree): string {
  const { items } = tree.root;
  const imports = items.filter(isModuleDirective);
  const pathKey = ({ kind, path }: ModuleDirective) =>
    kind + JSON.stringify(simplifiedImportOf(undefined, path.value));
  const allPaths = new Set(
    imports.flatMap((each) =>
      each.items.some((item) => item.kind === 'ImportedAll') ? [pathKey(each)] : [],
    ),
  );
  const binds = (declaration: ModuleDirective) => (item: ModuleDirective['items'][number]) =>
    !(item.kind === 'ImportedName' && isBoundByAll(item) && allPaths.has(pathKey(declaration)));
  const imported = imports.flatMap((item) =>
    item.items.filter(binds(item)).map((each) => `${pathKey(item)} ${dump(tree, each)}`),
  );
  const others = items.filter((item) => !isModuleDirective(item));
  return [
    ...imported.toSorted(),
    ...others.map((item) => dumpViewed(tree, item, (node) => asFormatted(tree, node))),
  ].join('\n');
}

/**
 * A struct value as the literal in braces it builds, an expression without parentheses, braces as
 * their kind, an `any` taking all its names and a `keyof` as called, a binder's bare `_` as no
 * condition, which the formatter leaves out, a trait's field and the getter the formatter writes
 * for it as one shape, and a block holding one braced block alone as the inner block.
 */
function asFormatted(tree: SyntaxTree, node: SyntaxNode): SyntaxNode {
  if (node.kind === 'Parenthesized') {
    return asFormatted(tree, node.expression);
  }
  const inner = bracedAlone(tree, node);
  if (inner !== undefined) {
    return asFormatted(tree, inner);
  }
  if (node.kind === 'Fields') {
    return { ...node, isStruct: fieldsMarkOf(tree, node) === 'structType' };
  }
  if (node.kind === 'AnyType' && takesEveryOperand(node)) {
    return { ...node, form: 'call' };
  }
  if (node.kind === 'KeyofType') {
    return { ...node, form: 'call' };
  }
  if (node.kind === 'TypeBinder' && node.condition !== undefined && asksNothing(node.condition)) {
    return { ...node, condition: undefined };
  }
  const requirement = getterRequirementOf(tree, node);
  if (requirement !== undefined) {
    return requirement;
  }
  if (node.kind !== 'IndentedValue' || !isStructShaped(node)) {
    return node;
  }
  const { span, type, entries: items } = node;
  return node.isNew && type !== undefined
    ? { kind: 'NewStructLiteral', span, type, items }
    : { kind: 'StructLiteral', span, type, items };
}

const bracedBlocks = new WeakMap<SyntaxTree, ReadonlySet<SyntaxNode>>();

/** The blocks braces hold, of block values and block lambdas, which keep them broken or not. */
function bracedBlocksOf(tree: SyntaxTree): ReadonlySet<SyntaxNode> {
  return memo(bracedBlocks, tree, () => {
    const held = nodesUnder(tree, tree.root).flatMap((node) => {
      if (node.kind === 'BlockExpression') {
        return [node.block];
      }
      return node.kind === 'Lambda' && isBlockLambda(node) ? [node.body] : [];
    });
    return new Set(held);
  });
}

/** The block `node`, a body, holds alone in braces, unannotated. */
function bracedAlone(tree: SyntaxTree, node: SyntaxNode): SyntaxNode | undefined {
  const [only, ...rest] =
    node.kind === 'Block' && !bracedBlocksOf(tree).has(node) ? node.statements : [];
  return rest.length === 0 &&
    only?.kind === 'ExpressionStatement' &&
    only.expression.kind === 'BlockExpression' &&
    (only.annotations?.length ?? 0) === 0
    ? only.expression.block
    : undefined;
}

/**
 * `node` as the field it requires, where it is a trait's field or a getter requirement written
 * exactly as the formatter writes one for a field, `fn get x(self: Self) -> T`; any other getter
 * shows as written.
 */
function getterRequirementOf(tree: SyntaxTree, node: SyntaxNode): FieldDeclaration | undefined {
  if (node.kind === 'FieldDeclaration') {
    const { span, name, type, annotations = [] } = node;
    return { kind: 'FieldDeclaration', span, name, type, annotations };
  }
  if (node.kind !== 'FunctionDeclaration' || !isWrittenAsField(tree, node)) {
    return undefined;
  }
  const { span, name, returnType, annotations = [] } = node;
  return returnType && { kind: 'FieldDeclaration', span, name, type: returnType, annotations };
}

/** Whether `node` is a getter requirement in the one form a field's is written: `(self: Self)`. */
function isWrittenAsField(tree: SyntaxTree, node: FunctionDeclaration): boolean {
  const [self, ...others] = node.parameters;
  const { send, kind, async } = node.qualifiers;
  return (
    node.isGetter &&
    !node.isExtern &&
    bodyOf(tree, node) === undefined &&
    node.typeParameters.length === 0 &&
    node.mark === undefined &&
    node.owner === undefined &&
    node.doc === undefined &&
    [send, kind, async].every((qualifier) => qualifier === undefined) &&
    others.length === 0 &&
    self?.kind === 'Parameter' &&
    !self.isRest &&
    self.name?.text === 'self' &&
    self.pattern === undefined &&
    self.defaultValue === undefined &&
    self.type?.kind === 'NamedType' &&
    self.type.typeArguments.length === 0 &&
    namedTypeText(self.type) === 'Self'
  );
}

/** The text of each comment of `tree`, in order. */
function commentTexts(tree: SyntaxTree): readonly string[] {
  return tree.comments.map(({ span }) => textOf(tree.source, span));
}

/** Where a comment is added to a text: the line it ends, or stands before on a line of its own. */
export interface AddedComment {
  readonly line: number;
  /** The columns an own-line comment is indented by; `undefined` for an end-of-line one. */
  readonly indent: number | undefined;
}

const addedComment = '# added-comment';

/** `text` with `addedComment` where `added` says. */
export function withComment(text: string, { line, indent }: AddedComment): string {
  const written = splitLines(text);
  const at = written[line] ?? '';
  const changed =
    indent === undefined
      ? `${at}${at.trim() === '' ? '' : ' '}${addedComment}`
      : `${' '.repeat(indent)}${addedComment}\n${at}`;
  return written.with(line, changed).join('\n');
}

/**
 * Whether `variant` says what `text` says: no diagnostics, the same tree, and the same comments
 * with `added` among them. A `#` inside a literal spanning lines, or on a line a header's
 * continuation stands on, adds no comment or changes the code, so that is no variant of its text.
 */
export function saysTheSame(text: string, variant: string, added: readonly string[] = []): boolean {
  const original = parseText(text);
  const changed = parseText(variant);
  return (
    changed.diagnostics.length === 0 &&
    dump(changed, changed.root) === dump(original, original.root) &&
    commentTexts(changed).toSorted().join('\n') ===
      commentTexts(original).concat(added).toSorted().join('\n')
  );
}

/** The columns a level of indentation takes. */
const indentStep = 2;

const indentOf = (line: string | undefined): number =>
  line === undefined ? 0 : line.length - line.trimStart().length;

/**
 * Every place a comment is tried at line `line` of `written`: its end, and a line of its own before
 * it, at the margin, at that line's depth and the line's before, and one and two levels deeper.
 * The one list the sampled property draws from and the exhaustive sweep goes through
 * (scripts/formatter-comment-sweep.ts), so neither tries a place the other can't.
 */
export function commentPlacesAt(written: readonly string[], line: number): readonly AddedComment[] {
  const [own, before] = [indentOf(written[line]), indentOf(written[line - 1])];
  const indents = new Set([
    0,
    own,
    own + indentStep,
    own + 2 * indentStep,
    before,
    before + indentStep,
  ]);
  return [undefined, ...indents].map((indent) => ({ line, indent }));
}

/** A formattable input and a comment added to it. */
export interface CommentedInput {
  readonly text: string;
  readonly addition: AddedComment;
}

/**
 * Every formattable input with a comment added at any place of any of its lines
 * (`commentPlacesAt`); only where the comment adds nothing else (`saysTheSame`).
 */
export const commentedInputs: fc.Arbitrary<CommentedInput> = fc
  .constantFrom(...formattableInputs)
  .chain(({ text }) => {
    const written = splitLines(text);
    return fc
      .nat({ max: Math.max(written.length - 1, 0) })
      .chain((line) => fc.constantFrom(...commentPlacesAt(written, line)))
      .map((addition) => ({ text, addition }));
  })
  .filter(({ text, addition }) => addsOnlyComment(text, addition));

/** Whether `addition` adds its comment to `text` and nothing else. */
export function addsOnlyComment(text: string, addition: AddedComment): boolean {
  return saysTheSame(text, withComment(text, addition), [addedComment]);
}

/** The lines `tree` spans from `start` to `end`, zero-based. */
function linesOf(tree: SyntaxTree, start: number, end: number): readonly number[] {
  const lineMap = lineMapOf(tree.source);
  const first = lineMap.positionAt(start).line;
  const last = lineMap.positionAt(end).line;
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/**
 * The lines of `tree`'s text longer than the width with nothing to say why: a line may be long
 * because one comment or literal token is, or because it holds an import's names or an operator
 * run outside brackets, neither of which a line break may part (spec §2.1).
 */
export function unexplainedLongLines(tree: SyntaxTree): readonly string[] {
  const inBrackets = nodesInBrackets(tree);
  const unbreakable = new Set(
    nodesUnder(tree, tree.root)
      .filter(
        (node) =>
          node.kind === 'ImportDeclaration' ||
          ((node.kind === 'Binary' || node.kind === 'ChainedComparison') && !inBrackets.has(node)),
      )
      .flatMap((node) => {
        const { start, end } = extentIn(tree, node);
        return linesOf(tree, start, end);
      }),
  );
  const tokens = [
    ...scan(tree.source).tokens.filter(
      ({ kind }) => kind === 'string' || kind === 'template' || kind === 'rawString',
    ),
    ...tree.comments,
  ];
  const { lineStarts } = lineMapOf(tree.source);
  const { text } = tree.source;
  return splitLines(text).filter((line, index) => {
    const { length } = [...line];
    if (length <= printWidth || unbreakable.has(index)) {
      return false;
    }
    const start = lineStarts[index] ?? 0;
    const longest = Math.max(
      0,
      ...tokens
        .filter(({ span }) => span.start < start + line.length && span.end > start)
        .map(({ span }) => Math.min(span.end, start + line.length) - Math.max(span.start, start)),
    );
    return length - longest > printWidth;
  });
}
