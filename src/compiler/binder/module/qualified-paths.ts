/**
 * Qualified names as binding reads them (§13.1): whether a head lets its later parts resolve by name,
 * through a module or an enum, and a path still being written, without its missing last part.
 */

import { isMissingName, type QualifiedName } from '../../syntax/tree/node.ts';
import { isAlias, qualifies } from '../entities/index.ts';
import type { LocalEntity } from './scope.ts';

/**
 * Whether a name's later parts can be resolved by name: through a module or an enum, or through
 * whatever a name declared nowhere here, or an alias, turns out to be once linked.
 */
export function mayQualify(head: LocalEntity | undefined): boolean {
  return head === undefined || head.kind === 'import' || qualifies(head) || isAlias(head);
}

/** `parts` without the missing name a path still being written ends in. */
export function withoutMissingLast(parts: QualifiedName): QualifiedName {
  const [head, ...rest] = parts;
  const last = rest.at(-1);
  return last !== undefined && isMissingName(last) ? [head, ...rest.slice(0, -1)] : parts;
}
