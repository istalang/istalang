/**
 * The key that binds an extern function-table entry to its native (docs/arch/definition.md,
 * "Externs"): the declaring module's canonical name, the function's declared name, and its
 * declared parameter types, `/std/prelude.op_add(Int, Int)`.
 *
 * - Keys are persisted inside Definitions and matched against host tables, so they are an
 *   identity, never a message. Their types are rendered here and nowhere else: every named type is
 *   module-qualified (`/std/prelude.Optional<Int>`, never `Int?`), so two modules' `Point`s never share
 *   a key, and no wording elsewhere can change one.
 * - Types are the declared ones, type parameters included (`/std/prelude.push(&/std/prelude.Array<T>, T)`),
 *   so every instantiation of a generic extern shares one native while overloads differ. A generic
 *   function's instance a host starts is one function of its own, so its key spells its type
 *   arguments, then its parameters as they take them: `/pkg/m.wrap<Int>(Int)`.
 * - Lowering builds keys from declarations, and natives from their own tables, both through
 *   `externKey`, so the two can't drift apart. A natives table spells its types with the builders
 *   in native-keys.ts.
 * - A rest parameter is spelled with its `...`, as in
 *   `/pkg/audit.log(String, .../std/prelude.Array<String>)`: its host function takes the array the
 *   call collects (§6.1, §17.3). No std native takes one.
 * - An extern constant has no parameters to tell overloads apart, so its key is its qualified
 *   name alone: `/pkg/purchase.approvalDeadline` (§17.3).
 */

import { qualifiedName } from '../../foundation/language/well-known/index.ts';
import type { Persistence } from '../../foundation/language/well-known/marks.ts';

/** A declared type, as a key spells it. */
export type KeyType =
  | { readonly kind: 'primitive'; readonly name: string }
  | { readonly kind: 'named'; readonly name: string; readonly arguments: readonly KeyType[] }
  | { readonly kind: 'parameter'; readonly name: string }
  | { readonly kind: 'tuple'; readonly elements: readonly KeyType[] }
  /** An anonymous struct (§5.2), spelled by its fields, which are all it has. */
  | {
      readonly kind: 'anonymous';
      readonly fields: readonly { readonly name: string; readonly type: KeyType }[];
    }
  | {
      readonly kind: 'function';
      /** Its kind where it has one of the two; an unmarked function type has none (§9.1). */
      readonly persistence?: Persistence | undefined;
      readonly parameters: readonly KeyType[];
      readonly result: KeyType;
    }
  /** `any(A & B)` (§8.3), spelled by its traits, sorted, since they are a set. */
  | { readonly kind: 'any'; readonly traits: readonly KeyType[] }
  /** A literal type (§4.3), spelled as its literal: `"draft"`, `-1`, `true`. */
  | { readonly kind: 'literal'; readonly text: string }
  /**
   * `A | B` (§4.2), spelled by its members, sorted, since they are a set; `T | None` is spelled
   * `/std/prelude.Optional<T>` instead, as keys spelled it before unions, so no host table changes.
   */
  | { readonly kind: 'union'; readonly members: readonly KeyType[] }
  /** `A & B` (§4.2), spelled by its parts, sorted, since they are a set. */
  | { readonly kind: 'meet'; readonly parts: readonly KeyType[] }
  /** `A - P` (§4.2): the values of `of` that aren't of `minus`. */
  | { readonly kind: 'difference'; readonly of: KeyType; readonly minus: KeyType };

export interface ExternSignature {
  /** The declaring module's canonical name, such as `/std/prelude` or `/pkg/purchase/approve`. */
  readonly module: string;
  /** The declared name, with its owner type for a static function: `Slot.create`. */
  readonly name: string;
  /**
   * The type arguments of a generic function's instance a host starts (§17.3), every one, its
   * mark's included; none for an extern, whose instances share one native.
   */
  readonly typeArguments?: readonly KeyType[];
  readonly parameters: readonly KeyParameter[];
}

/** A parameter as a key spells it: its type, and how it is passed. */
export interface KeyParameter {
  readonly type: KeyType;
  readonly passing: 'value' | 'reference' | 'rest';
}

export function externKey(signature: ExternSignature): string {
  const typeArguments = signature.typeArguments ?? [];
  const instance =
    typeArguments.length === 0 ? '' : `<${typeArguments.map(keyTypeText).join(', ')}>`;
  return `${qualifiedName(signature)}${instance}${keyParametersText(signature.parameters)}`;
}

/** The parameters as a key spells them after its name: `(&/pkg/m.T, Int)`. */
export function keyParametersText(parameters: readonly KeyParameter[]): string {
  const texts = parameters.map(
    (parameter) => `${markerOf(parameter)}${keyTypeText(parameter.type)}`,
  );
  return `(${texts.join(', ')})`;
}

/** What a key writes before a parameter's type: `&` for a reference, `...` for the rest. */
function markerOf(parameter: KeyParameter): string {
  switch (parameter.passing) {
    case 'reference':
      return '&';
    case 'rest':
      return '...';
    case 'value':
      return '';
    default: {
      const unhandled: never = parameter.passing;
      return unhandled;
    }
  }
}

/**
 * A type as keys and function-table names spell it: module-qualified, without sugar. Tuple and
 * function types read as `checker/types/text/type-text.ts` writes them for messages; the two stay
 * apart on purpose: a key is a persisted identity, so a change of wording there must never reach
 * it.
 */
export function keyTypeText(type: KeyType): string {
  switch (type.kind) {
    case 'primitive':
    case 'parameter':
      return type.name;
    case 'named':
      return type.arguments.length === 0
        ? type.name
        : `${type.name}<${type.arguments.map(keyTypeText).join(', ')}>`;
    case 'tuple':
      return `(${type.elements.map(keyTypeText).join(', ')}${type.elements.length === 1 ? ',' : ''})`;
    case 'anonymous':
      return `struct { ${type.fields.map((field) => `${field.name}: ${keyTypeText(field.type)}`).join(', ')} }`;
    case 'function':
      return `${functionKeyHead(type.persistence)}${type.parameters.map(keyTypeText).join(', ')}) -> ${keyTypeText(type.result)}`;
    case 'any':
      return `any ${type.traits.map(keyTypeText).sort().join(' & ')}`;
    case 'literal':
      return type.text;
    case 'union':
      return type.members.map(memberText).sort().join(' | ');
    case 'meet':
      return type.parts.map(operandText).sort().join(' & ');
    case 'difference':
      return `${operandText(type.of)} - ${operandText(type.minus)}`;
    default: {
      const unhandled: never = type;
      return unhandled;
    }
  }
}

/** What a function type of kind `persistence` starts with in a key, its parameters after. */
export function functionKeyHead(persistence: Persistence | undefined): string {
  return `${persistence === undefined ? '' : `${persistence} `}fn(`;
}

/** A type beside `|` as a key spells it: a function in parentheses, whose result the rest would join. */
function memberText(type: KeyType): string {
  return type.kind === 'function' ? `(${keyTypeText(type)})` : keyTypeText(type);
}

/**
 * A type beside `&` or `-` as a key spells it: in parentheses where its own operator or arrow would
 * read as part of the whole, so two types never share a key, and one reads back (key-reading.ts). This is the keys' own rule beside the
 * checker's type text, which keys can't import and which may change its wording; keep them apart.
 */
function operandText(type: KeyType): string {
  const text = keyTypeText(type);
  return type.kind === 'union' ||
    type.kind === 'meet' ||
    type.kind === 'difference' ||
    type.kind === 'any' ||
    type.kind === 'function'
    ? `(${text})`
    : text;
}
