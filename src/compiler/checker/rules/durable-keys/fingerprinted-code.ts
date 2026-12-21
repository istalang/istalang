/**
 * What a function's fingerprint covers (docs/work/stable-persistence/design.md §2): the source its
 * code means what it means by, so equal parts are an unchanged function, whose persisted frame
 * another build may resume, and any edit to them refuses it. Lowering digests the parts
 * (lowering/functions/code/fingerprints.ts).
 *
 * - **Its own normalized code** (formatter/normalized-code.ts), the functions it nests included.
 * - **The types it reaches:** each its values have, its signature's, its callees' results' and its
 *   instance's type arguments, then, at any depth, what each is built from and the fields and variants it holds.
 *   Each is its key, which spells an alias or an inferred type by what it is now, and a declared
 *   type's normalized code. A type argument counts though generic code never names it: a field loop
 *   runs over its fields.
 * - **The functions it calls or names,** those a wait runs included, each its key and the
 *   normalized code of its signature. A requirement called through a constraint or an `any` value is
 *   the trait's function: which one meets it is judged by its own fingerprint.
 * - **Never a callee's body,** nor what surrounds a nested function: only what stands under its own
 *   node counts.
 *
 * Identity is never spelled here a second way: keys are index.ts's, code the formatter's.
 */

import { normalizedCode } from '../../../../formatter/normalized-code.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NominalDeclaration } from '../../../syntax/declarations/associated-types.ts';
import { isFieldsFunction } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import { nodesUnder } from '../../../syntax/tree/traversal.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import { waitCallsMade } from '../../surface/calls/wait-calls.ts';
import type { DurableKeyQueries, WrittenCode } from '../../surface/durable-keys.ts';
import { declaredKeyOf } from '../../surface/qualified-names.ts';
import { typeKeys } from '../../types/identity/type-keys/index.ts';
import { type HeldReader, heldPartsOf, heldView } from '../../types/properties/value-walk.ts';
import type { Type } from '../../types/type/index.ts';
import { typeChildren } from '../../types/type/type-children.ts';

/** What reading a function's fingerprinted parts reads of a checked program. */
export type FingerprintingChecker = HeldReader &
  Pick<
    CheckerContext,
    | 'inputs'
    | 'moduleOf'
    | 'parametersOf'
    | 'resultOf'
    | 'languageFunctions'
    | 'wellKnownType'
    | 'typeRules'
  >;

/** How the durable keys spell what a part names. */
interface PartKeys extends Pick<DurableKeyQueries, 'declaration' | 'written'> {
  readonly type: (type: Type) => string;
}

/** Each program's fingerprinted parts, its types' and signatures' spelled once. */
export class FingerprintedCode {
  readonly #checker: FingerprintingChecker;
  readonly #keys: PartKeys;
  readonly #types = new Map<string, string>();
  readonly #reached = new Map<string, readonly Type[]>();
  readonly #callees = new WeakMap<FunctionDeclaration, string>();

  constructor(checker: FingerprintingChecker, keys: PartKeys) {
    this.#checker = checker;
    this.#keys = keys;
  }

  /** The parts `code`'s fingerprint covers (the banner), spelled, in one order for equal sets. */
  partsOf({ module, node, bodies, typeArguments }: WrittenCode): readonly string[] {
    const tree = this.#checker.inputs.treeOf(module);
    const under = new Set<NodeOf<string>>(nodesUnder(tree, node));
    const stands = (site: NodeOf<string>) => under.has(this.#keys.written(site).at);
    const calls = bodies
      .flatMap((body) => body.madeCalls())
      .filter(({ site }) => stands(site))
      .flatMap((made) => [made.call, ...waitCallsMade(this.#checker, made)]);
    const types = [
      ...typeArguments,
      ...bodies.flatMap((body) => typesIn(body, node, stands)),
      ...calls.map((call) => this.#checker.resultOf(call.function)),
    ];
    return [
      normalizedCode(tree, node).text,
      ...sortedOnce(this.#typeParts(types)),
      ...sortedOnce(calls.map((call) => this.#calleePart(call))),
    ];
  }

  /** The part of each type `types` reach (the banner). */
  #typeParts(types: readonly Type[]): readonly string[] {
    const reached = new Map<string, Type>();
    const pending = [...types];
    for (let type = pending.pop(); type !== undefined; type = pending.pop()) {
      const key = typeKeys.typeKey(type);
      if (!reached.has(key)) {
        reached.set(key, type);
        pending.push(...this.#reachedFrom(key, type));
      }
    }
    return [...reached].map(([key, type]) => memo(this.#types, key, () => this.#typePart(type)));
  }

  /** What `type`, keyed `key`, reaches one step down: what it is built from, and what it holds. */
  #reachedFrom(key: string, type: Type): readonly Type[] {
    return memo(this.#reached, key, () => [
      ...typeChildren(type),
      ...heldPartsOf(heldView(this.#checker), type),
    ]);
  }

  #typePart(type: Type): string {
    const key = this.#keys.type(type);
    return type.kind === 'nominal' ? `${key} ${this.#codeOf(type.entity.declaration)}` : key;
  }

  /** The function `call` runs: its key and its signature's code. */
  #calleePart(call: ResolvedCall): string {
    const { function: callee } = call;
    return memo(this.#callees, callee, () => {
      if (isFieldsFunction(callee)) {
        // No text of its own: the type it builds, which the call reaches, is what its fields are.
        return this.#keys.declaration(callee);
      }
      // A trait's function and a local one are in no overload set to be keyed among.
      const key =
        call.kind === 'requirement' || callee.isLocal
          ? declaredKeyOf(this.#checker, callee)
          : this.#keys.declaration(callee);
      return `${key} ${this.#signatureOf(callee)}`;
    });
  }

  /** `declaration`'s normalized code without its body. */
  #signatureOf(declaration: FunctionDeclaration): string {
    const { inputs } = this.#checker;
    const module = this.#checker.moduleOf(declaration);
    const { text, spanOf } = normalizedCode(inputs.treeOf(module), declaration);
    const body = inputs.bodyOf(module, declaration);
    if (body === undefined) {
      return text;
    }
    const span = spanOf(body) ?? unreachable('No printer printed a function’s body by itself.');
    return `${text.slice(0, span.start)}${text.slice(span.end)}`;
  }

  #codeOf(declaration: NominalDeclaration): string {
    const { inputs, moduleOf } = this.#checker;
    return normalizedCode(inputs.treeOf(moduleOf(declaration)), declaration).text;
  }
}

/** The types of what `body` types where `stands` says, and of the function `node` it checks. */
function typesIn(
  body: CheckedBody,
  node: WrittenCode['node'],
  stands: (site: NodeOf<string>) => boolean,
): readonly Type[] {
  const nested = node.kind === 'ContextConstantDeclaration' ? undefined : body.functionOf(node);
  return [
    ...body.madeTypes().flatMap(({ site, type }) => (stands(site) ? [body.concrete(type)] : [])),
    nested === undefined ? body.result : nested.type,
  ];
}

function sortedOnce(parts: readonly string[]): readonly string[] {
  return [...new Set(parts)].sort(compareOrdered);
}
