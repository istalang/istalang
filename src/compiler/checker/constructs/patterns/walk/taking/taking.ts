/**
 * Taking a value apart into targets (§11.3, §4.5): one target takes it whole, several a tuple of
 * as many, and a tuple or struct destructuring each of its parts. A pattern's walk (walk/index.ts)
 * and an assignment's (constructs/statements/assignments.ts) take apart the same way; only what
 * stands at their leaves differs, and what a mistake does, which each says through its own `take`
 * and `report`.
 */

import type { Diagnostic } from '../../../../../../foundation/diagnostics/diagnostic.ts';
import type { Pattern, PatternPart } from '../../../../../syntax/patterns/index.ts';
import type { Destructuring, FieldTarget } from '../../../../../syntax/statements/targets.ts';
import type { NodeOf } from '../../../../../syntax/tree/node.ts';
import type { AnchoredSpan } from '../../../../../syntax/tree/positions.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import type { FieldStep, PartStep } from '../../../../surface/patterns/checked-steps.ts';
import type { PatternTest } from '../../../../surface/patterns/checked-tests.ts';
import type { FieldMember } from '../../../../types/type/index.ts';
import { guardShape, type Shape } from '../../exhaustiveness/shape-forms.ts';
import { structKey, tupleKey } from '../../exhaustiveness/shape-keys.ts';
import { nameOfHead } from './covers.ts';
import { elementParts, fieldPart, structParts } from './element-parts.ts';
import { ownTypeOf, takenApart, type ValuePart } from './parts.ts';
import {
  byHead,
  type KindTake,
  type PartTaken,
  shapedTake,
  type Take,
  typedTake,
} from './takes.ts';

/**
 * Where a value is taken apart: the body checking it, and where a mistake in what takes it apart is
 * reported, which refuses a pattern (walk/index.ts `WalkedPattern.refused`).
 */
export interface Reporting {
  readonly context: BodyContext;
  readonly report: (diagnostic: Diagnostic<AnchoredSpan>) => void;
}

/**
 * How a walk takes the targets a value is taken apart into: where it reports, and each target.
 * `Step` is what its parts' paths are made of: a pattern's may read an array's items or test a
 * member, an assignment's never does, so its paths are positions and fields.
 */
export interface Taking<Target, Step extends PartStep = PartStep> extends Reporting {
  /** The construct taking the value apart, which a choice made now on it names (Rule 2). */
  readonly site: NodeOf<string>;
  /** Takes `target` over the part of the value it reaches: what it takes (takes.ts). */
  readonly take: (target: Target, part: ValuePart<Step>) => Take;
}

/** What `target` takes of `part`, with the part's own type. */
export function partTaken<Target, Step extends PartStep>(
  taking: Taking<Target, Step>,
  target: Target,
  part: ValuePart<Step>,
): PartTaken {
  return { own: ownTypeOf(part), take: taking.take(target, part) };
}

/**
 * Takes a value of `part` apart into `targets`, at `span`: one takes it whole, and several a tuple
 * of as many, as if parenthesized (§4.5).
 */
export function takeTargets<Target, Step extends PartStep>(
  taking: Taking<Target, Step | number | FieldStep>,
  targets: readonly Target[],
  part: ValuePart<Step | number | FieldStep>,
  span: AnchoredSpan,
): void {
  const [only] = targets;
  if (targets.length === 1 && only !== undefined) {
    taking.take(only, part);
  } else {
    takeApart(taking, { kind: 'tuple', elements: targets, span }, part);
  }
}

/**
 * Takes a value of `part` apart as `destructuring` says, each of its targets taking its part: a
 * tuple of exactly as many elements, or a struct value's fields (parts.ts). Which parts the value
 * has is chosen by its type now (proposal 21, Rule 2), a difference's by its left side
 * (`takenApart`).
 */
export function takeApart<Target, Step extends PartStep>(
  taking: Taking<Target, Step | number | FieldStep>,
  destructuring: Destructuring<Target>,
  whole: ValuePart<Step | number | FieldStep>,
): KindTake {
  const part = takenApart({
    ...whole,
    type: taking.context.locals.choosing(whole.type, taking.site),
  });
  if (destructuring.kind === 'tuple') {
    const { elements, span } = destructuring;
    const parts = elementParts(taking, part, elements.length, span);
    return byHead(
      (rows) => constructed(tupleKey, rows),
      elements.map((element, index) => partTaken(taking, element, parts[index] ?? part)),
    );
  }
  const name = nameOfHead(taking.context, destructuring.literal.type);
  const fields = structParts(taking, name, part.type, destructuring.literal.span);
  // What its items may name, as a literal's are, for tools to read (§4.5).
  if (fields !== undefined) {
    taking.context.literals.recordFields(destructuring.literal, fields);
  }
  return takeStructFields(taking, destructuring.items, fields, part);
}

/**
 * Takes a struct value of `part` apart into `items`, each taking the field of `fields` it names,
 * the struct's (element-parts.ts `structParts`); unknown fields, after a report or for an error
 * value, act as a guard.
 */
export function takeStructFields<Target, Step extends PartStep>(
  taking: Taking<Target, Step | FieldStep>,
  items: readonly FieldTarget<Target>[],
  fields: readonly FieldMember[] | undefined,
  part: ValuePart<Step | FieldStep>,
): KindTake {
  const parts = takeFields(taking, items, fields, part);
  return fields === undefined
    ? shapedTake(guardShape)
    : byHead((rows) => constructed(structKey, rows), parts);
}

/**
 * What `items` take of `fields`' fields, by position: what each item takes of its field, all of a
 * field no item names. A field two items take is a guard.
 */
function takeFields<Target, Step extends PartStep>(
  taking: Taking<Target, Step | FieldStep>,
  items: readonly FieldTarget<Target>[],
  fields: readonly FieldMember[] | undefined,
  part: ValuePart<Step | FieldStep>,
): readonly PartTaken[] {
  const taken: PartTaken[] = (fields ?? []).map(({ type }) => ({
    own: type,
    take: typedTake(type),
  }));
  const named = new Set<number>();
  for (const item of items) {
    const field = fieldPart(taking, fields, item, part);
    const { own, take } = partTaken(taking, item.target, field.part);
    if (field.index >= 0) {
      taken[field.index] = { own, take: named.has(field.index) ? shapedTake(guardShape) : take };
      named.add(field.index);
    }
  }
  return taken;
}

/** A constructor's shape, of its arguments'. */
export function constructed(key: string, shapes: readonly Shape[]): Shape {
  return { kind: 'constructor', key, arguments: shapes };
}

/** A walk taking an array's items: each takes its part, and its tests are found. */
export interface ItemTaking extends Taking<Pattern | PatternPart> {
  readonly found: PatternTest[];
}
