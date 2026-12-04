/**
 * The two passes migrating proposal 22's old condition spellings, run on either side of the meaning
 * flip, so each rewrites only what it reads unambiguously and never its own output.
 *
 * - `conditions-exact`, under the old meanings: a case's exact braces, `case { … }:`, become
 *   `case exactly { … }:`, and braces read as a struct type where a shape will stand get `struct`
 *   (decision 32: nested braces inherit their site's kind). Both keep what the source means.
 * - `conditions`, once the flip has made braces take their site's kind: `is` becomes the bare form
 *   (`T: C`), `and` after an `in` part, and `extends` after `infer V`, where a `:` would chain colons;
 *   an old struct constraint drops its `struct`, and bare `struct`, every struct, is `{}`.
 */

import type { SyntaxNode, SyntaxTree } from '../../../../src/compiler/syntax/tree/index.ts';
import { spanIn } from '../../../../src/compiler/syntax/tree/positions.ts';
import {
  ancestorsOf,
  nodesUnder,
  parentOf,
} from '../../../../src/compiler/syntax/tree/traversal.ts';
import {
  type ConditionPartNode,
  type FieldsNode,
  fieldsKindOf,
} from '../../../../src/compiler/syntax/types/conditions.ts';
import { type Edit, insertion } from '../../../../src/foundation/text/edits.ts';
import type { IstaSource, Pass, Rewrite } from '../../pass.ts';
import { isCaseTop, isOldConstraint, newKindOf } from './sites.ts';

export const conditionsExact: Pass = ({ tree }) =>
  nodesUnder(tree, tree.root).flatMap((node): Rewrite[] => {
    if (node.kind === 'ConditionPart' && isExactCase(tree, node)) {
      const at = spanIn(tree, node.operand.span).start;
      return [{ rule: 'exact case', edits: [insertion(at, 'exactly ')] }];
    }
    if (node.kind === 'Fields' && !node.isStruct && becomesShape(tree, node)) {
      const at = spanIn(tree, node.span).start;
      return [{ rule: 'struct type in a condition', edits: [insertion(at, 'struct ')] }];
    }
    return [];
  });

export const conditions: Pass = (ista) =>
  nodesUnder(ista.tree, ista.tree.root).flatMap((node): Rewrite[] => {
    if (node.kind === 'ConditionPart' && node.relation === 'is' && startsWithIs(ista, node)) {
      return [{ rule: 'is', edits: [isRewritten(ista, node)] }];
    }
    if (node.kind === 'Fields' && isOldConstraint(ista.tree, node)) {
      const edit = constraintRewritten(ista, node);
      return edit === undefined ? [] : [{ rule: 'struct constraint', edits: [edit] }];
    }
    return [];
  });

/** Whether `part` is a case's old exact braces, `case { … }:`. */
function isExactCase(tree: SyntaxTree, part: ConditionPartNode): boolean {
  return (
    part.relation === undefined &&
    part.operand.kind === 'Fields' &&
    !part.operand.isStruct &&
    isCaseTop(tree, part)
  );
}

/** Whether braces read as a struct type today stand where a shape will. */
function becomesShape(tree: SyntaxTree, node: FieldsNode): boolean {
  const part = parentOf(tree, node);
  const exactCase = part?.kind === 'ConditionPart' && isExactCase(tree, part);
  return (
    !(exactCase || inNewCondition(tree, node)) &&
    fieldsKindOf(tree, node) === 'structType' &&
    newKindOf(tree, node) === 'shape'
  );
}

/** Whether `node` is in a binder's condition written in the new spelling, which means it already. */
function inNewCondition(tree: SyntaxTree, node: SyntaxNode): boolean {
  const condition = ancestorsOf(tree, node).find((each) => each.kind === 'Condition');
  return (
    condition?.kind === 'Condition' &&
    parentOf(tree, condition)?.kind === 'TypeBinder' &&
    condition.alternatives.flat().every((part) => part.relation !== 'is')
  );
}

/** Whether `part` starts with its `is`, as the first operand of `is A & B` does. */
function startsWithIs({ tree }: IstaSource, part: ConditionPartNode): boolean {
  return spanIn(tree, part.span).start !== spanIn(tree, part.operand.span).start;
}

/** `is` respelled for its site: `and` after `in U`, `extends` after `infer V`, else `:`. */
function isRewritten({ source, tree }: IstaSource, part: ConditionPartNode): Edit {
  const word = spanIn(tree, part.span).start;
  const span = { start: word, end: word + 'is'.length };
  const condition = parentOf(tree, part);
  const binder = condition === undefined ? undefined : parentOf(tree, condition);
  if (condition?.kind === 'Condition' && condition.alternatives.flat()[0] !== part) {
    return { span, text: 'and' };
  }
  if (binder !== undefined && parentOf(tree, binder)?.kind === 'InferType') {
    return { span, text: 'extends' };
  }
  const before = source.text.slice(0, word).trimEnd().length;
  return { span: { start: before, end: span.end }, text: ':' };
}

/**
 * An old struct constraint as a shape: `struct { … }` is `{ … }`, bare `struct` is `{}`; an indented
 * block under `struct` is left for a person, the removed spelling reporting it.
 */
function constraintRewritten({ source, tree }: IstaSource, node: FieldsNode): Edit | undefined {
  const span = spanIn(tree, node.span);
  const braces = source.text.indexOf('{', span.start);
  if (braces !== -1 && braces < span.end) {
    return { span: { start: span.start, end: braces }, text: '' };
  }
  return node.entries.length === 0 ? { span, text: '{}' } : undefined;
}
