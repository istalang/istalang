/**
 * The pass spelling marks as sets of kinds (proposal 23, Rules 1 and 4): in a type, the kind
 * literals become the prelude's atoms, `"live"` `Live`, `"ista"` `Ista` and `"simple"` `Never`; a
 * union naming `"simple"` beside kinds drops it, since `Never` adds nothing to a union
 * (`DataKind<"live" | "simple">` is `DataKind<Live>`); `Mark` becomes `Persistence`; and a mark
 * parameter's `in Mark`, or `in` a union naming `"simple"`, becomes `: Persistence`, a set of kinds
 * rather than one member of them.
 *
 * It reads the tree, rewriting each outermost node that changes whole, so a condition's operand is
 * rewritten once, inside its condition's rewrite; it reads its own output as done.
 */

import type { TypeBinder } from '../../../../src/compiler/syntax/declarations/binders.ts';
import type { SyntaxNode } from '../../../../src/compiler/syntax/tree/index.ts';
import { spanIn } from '../../../../src/compiler/syntax/tree/positions.ts';
import { nodesUnder } from '../../../../src/compiler/syntax/tree/traversal.ts';
import type { UnionType } from '../../../../src/compiler/syntax/types/algebra.ts';
import type { TypeNode } from '../../../../src/compiler/syntax/types/index.ts';
import { applyEdits, type Edit } from '../../../../src/foundation/text/edits.ts';
import type { IstaSource, Pass } from '../../pass.ts';

const atoms: Readonly<Record<string, string>> = { live: 'Live', ista: 'Ista', simple: 'Never' };

export const marksAsSets: Pass = (source) =>
  outermostEdits(source, source.tree.root).map((edit) => ({
    rule: 'marks as sets',
    edits: [edit],
  }));

/** The edits under `node`, each of an outermost node that changes. */
function outermostEdits(source: IstaSource, node: SyntaxNode): readonly Edit[] {
  const edits = nodesUnder(source.tree, node).flatMap((each) => {
    const text = rewrittenAt(source, each);
    return text === undefined ? [] : [{ span: spanIn(source.tree, each.span), text }];
  });
  return edits.filter(
    (edit) =>
      !edits.some(
        (other) =>
          other !== edit && other.span.start <= edit.span.start && edit.span.end <= other.span.end,
      ),
  );
}

/** `node`'s text rewritten, where it changes whole; undefined where it doesn't. */
function rewrittenAt(source: IstaSource, node: SyntaxNode): string | undefined {
  switch (node.kind) {
    case 'LiteralType':
      return node.value.kind === 'StringLiteral' ? atoms[node.value.value] : undefined;
    case 'NamedType':
      return isMark(node) ? 'Persistence' : undefined;
    case 'UnionType':
      return namesSimple(node) ? withoutSimple(source, node) : undefined;
    case 'TypeBinder':
      return markParameter(source, node);
    default:
      return undefined;
  }
}

function isMark(type: TypeNode): boolean {
  return (
    type.kind === 'NamedType' &&
    type.path.length === 1 &&
    type.path[0].text === 'Mark' &&
    type.typeArguments.length === 0
  );
}

function isSimple(type: TypeNode): boolean {
  return (
    type.kind === 'LiteralType' &&
    type.value.kind === 'StringLiteral' &&
    type.value.value === 'simple'
  );
}

function namesSimple(union: UnionType): boolean {
  return union.members.some(isSimple) && !union.members.every(isSimple);
}

/** `union` rewritten without its `"simple"`. */
function withoutSimple(source: IstaSource, union: UnionType): string {
  return union.members
    .filter((member) => !isSimple(member))
    .map((member) => rendered(source, member))
    .join(' | ');
}

/** The set a binder written `in` `operand` is within once rewritten: `Mark`, or a union naming simple. */
function markSetOf(source: IstaSource, operand: TypeNode): string | undefined {
  if (isMark(operand)) {
    return 'Persistence';
  }
  return operand.kind === 'UnionType' && namesSimple(operand)
    ? withoutSimple(source, operand)
    : undefined;
}

/** `node`'s text with the rewrites under it. */
function rendered(source: IstaSource, node: SyntaxNode): string {
  const span = spanIn(source.tree, node.span);
  return applyEdits(
    source.source.text.slice(span.start, span.end),
    outermostEdits(source, node).map(({ span: { start, end }, text }) => ({
      span: { start: start - span.start, end: end - span.start },
      text,
    })),
  );
}

/**
 * `M: Persistence` for a binder written `M in Mark`, or `in` a union naming `"simple"`, keeping its
 * default rewritten; undefined for any other binder.
 */
function markParameter(source: IstaSource, binder: TypeBinder): string | undefined {
  const [terms, ...others] = binder.condition?.alternatives ?? [];
  const [part, ...rest] = terms ?? [];
  if (
    others.length > 0 ||
    rest.length > 0 ||
    part?.kind !== 'ConditionPart' ||
    part.relation !== 'in'
  ) {
    return undefined;
  }
  const set = markSetOf(source, part.operand);
  if (set === undefined) {
    return undefined;
  }
  const head = source.source.text.slice(
    spanIn(source.tree, binder.span).start,
    spanIn(source.tree, binder.name.span).end,
  );
  const fallback =
    binder.defaultType === undefined ? '' : ` = ${rendered(source, binder.defaultType)}`;
  return `${head}: ${set}${fallback}`;
}
