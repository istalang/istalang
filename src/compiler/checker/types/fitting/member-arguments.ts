/**
 * Whether a type may stand for a member parameter (§8.1): `S in U` stands for exactly one member of
 * `U`, so its argument, to a call or to a type, written or inferred, must be one: a member, or a
 * member parameter whose own union's members all are, which each instantiation makes one of them.
 * Never several, nor a type outside `U`, nor a type parameter that could be any type. Inference
 * fills one only so (types/inference/infer.ts `#filling`), and an argument is checked here; both
 * read the rule `isOneMember` states. Which parameters stand for one member (`standsForOneMember`)
 * and which written unions name one type already (`namesOneType`) live here too.
 */

import type { TypeBinder } from '../../../syntax/declarations/binders.ts';
import { declaredFunctionName } from '../../../syntax/declarations/field-defaults.ts';
import type { Declaration } from '../../../syntax/declarations/index.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import { writtenMemberOf } from '../../../syntax/types/conditions.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { memberUnionOf, unionStoodFor } from '../conditions/reading/guarantees.ts';
import { hasMember } from '../identity/identity.ts';
import { isSimpleMark, standsForOneKind } from '../marks/marks.ts';
import { typeText } from '../text/type-text.ts';
import type { Type, TypeParameterType, VariableType } from '../type/index.ts';
import { membersOf, standingTypeParameterOf } from '../type/index.ts';
import type { TypeRules } from '../type/type-rules.ts';

/** Whether `type` stands for one member of `union`, as a member parameter's argument must. */
export function isOneMember(union: Type, type: Type, rules: Pick<TypeRules, 'knownOf'>): boolean {
  if (hasMember(union, type)) {
    return true;
  }
  const own = unionStoodFor(type, rules);
  return own !== undefined && membersOf(own).every((member) => isOneMember(union, member, rules));
}

/**
 * Whether `argument` may stand for `parameter`, one member of `union`, its member union read with
 * the arguments given the other parameters; reports at `site` when it can't. A parameter with no
 * member union takes any.
 * A mark parameter is a member parameter as any (proposal 8, Rule 3): `K in "live"` takes no
 * `"ista"`. The bottom given where one of the two kinds is needed is simple code calling what needs
 * a kind, which a mark on that code mends, and is told so.
 */
export function standsForMember(
  site: UseSite,
  parameter: TypeBinder,
  argument: Type,
  union: Type | undefined,
): boolean {
  const { checker } = site;
  if (argument.kind === 'error' || union === undefined) {
    return true;
  }
  if (isOneMember(union, argument, checker.fitting)) {
    return true;
  }
  site.report((at) =>
    standsForOneKind(checker, parameter) && isSimpleMark(argument)
      ? checkerDiagnostics.oneKindOfEither(at, kindHolderName(checker, parameter))
      : checkerDiagnostics.notMemberArgument(
          at,
          parameter.name.text,
          typeText(union),
          typeText(argument),
        ),
  );
  return false;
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

/** The declarations that write type parameters. */
type GenericDeclaration = Extract<
  Declaration,
  {
    kind:
      | 'FunctionDeclaration'
      | 'StructDeclaration'
      | 'SharedStructDeclaration'
      | 'EnumDeclaration'
      | 'ExternStructDeclaration'
      | 'TraitDeclaration'
      | 'TypeAliasDeclaration';
  }
>;

const genericKinds: ReadonlySet<string> = new Set<GenericDeclaration['kind']>([
  'FunctionDeclaration',
  'StructDeclaration',
  'SharedStructDeclaration',
  'EnumDeclaration',
  'ExternStructDeclaration',
  'TraitDeclaration',
  'TypeAliasDeclaration',
]);

function isGenericDeclaration(node: SyntaxNode): node is SyntaxNode & GenericDeclaration {
  return genericKinds.has(node.kind);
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
 * Whether the member parameter `parameter` is written of a type standing for one type already
 * (`S in S`, `A in B, B in A`, `K in W.Mode`): a mistake (§8.1).
 */
export function namesMemberParameter(checker: CheckerContext, parameter: TypeBinder): boolean {
  const memberOf = writtenMemberOf(parameter);
  return (
    memberOf !== undefined &&
    namesOneType(checker.resolveType(checker.moduleOf(parameter), memberOf), checker)
  );
}

/**
 * Whether `type`, written after `in`, names among its members one standing for one type already
 * rather than listing members to choose from (§8.1, §8.2): a member parameter, or an associated
 * type, opaque. A member bound naming one is a mistake, and bounds nothing, so nothing follows it
 * round a cycle (`type Mode in Self.Mode | "live"`).
 */
export function namesOneType(type: Type, reader: MemberUnionReader): boolean {
  return membersOf(type).some(
    (member) => isMemberParameter(member, reader) || member.kind === 'associated',
  );
}

/** What says the union a type parameter stands for one member of: its condition, the checker's. */
export type MemberUnionReader = Pick<CheckerContext, 'conditionOf'>;

/**
 * Whether `parameter` stands for one member of a union (§8.1), `reader` having one for it: written
 * after its `in`, known without resolving it, so a union's own members are asked of while it
 * resolves; or, an `infer` variable, where it stands (§4.6).
 */
export function standsForOneMember(parameter: TypeBinder, reader: MemberUnionReader): boolean {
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
