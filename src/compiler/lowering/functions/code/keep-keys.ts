/**
 * The keys a `park` spells its site and what it keeps by (docs/work/stable-persistence/design.md
 * §2, §3): what a frame stands at and holds, by meaning, so another build of the same function,
 * optimized or not, names them alike, and a snapshot is read by meaning.
 *
 * - **A position** is a node's span in its entry's normalized code (formatter/normalized-code.ts),
 *   `@start-end`: where the code is written, not when lowering met it, so two nodes starting
 *   together stay apart and nothing but the function's own code moves it.
 * - **A role** tells apart what one node gives several of (`#cursor`, `#step`, `#wait`, `#case0`),
 *   never the order they were allocated in.
 * - **A field loop's pass** a body is lowered in, inside a loop unrolled at compile time, adds the
 *   loop's header and the field it visits, `[@start-end:field]`, never a block of the flow.
 * - **A node a desugaring built** is spelled by the written node it stands for and its part in the
 *   sugar's core (`~part`), as the checker's durable keys say: no text wrote it.
 * - **A name no text wrote** (one the parser added, as `__caller`) is spelled `^name`.
 * - Code lowering synthesizes has no syntax of its own, so a role alone names what it keeps: its
 *   code is the toolchain's, the same for every program.
 */

import { normalizedCode } from '../../../../formatter/normalized-code.ts';
import { unreachable } from '../../../../foundation/structures/unreachable.ts';
import type { DurableKeyQueries } from '../../../checker/surface/durable-keys.ts';
import type { SyntaxNode, SyntaxTree } from '../../../syntax/tree/index.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { FieldPassStep } from '../../tables/instances/index.ts';

/**
 * What a register holds or a park stands at: a node of the entry's code, a role, or both; and for
 * a name at `at`, what it is spelled by where no text wrote it (a name the parser added).
 */
export interface KeptMeaning {
  readonly at?: NodeOf<string>;
  readonly role?: string;
  readonly unwritten?: string;
}

/**
 * Where an entry's keys are spelled: its tree, the node its code is of, the passes it is in, and
 * the written node a node a desugaring built stands for (`DurableKeyQueries.written`).
 */
export interface KeyScope {
  readonly tree: SyntaxTree;
  readonly root: SyntaxNode;
  readonly passes: readonly FieldPassStep[];
  readonly written: DurableKeyQueries['written'];
}

/** `meaning`'s key in code lowering synthesized, which has no syntax: its role alone. */
export function roleKey({ role }: KeptMeaning): string {
  return role === undefined ? '' : `#${role}`;
}

/** `meaning`'s key in `scope` (the banner). */
export function keepKey(scope: KeyScope, { at, role, unwritten }: KeptMeaning): string {
  const spelledRole = roleKey({ ...(role === undefined ? {} : { role }) });
  const code = normalizedCode(scope.tree, scope.root);
  const spanOf = (node: NodeOf<string>) => code.spanOf(node);
  const position = (node: NodeOf<string>) => {
    const span = spanOf(node) ?? unreachable(`No text wrote the ${node.kind} a key names.`);
    return `@${String(span.start)}-${String(span.end)}`;
  };
  const passes = scope.passes.map(({ header, field }) => `[${position(header)}:${field}]`).join('');
  const written = at === undefined ? undefined : scope.written(at);
  if (written !== undefined && unwritten !== undefined && spanOf(written.at) === undefined) {
    return `^${unwritten}${passes}${spelledRole}`;
  }
  const spelledAt =
    written === undefined
      ? ''
      : `${position(written.at)}${written.part === undefined ? '' : `~${written.part}`}`;
  return `${spelledAt}${passes}${spelledRole}`;
}
