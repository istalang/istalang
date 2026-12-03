/**
 * Whether a type may stand for a member parameter (§8.1): `S in U` stands for exactly one member of
 * `U`, so its argument, to a call or to a type, written or inferred, must be one: a member, or a
 * member parameter whose own union's members all are, which each instantiation makes one of them.
 * Never several, nor a type outside `U`, nor a type parameter that could be any type. Inference
 * fills one only so (types/inference/infer.ts `#filling`), and an argument is checked here; both
 * read the rule `isOneMember` states.
 */

import { declaredFunctionName } from '../../../syntax/declarations/field-defaults.ts';
import type { Declaration } from '../../../syntax/declarations/index.ts';
import type { TypeParameter } from '../../../syntax/declarations/type-parameters.ts';
import type { SyntaxNode } from '../../../syntax/tree/index.ts';
import { parentOf } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { UseSite } from '../../contexts/use-site.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';
import { hasMember } from '../identity/identity.ts';
import { isSimpleMark, standsForOneKind } from '../marks/marks.ts';
import { typeText } from '../text/type-text.ts';
import type { Type } from '../type/index.ts';
import { membersOf, namesOneType } from '../type/index.ts';
import type { TypeRules } from '../type/type-rules.ts';

/** Whether `type` stands for one member of `union`, as a member parameter's argument must. */
export function isOneMember(
  union: Type,
  type: Type,
  memberUnionOf: TypeRules['memberUnionOf'],
): boolean {
  if (hasMember(union, type)) {
    return true;
  }
  const own = memberUnionOf(type);
  return (
    own !== undefined && membersOf(own).every((member) => isOneMember(union, member, memberUnionOf))
  );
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
  parameter: TypeParameter,
  argument: Type,
  union: Type | undefined,
): boolean {
  const { checker } = site;
  if (argument.kind === 'error' || union === undefined) {
    return true;
  }
  if (isOneMember(union, argument, checker.fitting.memberUnionOf)) {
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
  parameter: TypeParameter,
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
  parameter: TypeParameter,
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
export function namesMemberParameter(checker: CheckerContext, parameter: TypeParameter): boolean {
  return (
    parameter.memberOf !== undefined &&
    namesOneType(checker.resolveType(checker.moduleOf(parameter), parameter.memberOf), checker)
  );
}
