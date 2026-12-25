/**
 * The function sets of called names no scope defines (§13.1): a set with no overloads of its own,
 * which argument-dependent lookup fills, and which the checker reports when it finds none.
 *
 * Per module, the set each name denotes is kept while the module's items are, as entities are kept
 * with their nodes (../entities/index.ts), so an edit inside a body keeps it, and everything the
 * checker took over about it.
 */

import { memo, SequenceMemo, weakly } from '../../../foundation/structures/memo/index.ts';
import type { ModuleId } from '../../program/module-ids.ts';
import type { Module } from '../../syntax/declarations/index.ts';
import type { FunctionsEntity } from '../entities/functions.ts';
import type { Entity } from '../entities/index.ts';

/**
 * Whether `entity` is such a set: a function set holding no overload, where one bound to a declared
 * name holds one at least. The one reader of that encoding, here beside what makes it.
 */
export function declaresNothing(entity: Entity): boolean {
  return entity.kind === 'functions' && entity.overloads.length === 0;
}

const unseenFunctions = new SequenceMemo<Module['items'][number], Map<string, FunctionsEntity>>(
  weakly,
);

/** The empty function set `name`, called in module `id` of `items` and declared by no scope, denotes. */
export function unseenFunction(
  id: ModuleId,
  items: Module['items'],
  name: string,
): FunctionsEntity {
  const ofModule = unseenFunctions.get(items, () => new Map<string, FunctionsEntity>());
  return memo(
    ofModule,
    name,
    () => ({ kind: 'functions', origin: { module: id, name }, overloads: [] }) as const,
  );
}
