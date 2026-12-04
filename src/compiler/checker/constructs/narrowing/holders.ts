/**
 * What a test of a field teaches of the value holding it (proposal 22 decisions 25 and 35): where
 * `x.kind is "circle"` holds, `x` holds no member whose `kind` can't be a `"circle"`, so an
 * `x: Circle | Rect` reads as a `Circle` and an `S` under `{ kind: "circle", r: Float } | { kind:
 * "rect", w: Float }` meets the first alternative alone.
 *
 * - What the test ruled out of the field, its type before less what it holds now, each read
 *   through the bounds of what is open in it (`S["kind"]` as `"circle" | "rect"`), is taken out of
 *   the holder as an `any` of that field (`x - any({ kind: "rect" })`): a member whose field holds
 *   only ruled-out values goes, one that may still hold a tested value stays whole. The algebra
 *   reduces it at once for a union type, and per instantiation for an open one, whose known
 *   condition drops the alternatives implying it (types/traits/conditions/narrowed-conditions.ts).
 * - It climbs the path: a holder narrowed so is a field of its own holder in turn.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { Facts, Known, ValuePath } from '../../contexts/narrowing-facts.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { anyOf, differenceOf, meetOfAll } from '../../types/algebra/index.ts';
import { openTypeBoundOf } from '../../types/conditions/reading/open-bounds.ts';
import { sameNormalForm } from '../../types/identity/identity.ts';
import type { Type } from '../../types/type/index.ts';
import { literalType } from '../../types/type/literals.ts';
import { isPrimitive } from '../../types/type/primitives.ts';
import { convertedTrait } from '../../types/type/traits/trait.ts';
import type { TypeRules } from '../../types/type/type-rules.ts';
import { assume, knownOf } from './facts.ts';
import { declaredAt } from './paths.ts';

/** What narrowing a holder reads of the body. */
export interface HolderReads {
  readonly rules: AlgebraRules & TypeRules;
  /** The type `variable` is declared with. */
  readonly declaredOf: (variable: VariableEntity) => Type;
}

/**
 * `facts`, taught by a test that the value `path` reaches holds `known`: met with what they knew,
 * as `assume` does, and each holder up the path narrowed by it (the banner). Every fact a test or a
 * pattern teaches is learned here, so none leaves its holders wide.
 */
export function taught(
  reads: HolderReads,
  facts: Facts,
  path: ValuePath | undefined,
  known: Known,
): Facts {
  return withHoldersNarrowed(
    reads,
    assume(facts, path, { learned: known, rules: reads.rules }),
    path,
  );
}

/** `facts`, each holder of the value `path` reaches narrowed by what they know of it (the banner). */
function withHoldersNarrowed(reads: HolderReads, facts: Facts, path: ValuePath | undefined): Facts {
  const step = path?.steps.at(-1);
  const part = path === undefined ? undefined : knownOf(facts, path);
  if (path === undefined || step?.kind !== 'field' || part === undefined || !facts.reachable) {
    return facts;
  }
  const holder = { root: path.root, steps: path.steps.slice(0, -1) };
  const held = typeAt(reads, facts, holder);
  const field = held && reads.rules.fieldType(held, literalType(step.name));
  const ruledOut =
    field &&
    differenceOf(closedOf(field, reads.rules), closedOf(part.type, reads.rules), reads.rules);
  if (held === undefined || ruledOut === undefined || isPrimitive(ruledOut, 'Never')) {
    return facts;
  }
  const without = anyOf([{ trait: convertedTrait(step.name), arguments: [ruledOut] }], reads.rules);
  const narrowed = differenceOf(held, without, reads.rules);
  if (sameNormalForm(narrowed, held)) {
    return facts;
  }
  return taught(reads, facts, holder, { ...knownOf(facts, holder), type: narrowed });
}

/** The type the value `path` reaches holds where `facts` stand: as known, else as declared. */
function typeAt(reads: HolderReads, facts: Facts, path: ValuePath): Type | undefined {
  return knownOf(facts, path)?.type ?? declaredAt(path, reads.declaredOf(path.root), reads.rules);
}

/**
 * The type every value of `type` is a value of, read through the bound of each open part (a meet's
 * parts each), so what two such types hold compares: `S["kind"] & "circle"` as `"circle"`.
 */
function closedOf(type: Type, rules: AlgebraRules & TypeRules): Type {
  const parts = type.kind === 'meet' ? type.parts : [type];
  return meetOfAll(
    parts.map((part) => openTypeBoundOf(part, rules) ?? part),
    rules,
  );
}
