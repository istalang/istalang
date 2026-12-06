/**
 * What tools ask of a checked program (denotation.ts). A query reads what it needs and nothing
 * more: the bodies holding a node and the declarations it names are checked on demand, and a type
 * node's type is read after the item holding it is checked whole, since only checking decides
 * which type nodes denote types. So an answer never depends on what was asked before it.
 */

import type { VariableEntity } from '../../binder/entities/variables.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { FunctionDeclaration } from '../../syntax/declarations/functions.ts';
import { argumentValue } from '../../syntax/expressions/calls/arguments.ts';
import type { Call } from '../../syntax/expressions/calls/index.ts';
import { calledName } from '../../syntax/expressions/calls/readings.ts';
import type { StringLiteral } from '../../syntax/expressions/literals/literals.ts';
import type { SyntaxNode } from '../../syntax/tree/index.ts';
import type { Identifier } from '../../syntax/tree/node.ts';
import { parentOf } from '../../syntax/tree/traversal.ts';
import type { TypeNode } from '../../syntax/types/index.ts';
import type { CheckerContext } from '../contexts/context.ts';
import { bodyHolding } from '../contexts/passes/holding-body.ts';
import { signatureOf } from '../resolution/choosing/choice.ts';
import { valuedMember } from '../resolution/choosing/members/member-clashes.ts';
import { membersNamed, methodsNamed } from '../resolution/choosing/members/member-meaning.ts';
import type { Denotation, JoinedBody, LookupQueries } from '../surface/denotation.ts';
import { heldTypes } from '../types/properties/value-walk.ts';
import { boundText } from '../types/text/condition-text.ts';
import { typeText } from '../types/text/type-text.ts';
import { knownOf } from '../types/traits/conditions/known.ts';
import { conditionSpelling } from '../types/traits/trait-bounds/spelling.ts';
import type { Type } from '../types/type/index.ts';
import { denotationsOf } from './denotations/index.ts';
import { itemHolding } from './holders.ts';
import { keyDenotationsOf } from './key-denotations.ts';
import { accessibleMembers } from './members.ts';
import { namesReadByName } from './names-read-by-name.ts';

export class Lookup implements LookupQueries {
  readonly #checker: CheckerContext;
  readonly accessibleMembersOf: LookupQueries['accessibleMembersOf'];

  constructor(checker: CheckerContext) {
    this.#checker = checker;
    this.accessibleMembersOf = accessibleMembers(checker);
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

  boundTextOf(type: Type): string | undefined {
    if (type.kind !== 'parameter' && type.kind !== 'associated') {
      return undefined;
    }
    return boundText(
      typeText(type),
      knownOf(this.#checker, type),
      conditionSpelling(this.#checker, type),
    );
  }

  namesReadByName(module: ModuleId): ReadonlySet<string> {
    return namesReadByName(this.#checker, module, (node) => this.typeOfNode(module, node));
  }

  holdsShared(type: Type): boolean {
    const checker = this.#checker;
    return heldTypes(checker, type).some((held) => checker.sharedValueOf(held) !== undefined);
  }

  isChangeable(variable: VariableEntity): boolean {
    const module = this.#checker.bindings.moduleOf(variable);
    if (module === undefined) {
      return false;
    }
    // A parameter's declaring name stands in no body, but its function's body declares it.
    const { owner } = variable;
    const holder =
      owner.kind === 'Parameter' ? parentOf(this.#checker.inputs.treeOf(module), owner) : undefined;
    const body =
      this.bodyHolding(module, variable.name) ??
      (holder?.kind === 'FunctionDeclaration' ? this.#checker.bodyOf(holder) : undefined);
    return body?.isChangeable(variable) ?? false;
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
