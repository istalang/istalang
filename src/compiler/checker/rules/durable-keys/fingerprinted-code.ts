/**
 * What a function's fingerprint covers (docs/work/stable-persistence/design.md §2): its text, and
 * what each place in that text resolves to, so equal parts are an unchanged function, whose
 * persisted frame another build may resume, and any edit reaching it refuses it. Lowering digests
 * the parts (lowering/functions/index.ts), then what the instance's frames keep with them
 * (lowering/tables/keys/lowered-fingerprints.ts), which refuses what a fact missed here would move.
 *
 * - **Its own normalized code** (formatter/normalized-code.ts), the functions it nests included.
 * - **What each place is:** the types its nodes have, and the function each call or naming
 *   resolves to, a wait's own among them, by its key, its signature's normalized code, its result
 *   and its context, which its body decides (§6.1). Each stands with its place. Rejected: the set
 *   of types and functions mentioned, which two inferred results swapping their types leave equal,
 *   a frame's registers then misread.
 * - **What surrounds a nested function,** where its code reads it: each capture's type, and whether
 *   it is a cell or a copy, which the function holding it decides.
 * - **The types reached from these** and from its instance's type arguments, at any depth: each its
 *   key, a declared one's normalized code, and its parts' keys, a declared one's in order, so a field typed by an
 *   alias is what the alias is now, and the `dispose` taking it, declared apart from it, since what
 *   may reach a disposable is held to its block's end (§16). A type argument counts though generic
 *   code never names it: a field loop runs over its fields.
 * - **Never a callee's body** but for the context it needs. A requirement called through a
 *   constraint or an `any` value is the trait's function: which one meets it is judged by its own
 *   fingerprint, and that one coming to need a context leaves its caller's alone, what the caller
 *   keeps at its waits being the same.
 *
 * Identity is never spelled here a second way: keys are index.ts's, code the formatter's.
 */

import { normalizedCode } from '../../../../formatter/normalized-code.ts';
import { compareOrdered } from '../../../../foundation/language/values/order.ts';
import { nodesReachedFrom } from '../../../../foundation/structures/graphs/reachable.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { NominalDeclaration } from '../../../syntax/declarations/associated-types.ts';
import { isFieldsFunction } from '../../../syntax/declarations/field-defaults.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { SyntaxTree } from '../../../syntax/tree/index.ts';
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
import type { NominalType, Type } from '../../types/type/index.ts';
import { typeChildren } from '../../types/type/type-children.ts';

