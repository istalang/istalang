/**
 * What a pattern's evidence teaches where it matches (../../contexts/narrowing-facts.ts
 * `Evidence`): of the value it matched, at its path, what is known replacing what was, since the
 * pattern was matched against the value as read there, narrowed already; of each part it tested,
 * what is known meeting what was known of the part, which a proof of the whole never says; and of
 * each name it bound (`as r`), the variants it proved of the name's part, so `case Rejected(...) as
 * r` knows `r` holds a `Rejected` as it knows the subject does. The pattern declared the name with
 * the part's type already, so only its variants are news.
 */

import type { VariableEntity } from '../../../binder/entities/variables.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type {
  BoundPart,
  Evidence,
  Facts,
  Known,
  PartProof,
  ValuePath,
} from '../../contexts/narrowing-facts.ts';
import type { AlgebraRules } from '../../types/algebra/algebra-rules.ts';
import { meetOf } from '../../types/algebra/index.ts';
import type { Type } from '../../types/type/index.ts';
import { assume, knownOf } from './facts.ts';
import { type PathReads, variablePath } from './paths.ts';
import { meetVariants } from './variants.ts';

/** What teaching evidence reads of the body. */
export interface EvidenceReads {
  readonly rules: AlgebraRules;
  readonly paths: PathReads;
  /** The type `variable` is declared with. */
  readonly declaredOf: (variable: VariableEntity) => Type;
}

/** A part a test proves something of, at its own path. */
interface ProvedPart {
  readonly path: ValuePath;
  readonly known: Known;
}

/** `facts`, taught what `evidence` proves of the value at `path` (the module's banner). */
export function withEvidence(
  reads: EvidenceReads,
  facts: Facts,
  { path, evidence }: { readonly path: ValuePath | undefined; readonly evidence: Evidence },
): Facts {
  const holds = withParts(
    reads,
    assume(facts, path, { learned: evidence.known, rules: reads.rules }),
    partsAt(path, evidence.parts),
  );
  return (evidence.bound ?? []).reduce(
    (held, bound) => withBound(reads, held, { known: evidence.known, bound }),
    holds,
  );
}

/** `facts`, knowing what each of `parts` holds too, met with what was known of it. */
function withParts(reads: EvidenceReads, facts: Facts, parts: readonly ProvedPart[]): Facts {
  return parts.reduce((held, { path, known }) => {
    const before = knownOf(held, path);
    const type = before === undefined ? known.type : meetOf(before.type, known.type, reads.rules);
    return assume(held, path, { learned: { ...known, type }, rules: reads.rules });
  }, facts);
}

/**
 * `facts`, knowing of the name `bound` binds, where narrowing can know of it, the variants the
 * pattern proves of its part, and where it binds the whole value, those `known` holds too.
 */
function withBound(
  reads: EvidenceReads,
  facts: Facts,
  { known, bound }: { readonly known: Known; readonly bound: BoundPart },
): Facts {
  const variable = variableNamed(reads, bound.name);
  const path = variable === undefined ? undefined : variablePath(reads.paths, variable);
  if (variable === undefined || path === undefined) {
    return facts;
  }
  const variants = meetVariants(bound.variants, bound.whole ? known.variants : undefined);
  const learned = { type: reads.declaredOf(variable), variants };
  return assume(facts, path, { learned, rules: reads.rules });
}

/** The variable `name` binds; undefined where it binds none. */
function variableNamed(reads: EvidenceReads, name: Identifier): VariableEntity | undefined {
  const entity = reads.paths.entityOf(name);
  return entity?.kind === 'variable' ? entity : undefined;
}

/** The parts `parts` proves of the value `path` reaches, each at its own path; none for no path. */
function partsAt(
  path: ValuePath | undefined,
  parts: readonly PartProof[] | undefined,
): readonly ProvedPart[] {
  if (path === undefined || parts === undefined) {
    return [];
  }
  return parts.map(({ steps, ...known }) => ({
    path: { root: path.root, steps: [...path.steps, ...steps] },
    known,
  }));
}
