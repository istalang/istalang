/** Instance keys and names: how an instance of an owner or a nested body is keyed and spelled. */

import { lineMapOf } from '../../../../foundation/text/line-map.ts';
import { positionText } from '../../../../foundation/text/locations.ts';
import type { Span } from '../../../../foundation/text/span.ts';
import type { FunctionInstance } from '../../../checker/surface/calls/witness-closing/index.ts';
import { qualifiedNameOf } from '../../../checker/surface/qualified-names.ts';
import type { ModuleId } from '../../../program/module-ids.ts';
import { programModule } from '../../../program/modules.ts';
import type { SyntaxTree } from '../../../syntax/tree/index.ts';
import { spanIn } from '../../../syntax/tree/positions.ts';
import type { LoweringChecker } from '../../declared-types.ts';
import { nestedSpanOf } from '../../functions/bodies.ts';
import type { EntryKeys } from './entry-keys.ts';
import {
  type BodyOwner,
  type ConversionEntry,
  hasInstance,
  type NestedInstance,
  ownerModule,
} from './index.ts';

/** A conversion's name: both types' table keys. */
export function conversionName(checker: LoweringChecker, entry: ConversionEntry): string {
  return `${checker.keys.type(entry.from)} as ${checker.keys.type(entry.to)}`;
}

/** The key of a nested function's entry: its owner's, then its own. */
export function nestedKey(keys: EntryKeys, nested: NestedInstance): string {
  return `${ownerKey(keys, nested.owner)}#${keys.nested(nested.node, nested.owner)}`;
}

/** An owner's key: its body's, then each field loop pass it is lowered in, by loop and field. */
function ownerKey(keys: EntryKeys, owner: BodyOwner): string {
  const own = bodyKey(keys, owner);
  const passes = (owner.passes ?? []).map(
    ({ header, field }) => `[${String(keys.fieldLoop(header, owner))}.${field}]`,
  );
  return `${own}${passes.join('')}`;
}

/** The key of the syntax and specialization a nested body reads. */
function bodyKey(keys: EntryKeys, owner: BodyOwner): string {
  switch (owner.kind) {
    case 'annotation':
      return `annotation ${keys.annotation(owner.annotation, owner)}`;
    case 'constant':
    case 'contextConstant':
      return `${owner.kind} ${keys.declaration(owner.declaration)}`;
    case 'defaults':
      return `${instanceKey(keys, owner.instance)}=`;
    case 'function':
      return instanceKey(keys, owner.instance);
    default: {
      const unhandled: never = owner;
      return unhandled;
    }
  }
}

/**
 * An entry's name in parts, which spell it joined: the members of a family (`EntryIdentity.body`)
 * have their parts in the same places, each type argument and field a part of its own, so a shared
 * entry's name spells `_` for a part its members differ in (../folding/).
 */
export type NameParts = readonly string[];

/** Where `nested` stands: its owner's module, its span there, and that module's tree. */
export function nestedPlace(
  checker: LoweringChecker,
  nested: NestedInstance,
): { readonly module: ModuleId; readonly span: Span; readonly tree: SyntaxTree } {
  const module = ownerModule(checker, nested.owner);
  const { tree } = programModule(checker.program, module);
  return { module, tree, span: spanIn(tree, nestedSpanOf(checker.program, module, nested.node)) };
}

/** A nested function's name: its owner's, then its own name, or the line and column of a lambda. */
export function nestedNameParts(checker: LoweringChecker, nested: NestedInstance): NameParts {
  const { node } = nested;
  const own =
    node.name === undefined ? `lambda@${lambdaPosition(checker, nested)}` : node.name.text;
  const passes = (nested.owner.passes ?? []).flatMap(({ field }) => ['[', field, ']']);
  return [...ownerNameParts(checker, nested.owner), ...passes, `.${own}`];
}

function lambdaPosition(checker: LoweringChecker, nested: NestedInstance): string {
  const { tree, span } = nestedPlace(checker, nested);
  return positionText(lineMapOf(tree.source).positionAt(span.start));
}

function ownerNameParts(checker: LoweringChecker, owner: BodyOwner): NameParts {
  if (owner.kind === 'annotation') {
    return [`${owner.module}.annotation`];
  }
  return hasInstance(owner)
    ? instanceNameParts(checker, owner.instance)
    : [qualifiedNameOf(checker, owner.declaration)];
}

/** The key two instances share exactly when they are one entry. */
export function instanceKey(keys: EntryKeys, instance: FunctionInstance): string {
  const typeArguments = instance.typeArguments.map((type) => keys.type(type));
  return `${keys.declaration(instance.declaration)}<${typeArguments.join(',')}>`;
}

/**
 * An instance's name in the Definition (definition.md, "Names"): the declaration's, with its type
 * arguments' table keys.
 */
export function instanceNameParts(checker: LoweringChecker, instance: FunctionInstance): NameParts {
  const { declaration, typeArguments } = instance;
  const name = qualifiedNameOf(checker, declaration);
  if (typeArguments.length === 0) {
    return [name];
  }
  const spelled = typeArguments.flatMap((type, at) => [
    at === 0 ? '<' : ', ',
    checker.keys.type(type),
  ]);
  return [name, ...spelled, '>'];
}
