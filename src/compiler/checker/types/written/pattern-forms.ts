/**
 * A type written as a type pattern writes one (§11.3), which is what may stand right of a written
 * `-` (§4.2, Rule 6): literals, `None` and the types patterns name, `any(…)`, and tuples, unions
 * and optionals of these. This is the form, which only syntax shows; whether a test tells the
 * values apart is the algebra's `isTestable`, which a difference narrowing builds asks too. A
 * pattern gives no type arguments, so a name giving them, or naming a generic type, a trait or a
 * type parameter, is no pattern's; nor is a key-indexed or member type, `keyof(…)`, or a function
 * or struct type, whatever it reduces to.
 */

import { type Handlers, handlerOf } from '../../../../foundation/structures/kind-table.ts';
import type { ModuleId } from '../../../program/program.ts';
import type { NamedType, TypeNode } from '../../../syntax/types/index.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import { namedPathOf } from './named-paths.ts';
import { patternTypeOf } from './pattern-types.ts';

/** Where a type is written: the module, and what of the checker reading its names takes. */
interface Writing {
  readonly checker: Pick<
    CheckerContext,
    'aliasedType' | 'bindings' | 'typeRules' | 'wellKnownEntity'
  >;
  readonly module: ModuleId;
}

const refused = (): boolean => false;
const accepted = (): boolean => true;

// biome-ignore-start lint/style/useNamingConvention: the keys are the tree's node kinds.
const patternForms: Handlers<Writing, TypeNode, [], boolean> = {
  NamedType: (writing, node) => namesAsPattern(writing, node),
  LiteralType: accepted,
  AnyType: accepted,
  OptionalType: (writing, node) => writtenAsPattern(writing, node.inner),
  ParenthesizedType: (writing, node) => writtenAsPattern(writing, node.inner),
  TupleType: (writing, node) => node.elements.every((each) => writtenAsPattern(writing, each)),
  UnionType: (writing, node) => node.members.every((each) => writtenAsPattern(writing, each)),
  // Reported where it was read.
  Missing: accepted,
  Invalid: accepted,
  FunctionType: refused,
  StructType: refused,
  ReferenceType: refused,
  MeetType: refused,
  DifferenceType: refused,
  MemberType: refused,
  IndexedType: refused,
  KeyofType: refused,
  InferType: refused,
};
// biome-ignore-end lint/style/useNamingConvention: the keys are the tree's node kinds.

/** Whether `node`, written in `writing`'s module, is written as a type pattern writes a type. */
export function writtenAsPattern(writing: Writing, node: TypeNode): boolean {
  return handlerOf(patternForms, node)(writing, node);
}

/**
 * Whether `node` names a type as a pattern does (`patternTypeOf`), with no type arguments and no
 * associated type past it. A name that doesn't resolve was reported.
 */
function namesAsPattern({ checker, module }: Writing, node: NamedType): boolean {
  const { entity, members } = namedPathOf(checker.bindings, module, node);
  return (
    entity === undefined ||
    (node.typeArguments.length === 0 &&
      members.length === 0 &&
      patternTypeOf(checker, entity).kind === 'type')
  );
}
