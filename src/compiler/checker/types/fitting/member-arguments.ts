/**
 * Whether a type may stand for a member parameter (§8.1): `S in U` stands for exactly one member of
 * `U`, so its argument, to a call or to a type, written or inferred, must be one: a member, or a
 * member parameter whose own union's members all are, which each instantiation makes one of them,
 * a key set among those (`K: keyof(R)`) giving it only keys `U` holds.
 * Never several, nor a type outside `U`, nor a type parameter that could be any type. Inference
 * fills one only so (types/inference/infer.ts `#filling`), and an argument is checked here; both
 * read the rule `isOneMember` states. Which parameters stand for one member (`standsForOneMember`)
 * and which written unions name one type already (`namesOneType`) live here too, and the one report
 * of an argument that isn't one member (`memberMismatch`), whoever finds it: a call's arguments, a
 * bound checked, a type's arguments.
 */

import type { Diagnostic } from '../../../../foundation/diagnostics/diagnostic.ts';
import {
  type GenericDeclaration,
  isGenericDeclaration,
  type TypeBinder,
} from '../../../syntax/declarations/binders.ts';
import { declaredFunctionName } from '../../../syntax/declarations/field-defaults.ts';
import type { AnchoredSpan } from '../../../syntax/tree/positions.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import { writtenMemberOf } from '../../../syntax/types/conditions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { unionOf } from '../algebra/index.ts';
import { isWithin } from '../conditions/implication.ts';
import { memberUnionOf } from '../conditions/reading/guarantees.ts';
import { isLiteralEach, unionStoodFor } from '../conditions/reading/open-bounds.ts';
import { hasMember } from '../identity/identity.ts';
import { holdsOnlyKinds } from '../marks/marks.ts';
import { unaliased } from '../parts/spellings.ts';
import { typeText } from '../text/type-text.ts';
import { opaqueKeysOf } from '../type/computed/computed-types.ts';
import { isSimpleMark } from '../type/functions/code-marks.ts';
import type { Type, TypeParameterType, VariableType } from '../type/index.ts';
import { membersOf, standingTypeParameterOf } from '../type/index.ts';
import type { TypeRules } from '../type/type-rules.ts';

/** Whether `type` stands for one member of `union`, as a member parameter's argument must. */
export function isOneMember(union: Type, type: Type, rules: TypeRules): boolean {
  if (hasMember(union, type)) {
    return true;
  }
  const own = unionStoodFor(type, rules);
  return (
    own !== undefined &&
    membersOf(own).every(
      (member) => isOneMember(union, member, rules) || givesLiteralsOf(union, member, rules),
    )
  );
}

/**
 * Whether each literal `some` may be, one or several (`keyof(R)`, `K: keyof(R)`), is a member of
 * `union`: within its literals, never its other members, as `"a"` is within `String` and no member.
 */
function givesLiteralsOf(union: Type, some: Type, rules: TypeRules): boolean {
  const literals = membersOf(union).filter((member) => isLiteralEach(member, rules));
  return isLiteralEach(some, rules) && isWithin(some, unionOf(literals, rules), rules);
}

/**
 * Reports at `site` that `argument`, given `parameter`, is no one member of `union`. A mark
 * parameter is a member parameter as any (proposal 8, Rule 3): `K in Live` takes no `Ista`. The
 * bottom given where one of the two kinds is needed is simple code calling what needs a kind, which
 * a mark on that code mends, and is told so. A union in error is told nothing: it was reported where
 * it is written, and taking any argument instead would make overloads look alike.
 */
export function reportNotOneMember(
  site: UseSite,
  parameter: TypeBinder,
  argument: Type,
  union: Type,
): void {
  if (union.kind === 'error') {
    return;
  }
  const { checker } = site;
  const name = parameter.name.text;
  site.report((at) => {
    if (holdsOnlyKinds(union) && isSimpleMark(argument)) {
      return checkerDiagnostics.oneKindOfEither(at, kindHolderName(checker, parameter));
    }
    // Several members are one type within the union, which `within` takes (Rule 6).
    return membersOf(argument).length > 1 && isWithin(argument, union, checker.typeRules)
      ? checkerDiagnostics.unionForMember(at, name, unionText(union), typeText(argument))
      : memberMismatch(at, { parameter: name, union, found: argument, several: false });
  });
}

