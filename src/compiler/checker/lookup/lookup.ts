/**
 * What tools ask of a checked program (denotation.ts). A query reads what it needs and nothing
 * more: the bodies holding a node and the declarations it names are checked on demand, and a type
 * node's type is read after the item holding it is checked whole, since only checking decides
 * which type nodes denote types. So an answer never depends on what was asked before it.
 */

import type { ModuleId } from '../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import type { MemberAccess } from '../../syntax/expressions/access/index.ts';
import { argumentValue } from '../../syntax/expressions/calls/arguments.ts';
import type { Call } from '../../syntax/expressions/calls/index.ts';
import { calledName } from '../../syntax/expressions/calls/readings.ts';
import type { StringLiteral } from '../../syntax/expressions/literals/literals.ts';
import type { SyntaxNode } from '../../syntax/tree/index.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import type { TypeNode } from '../../syntax/types/index.ts';
import { valuedMember } from '../constructs/expressions/access/member-access.ts';
import type { CheckerContext } from '../contexts/context.ts';
import type { Variants } from '../contexts/narrowing-facts.ts';
import { bodyHolding } from '../contexts/passes/holding-body.ts';
import { signatureOf } from '../resolution/choosing/choice.ts';
import { membersNamed, methodsNamed } from '../resolution/choosing/members/member-meaning.ts';
import type { Denotation, JoinedBody, LookupQueries, TypeMembers } from '../surface/denotation.ts';
import { isSimpleKindBound } from '../types/traits/derived/data-kind.ts';
import { knownConstraints } from '../types/traits/known-constraints.ts';
import type { Constraint, Type } from '../types/type/index.ts';
import { readsThroughConstraints } from '../types/type/value-guarantees.ts';
import { denotationsOf } from './denotations/index.ts';
import { itemHolding } from './holders.ts';
import { keyDenotationsOf } from './key-denotations.ts';
import { accessibleMembersOf } from './members.ts';

export class Lookup implements LookupQueries {
  readonly #checker: CheckerContext;

  constructor(checker: CheckerContext) {
    this.#checker = checker;
  }

  parameterDefaultsOf(declaration: FunctionDeclaration): readonly boolean[] {
    return signatureOf(this.#checker, declaration).parameters.map(({ hasDefault }) => hasDefault);
  }

  denotationsOf(module: ModuleId, name: Identifier): readonly Denotation[] {
    return denotationsOf(this.#itemChecked(module, name), module, name);
  }

  keyDenotationsOf(module: ModuleId, literal: StringLiteral): readonly Denotation[] {
    return keyDenotationsOf(this.#itemChecked(module, literal), module, literal);
  }

  bodyHolding(module: ModuleId, node: SyntaxNode): JoinedBody | undefined {
    return bodyHolding(this.#checker, module, node);
  }

  typeOfNode(module: ModuleId, node: TypeNode): Type | undefined {
    return (
      this.bodyHolding(module, node)?.writtenTypeOf(node) ??
      this.#itemChecked(module, node).resolvedTypeOf(node)
    );
  }

  accessibleMembersOf(
    module: ModuleId,
    type: Type,
    access?: MemberAccess,
    variants?: Variants,
  ): TypeMembers {
    return accessibleMembersOf(this.#checker, module, { type, variants }, access);
  }

  memberCallTargets(
    module: ModuleId,
    name: string,
    call: Call,
    body: JoinedBody,
  ): readonly FunctionDeclaration[] | undefined {
    const access = calledName(call);
    if (access.kind !== 'MemberAccess') {
      return undefined;
    }
    const { target } = access;
    const { bindings } = this.#checker;
    const qualifier = target.kind === 'Identifier' ? bindings.entityOf(module, target) : undefined;
    if (qualifier?.kind === 'namespace') {
      const entry = bindings.namespaceMember(module, qualifier, name);
      return entry?.kind === 'functions' ? entry.overloads : [];
    }
    const type = body.typeOf(target);
    if (type === undefined) {
      return [];
    }
    const receiver = this.#checker.producerOf(module, target, type);
    if (valuedMember(membersNamed(this.#checker, module, name, receiver)) !== undefined) {
      return [];
    }
    const argumentTypes = call.arguments.map((arg) => body.typeOf(argumentValue(arg)));
    const { met, unmet } = methodsNamed(this.#checker, module, name, { receiver, argumentTypes });
    return [...met, ...unmet].map((candidate) => candidate.declaration);
  }

  shownConstraintsOf(type: Type): readonly Constraint[] {
    if (!readsThroughConstraints(type)) {
      return [];
    }
    // Simple is never written (proposal 8, Rule 2), so neither is it shown.
    return knownConstraints(this.#checker, type).filter(
      (each) => !isSimpleKindBound(this.#checker, each),
    );
  }

  /** The checker, with the item of `module` holding `node` checked whole. */
  #itemChecked(module: ModuleId, node: SyntaxNode): CheckerContext {
    const item = itemHolding(this.#checker.inputs.treeOf(module), node);
    if (item !== undefined) {
      this.#checker.checkItem(module, item);
    }
    return this.#checker;
  }
}
