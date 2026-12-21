/**
 * A type's spelled key (./index.ts).
 *
 * - A type's spelled key (`spelledKey`) is its key with everything it is spelled with: the alias,
 *   associated type or keys it was written through, the node each anonymous struct, mapped type and
 *   field was written at, an `any`'s trait bounds, a union's members and a meet's parts in written
 *   order, and the type `match` use an error type carries. A recursive type spells its graph by its
 *   nodes' spellings and labels, `~i` where a node is reached again, so one spelling closed twice,
 *   by one checker or two, spells alike. Two types are alike in every part
 *   (`sameNormalFormSpelled`) exactly when their spelled keys are equal. A result computed from a
 *   type's spelling, such as a type `match`'s reduction, is kept by this key, never by the type's,
 *   so it never answers one spelling with another's: a later revision would otherwise keep nodes an
 *   earlier tree made.
 * - A key spells each distinct part once and refers to it by number elsewhere, so it grows with the
 *   type's distinct parts, never with how often an alias repeats one (foundation's `SpelledParts`).
 *   Each key spells its graph afresh, so keying every level of a deep type costs what those keys
 *   hold, which grows with the square of its depth as their text does whatever builds it (191
 *   nested structs: 185K characters, 9 ms). Spelling a part by its own memoized key was rejected: a
 *   key embedding another's whole grows with the paths to a part, doubling with each alias level
 *   that holds it twice.
 */

import { type Handlers, handlerOf } from '../../../../../foundation/structures/kind-table.ts';
import { memo } from '../../../../../foundation/structures/memo/index.ts';
import { SpelledParts, spelledWhole } from '../../../../../foundation/structures/spelled-parts.ts';
import type { AliasUse } from '../../type/alias-uses.ts';
import type { FieldSource } from '../../type/conditions/conditions.ts';
import type { FieldMember, Type } from '../../type/index.ts';
import type { RecursiveGraph } from '../../type/recursive-types.ts';
import { unionKeyOf } from '../recursive-terms.ts';
import { numberedIdentities } from './keys.ts';
import { boundKeyOf, identityOf, structureKeyOf, unreducedKeyOf } from './structure.ts';

/** Each type's spelled key. */
const spelledKeys = new WeakMap<Type, string>();

/** Each recursive type graph's spelling. */
const spelledGraphs = new WeakMap<RecursiveGraph, string>();

export function spelledKey(type: Type): string {
  return memo(spelledKeys, type, () => spelledWhole(spelledWith, type));
}

/** `type`'s spelled key, each type it is built from spelled by `key`. */
function spelledWith(type: Type, key: (part: Type) => string): string {
  return `${spelledKindKey(type, key)}${aliasKeyOf(type.alias, key)}`;
}

/**
 * The spelling of a recursive type's graph (the banner): each node's body and label spelled, its
 * parts once each, a node of the graph reached again inside one as `~i`; computed
 * once per graph, which never changes.
 */
function spelledGraph(graph: RecursiveGraph): string {
  return memo(spelledGraphs, graph, () => {
    const parts = new SpelledParts<Type>((part, key) =>
      part.kind === 'recursive' && part.graph === graph ? `~${part.node}` : spelledWith(part, key),
    );
    const nodes = graph.nodes.map(
      (body, index) => `${parts.refOf(body)}${aliasKeyOf(graph.labels[index], parts.refOf)}`,
    );
    return `${parts.table()}~[${nodes.join(';')}]`;
  });
}

/** A type of a kind spelled as its key is, its identities by the module's numbers. */
const structurally = (key: (part: Type) => string, type: Type): string =>
  structureKeyOf(type, numberedIdentities, key);

/** A type of each kind spelled without its alias (`spelledKindKey`). */
const spelledKindKeys: Handlers<(part: Type) => string, Type, [], string> = {
  recursive: (_, type) => `${spelledGraph(type.graph)}#${type.node}`,
  error: (key, type) =>
    type.unreduced === undefined ? '?' : `?${unreducedKeyOf(type.unreduced, key)}`,
  anonymous: (key, type) =>
    `{@${identityOf(type.origin)}:${type.fields.map((field) => spelledFieldKey(field, key)).join(',')}}`,
  any: (key, type) =>
    `any{${type.traitBounds.map((bound) => boundKeyOf(bound, identityOf, key, sourceKey)).join('&')}}`,
  union: (key, type) => unionKeyOf(type.members.map(key)),
  meet: (key, type) => `meet{${type.parts.map(key).join('&')}}`,
  difference: (key, type) => `minus{${key(type.of)},${key(type.minus)}}`,
  mapped: (key, type) => {
    const named = type.named.map((field) => spelledFieldKey(field, key)).join(',');
    const written = `@${identityOf(type.origin)}'${identityOf(type.parameter)}`;
    return `*{${written}:${named}[${key(type.keys)}]:${key(type.value)}}`;
  },
  primitive: structurally,
  literal: structurally,
  nominal: structurally,
  tuple: structurally,
  function: structurally,
  parameter: structurally,
  variable: structurally,
  associated: structurally,
  field: structurally,
  keys: structurally,
  match: structurally,
};

/**
 * `type`'s spelled key without the alias it was written through, its parts spelled by `key`: its
 * key, but for what it is spelled with besides (the banner).
 */
function spelledKindKey(type: Type, key: (part: Type) => string): string {
  return handlerOf(spelledKindKeys, type)(key, type);
}

/** A field's spelled key: its name and type, and where it is declared, with its type there. */
function spelledFieldKey(field: FieldMember, key: (part: Type) => string): string {
  const { declared } = field;
  const where = declared === undefined ? '' : `${sourceKey(declared)}:${key(declared.type)}`;
  return `${field.name}${where}:${key(field.type)}`;
}

export function sourceKey(source: FieldSource | undefined): string {
  return source === undefined ? '' : `@${identityOf(source.node)}/${source.module}`;
}

/**
 * What a type is written through, spelled, its types spelled by `key`: an alias or a shape with
 * its arguments, an owner, or keys.
 */
function aliasKeyOf(alias: AliasUse | undefined, key: (part: Type) => string): string {
  if (alias === undefined) {
    return '';
  }
  switch (alias.kind) {
    case 'alias':
    case 'shape':
      return ` as ${identityOf(alias.declaration)}<${alias.arguments.map(key).join(',')}>`;
    case 'associated':
      return ` as ${key(alias.of)}.${alias.name}`;
    case 'operator':
      return ` as ${alias.operator}[${alias.operands.map(key).join(',')}]`;
    case 'keyof':
      return ` as keyof ${key(alias.of)}`;
    default: {
      const unhandled: never = alias;
      return unhandled;
    }
  }
}
