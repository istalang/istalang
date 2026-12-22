/**
 * Which functions an expression names as a value (§6.4): a top-level name, plain (`inc`) or through a
 * namespace (`math.inc`), a static function through its type (`Duration.zero`), or a variant with
 * fields as its enum's constructor (§5.3), qualified (`Result.Ok`) or bare (`Ok`), whose enum is
 * then the one the expected function type's result is: a variant without fields is a value, never a
 * function. Choosing among them is named-functions.ts's.
 */

import { staticName } from '../../../../../../foundation/language/names/static-names.ts';
import type { FunctionsEntity } from '../../../../../binder/entities/functions.ts';
import type { Entity } from '../../../../../binder/entities/index.ts';
import type { VariantNaming } from '../../../../../binder/entities/types.ts';
import { directFunction } from '../../../../../binder/function-names.ts';
import {
  declaredFunctionName,
  fieldsFunctionOf,
} from '../../../../../syntax/declarations/field-defaults.ts';
import type { MemberAccess } from '../../../../../syntax/expressions/access/index.ts';
import type { Identifier } from '../../../../../syntax/tree/node.ts';
import type { BodyContext } from '../../../../contexts/body/body-context.ts';
import { staticTargetOf } from '../../../../resolution/choosing/argument-homes.ts';
import type { Candidate } from '../../../../resolution/choosing/candidates.ts';
import { staticCandidates } from '../../../../resolution/choosing/static-candidates.ts';
import type { FunctionNaming } from '../../../../surface/calls/call-sites.ts';
import { plainResultExpected } from '../../../../types/fitting/expected/index.ts';
import { typeText } from '../../../../types/text/type-text.ts';
import type { Type } from '../../../../types/type/index.ts';
import { accessOwner } from '../../../../types/written/names/named-types.ts';
import { variantMeant } from '../../../variants/bare-variants.ts';
import { visibleFunctions } from './named-candidates.ts';

/**
 * Functions an expression names as a value: where, by what name in messages, which, and any type
 * arguments written after the name.
 */
export interface NamedFunctions {
  readonly site: FunctionNaming;
  readonly name: string;
  /** The functions it may mean where a value of `expected` is wanted. */
  readonly candidates: (expected: Type | undefined) => readonly Candidate[];
  readonly written?: readonly Type[] | undefined;
}

/**
 * The functions `node` names, when it names functions: a top-level name, plain or through a
 * namespace, a type's static functions, or a variant's constructor, with any type arguments written
 * after it; undefined for anything else.
 */
export function namedFunctions(
  context: BodyContext,
  node: FunctionNaming,
): NamedFunctions | undefined {
  if (node.kind === 'TypeApplication') {
    const named = namedFunctions(context, node.target);
    const written = node.typeArguments.map((argument) => context.resolveType(argument));
    return named === undefined ? undefined : { ...named, site: node, written };
  }
  if (node.kind === 'Identifier') {
    return namedBy(context, node, context.entityOf(node));
  }
  if (node.isOptional) {
    return undefined;
  }
  const owner = accessOwner(context, node);
  const qualified = context.entityOf(node.member);
  if (qualified !== undefined) {
    return namedBy(context, node, qualified);
  }
  const target = owner === undefined ? undefined : staticTargetOf(context.checker, owner);
  if (owner === undefined || target === undefined) {
    return undefined;
  }
  const name = node.member.text;
  const candidates = staticCandidates(context.checker, context.module, target, name);
  return candidates.length === 0
    ? undefined
    : { site: node, name: staticName(typeText(owner), name), candidates: () => candidates };
}

/** The functions `entity`, what `site` names, is: a top-level set, or a variant's constructor. */
function namedBy(
  context: BodyContext,
  site: Identifier | MemberAccess,
  entity: Entity | undefined,
): NamedFunctions | undefined {
  switch (entity?.kind) {
    case 'functions':
      return topLevelFunctions(context, site, entity);
    case 'variant':
    case 'variants':
      return variantConstructors(context, site, entity);
    default:
      return undefined;
  }
}

/** A top-level function set named at `site`: its overloads, and what ADL finds for a call. */
function topLevelFunctions(
  context: BodyContext,
  site: Identifier | MemberAccess,
  entity: FunctionsEntity,
): NamedFunctions {
  const name = site.kind === 'Identifier' ? site : site.member;
  return {
    site,
    name: name.text,
    candidates: () => visibleFunctions(context, site, entity),
  };
}

/**
 * The constructor a variant's name may mean (§5.3): a qualified variant's own, undefined for one
 * without fields, a value and never a function; or, for a bare name where a function is expected,
 * that of the variant its result means (../../../variants/bare-variants.ts): with none expected, or
 * a value of another type, a bare name is the variant itself.
 */
function variantConstructors(
  context: BodyContext,
  site: Identifier | MemberAccess,
  naming: VariantNaming,
): NamedFunctions | undefined {
  const { checker } = context;
  if (naming.kind === 'variant') {
    const constructs = fieldsFunctionOf(naming.enum, naming.variant);
    return constructs === undefined
      ? undefined
      : {
          site,
          name: declaredFunctionName(constructs),
          candidates: () => [directFunction(constructs)],
        };
  }
  return {
    site,
    name: naming.name,
    candidates: (expected) => {
      const result = plainResultExpected(expected, checker.fitting);
      const chosen = result && variantMeant(checker.inputs, naming, result);
      const constructs = chosen && fieldsFunctionOf(chosen.enum, chosen.variant);
      return constructs === undefined ? [] : [directFunction(constructs)];
    },
  };
}
