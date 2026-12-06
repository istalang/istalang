/**
 * The pass spelling marks and sendabilities as sets (proposal 23, Rules 1, 4 and 5): in a type, the
 * literals become the prelude's atoms, `"live"` `Live`, `"ista"` `Ista`, `"inert"` `Confined`,
 * `"plain"` `Captures`, and the bottoms `"simple"` and `"sendable"` `Never`; a union naming a bottom
 * beside others drops it, since `Never` adds nothing to a union (`DataKind<"live" | "simple">` is
 * `DataKind<Live>`); `Mark` becomes `Persistence` and `Sendability` `Captures`; and a parameter's
 * `in Mark`, `in Sendability`, or `in` a union naming a bottom, becomes `: ` the set, a set rather
 * than one member of it.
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

const atoms: Readonly<Record<string, string>> = {
  live: 'Live',
  ista: 'Ista',
  simple: 'Never',
  sendable: 'Never',
  inert: 'Confined',
  plain: 'Captures',
};

/** The sets the old member unions became. */
const sets: ReadonlyMap<string, string> = new Map([
  ['Mark', 'Persistence'],
  ['Sendability', 'Captures'],
]);

/** The literals that became `Never`, which a union drops. */
const bottoms: readonly string[] = ['simple', 'sendable'];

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
      return setOf(node);
    case 'UnionType':
      return namesBottom(node) ? withoutBottoms(source, node) : undefined;
    case 'TypeBinder':
      return setParameter(source, node);
    default:
      return undefined;
  }
}

/** The set `type` names once rewritten, where it is `Mark` or `Sendability`. */
function setOf(type: TypeNode): string | undefined {
  return type.kind === 'NamedType' && type.path.length === 1 && type.typeArguments.length === 0
    ? sets.get(type.path[0].text)
    : undefined;
}

function isBottom(type: TypeNode): boolean {
  return (
    type.kind === 'LiteralType' &&
    type.value.kind === 'StringLiteral' &&
    bottoms.includes(type.value.value)
  );
}

function namesBottom(union: UnionType): boolean {
  return union.members.some(isBottom) && !union.members.every(isBottom);
}

/** `union` rewritten without its bottoms. */
function withoutBottoms(source: IstaSource, union: UnionType): string {
  return union.members
    .filter((member) => !isBottom(member))
    .map((member) => rendered(source, member))
    .join(' | ');
}

/** The set a binder written `in` `operand` is within once rewritten: a set, or a union naming a bottom. */
function setWithin(source: IstaSource, operand: TypeNode): string | undefined {
  return (
    setOf(operand) ??
    (operand.kind === 'UnionType' && namesBottom(operand)
      ? withoutBottoms(source, operand)
      : undefined)
  );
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
 * `M: Persistence` for a binder written `M in Mark`, `S: Captures` for `S in Sendability`, or the
 * union for one `in` a union naming a bottom, keeping its default rewritten; undefined for any other
 * binder.
 */
function setParameter(source: IstaSource, binder: TypeBinder): string | undefined {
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
  const set = setWithin(source, part.operand);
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