/** What reading a function's fingerprinted parts reads of a checked program. */
export type FingerprintingChecker = HeldReader &
  Pick<
    CheckerContext,
    | 'inputs'
    | 'moduleOf'
    | 'parametersOf'
    | 'contextParameterOf'
    | 'resultOf'
    | 'disposalOf'
    | 'reachesDisposable'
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
  readonly #parts = new Map<string, readonly Type[]>();
  readonly #callees = new WeakMap<FunctionDeclaration, string>();

  constructor(checker: FingerprintingChecker, keys: PartKeys) {
    this.#checker = checker;
    this.#keys = keys;
  }

  /** The parts `code`'s fingerprint covers (the banner), spelled. */
  partsOf({ module, node, bodies, typeArguments }: WrittenCode): readonly string[] {
    const tree = this.#checker.inputs.treeOf(module);
    const placeOf = placesIn(tree, node, this.#keys.written);
    const roots: Type[] = [];
    const keyOf = (type: Type) => {
      roots.push(type);
      return this.#keys.type(type);
    };
    const contextOf = (declaration: FunctionDeclaration) => {
      const context = this.#checker.contextParameterOf(declaration);
      return context === undefined ? null : keyOf(context.type);
    };
    const own = node.kind === 'FunctionDeclaration' && !node.isLocal ? contextOf(node) : null;
    const resolved = bodies.flatMap((body) => [
      JSON.stringify(ownShapeOf(body, node, keyOf)),
      ...atPlaces(body.madeTypes(), placeOf, ({ type }) => keyOf(body.concrete(type))),
      ...atPlaces(body.madeCalls(), placeOf, (made) =>
        [made.call, ...waitCallsMade(this.#checker, made)].map((call) => [
          this.#calleePart(call),
          keyOf(this.#checker.resultOf(call.function)),
          contextOf(call.function),
        ]),
      ),
    ]);
    return [
      normalizedCode(tree, node).text,
      JSON.stringify([typeArguments.map(keyOf), own]),
      ...resolved,
      ...this.#typeParts(roots),
    ];
  }

  /** The part of each type `roots` reach (the banner), in one order for one set. */
  #typeParts(roots: readonly Type[]): readonly string[] {
    const met = new Map<string, Type>();
    const identityOf = (type: Type) => {
      const identity = typeKeys.typeKey(type);
      met.set(identity, type);
      return identity;
    };
    const typeAt = (identity: string) => met.get(identity) ?? unreachable('A type met by its key.');
    const reached = nodesReachedFrom(roots.map(identityOf), (identity) =>
      this.#directParts(identity, typeAt(identity)).map(identityOf),
    );
    const parts = [...reached].map((identity) =>
      memo(this.#types, identity, () => this.#typePart(identity, typeAt(identity))),
    );
    return parts.sort(compareOrdered);
  }

  /** What `type`, of `identity`, is built from and what it holds, one level down, in order. */
  #directParts(identity: string, type: Type): readonly Type[] {
    return memo(this.#parts, identity, () => [
      ...typeChildren(type),
      ...heldPartsOf(heldView(this.#checker), type),
    ]);
  }

  /**
   * `type`'s own part. Only a declared type's parts say something by their order, its fields'; any
   * other's order is in its key where it matters, and where it doesn't, as a union's members', it
   * is how one use happened to spell it, the first met for all of them, which an edit anywhere
   * moves.
   */
  #typePart(identity: string, type: Type): string {
    const parts = this.#directParts(identity, type).map((part) => this.#keys.type(part));
    return JSON.stringify([
      this.#keys.type(type),
      type.kind === 'nominal' ? this.#codeOf(type.entity.declaration) : '',
      type.kind === 'nominal' ? parts : parts.sort(compareOrdered),
      this.#checker.reachesDisposable(type),
      type.kind === 'nominal' ? this.#disposalPart(type) : '',
    ]);
  }

  /** What disposes a value of `type`: the `dispose` taking it, declared apart from it (§16). */
  #disposalPart(type: NominalType): string {
    const disposal = this.#checker.disposalOf(type);
    return disposal.kind === 'none' ? '' : `${disposal.kind} ${this.#calleePart(disposal.call)}`;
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

/** Where a node stands in a function's code, spelled; undefined for one standing outside it. */
type PlaceOf = (site: NodeOf<string>) => string | undefined;

/**
 * Where each node under `node` stands: its written node's span in `node`'s normalized code, and
 * its part of its sugar; for one no text wrote, its place among those.
 */
function placesIn(
  tree: SyntaxTree,
  node: WrittenCode['node'],
  written: DurableKeyQueries['written'],
): PlaceOf {
  const { spanOf } = normalizedCode(tree, node);
  const under = nodesUnder(tree, node);
  const spans = new Map<NodeOf<string>, string>();
  let unwritten = 0;
  for (const each of under) {
    const span = spanOf(each);
    if (span === undefined) {
      unwritten += 1;
    }
    spans.set(each, span === undefined ? `#${unwritten}` : `@${span.start}-${span.end}`);
  }
  return (site) => {
    const { at, part } = written(site);
    const place = spans.get(at);
    return place === undefined || part === undefined ? place : `${place}~${part}`;
  };
}

/** What `body` made at places of the code, each spelled after its place, ordered by place. */
function atPlaces<Made extends { readonly site: NodeOf<string> }>(
  made: readonly Made[],
  placeOf: PlaceOf,
  spell: (made: Made) => unknown,
): readonly string[] {
  return made
    .flatMap((each) => {
      const place = placeOf(each.site);
      return place === undefined ? [] : [{ place, spelled: JSON.stringify([place, spell(each)]) }];
    })
    .sort((first, second) => compareOrdered(first.place, second.place))
    .map(({ spelled }) => spelled);
}

/** What the function `node`, checked in `body`, is as a whole: its result, or its type and captures. */
function ownShapeOf(
  body: CheckedBody,
  node: WrittenCode['node'],
  keyOf: (type: Type) => string,
): unknown {
  const nested = node.kind === 'ContextConstantDeclaration' ? undefined : body.functionOf(node);
  if (nested === undefined) {
    return keyOf(body.result);
  }
  const captures = nested.captures.map(({ entity, type }) => [
    entity.name.text,
    keyOf(type),
    body.inCell(entity.name),
  ]);
  return [keyOf(nested.type), captures];
}