/** What `memberMismatch` reports of: the parameter as named, its union, the argument's type. */
interface MemberMismatch {
  readonly parameter: string;
  /** Undefined where no condition says it. */
  readonly union: Type | undefined;
  readonly found: Type;
  /** Whether a value of `found` may be several members, rather than none. */
  readonly several: boolean;
}

/**
 * The report that an argument of `found` gave a member parameter no one member of `union`: several
 * a value may be, to narrow first (5130), or none of them (5131). The union is spelled as written
 * and listed where that reads otherwise: `keyof(Balance)` as `"days" | "person"`, or keys not known
 * yet (§5.2).
 */
export function memberMismatch(
  at: AnchoredSpan,
  { parameter, union, found, several }: MemberMismatch,
): Diagnostic<AnchoredSpan> {
  const report = several
    ? checkerDiagnostics.severalMembersArgument
    : checkerDiagnostics.notMemberArgument;
  return report(at, parameter, union === undefined ? '_' : unionText(union), typeText(found));
}

/**
 * `union` spelled, and listed after where its members read otherwise: the one spelling every report
 * of a member parameter's union gives (`memberMismatch`, `reportNotOneMember`).
 */
function unionText(union: Type): string {
  const spelled = typeText(union);
  const members = unaliased(union);
  // Keys of a struct not known yet are opaque (§5.2): no list says which they are.
  const listed =
    opaqueKeysOf(members) === undefined ? typeText(members) : "keys this call doesn't know yet";
  return spelled === listed ? spelled : `${spelled}, ${listed}`;
}

/** How a message names what the kind parameter `parameter` is the kind of: its declaration. */
function kindHolderName(
  lookup: Pick<CheckerContext, 'moduleOf' | 'inputs'>,
  parameter: TypeBinder,
): string {
  const owner = declaringOf(lookup, parameter);
  if (owner === undefined) {
    return `'${parameter.name.text}'`;
  }
  return owner.kind === 'FunctionDeclaration'
    ? `'${declaredFunctionName(owner)}'`
    : `'${owner.name.text}'`;
}

/** The declaration whose type parameter `parameter` is. */
function declaringOf(
  lookup: Pick<CheckerContext, 'moduleOf' | 'inputs'>,
  parameter: TypeBinder,
): GenericDeclaration | undefined {
  const tree = lookup.inputs.treeOf(lookup.moduleOf(parameter));
  for (let node = parentOf(tree, parameter); node !== undefined; node = parentOf(tree, node)) {
    if (isGenericDeclaration(node)) {
      return node;
    }
  }
  return undefined;
}

/**
 * Whether `type`, written after `in`, names among its members one standing for one type already
 * rather than listing members to choose from (§8.1, §8.2): a member parameter, or an associated
 * type, opaque. A member bound naming one is a mistake, and bounds nothing, so nothing follows it
 * round a cycle (`type Mode in Self.Mode | Live`).
 */
export function namesOneType(type: Type, reader: MemberUnionReader): boolean {
  return (
    namesMemberParameter(type, reader) || membersOf(type).some(({ kind }) => kind === 'associated')
  );
}

/** Whether a member of `type` is a member parameter, one type already (§8.1). */
export function namesMemberParameter(type: Type, reader: MemberUnionReader): boolean {
  return membersOf(type).some((member) => isMemberParameter(member, reader));
}

/** What says the union a type parameter stands for one member of: its condition, the checker's. */
export type MemberUnionReader = Pick<CheckerContext, 'conditionOf'>;

/**
 * Whether `parameter` stands for one member of a union (§8.1), `reader` having one for it: written
 * after its `in`, known without resolving it, so a union's own members are asked of while it
 * resolves; or, an `infer` variable, where it stands (§4.6).
 */
function standsForOneMember(parameter: TypeBinder, reader: MemberUnionReader): boolean {
  return (
    writtenMemberOf(parameter) !== undefined ||
    memberUnionOf(reader.conditionOf(parameter)) !== undefined
  );
}

/**
 * Whether `type` stands for exactly one member of a union (§8.1): a member parameter, `K in U`, or
 * a key a mapped type or a field loop ranges over (`within`). Each instantiation makes it a value
 * of one member, never of the union around it.
 */
function isMemberParameter(
  type: Type,
  reader: MemberUnionReader,
): type is TypeParameterType | VariableType {
  if (type.kind !== 'parameter' && type.kind !== 'variable') {
    return false;
  }
  const standing = standingTypeParameterOf(type);
  return (
    type.memberOf !== undefined || (standing !== undefined && standsForOneMember(standing, reader))
  );
}
