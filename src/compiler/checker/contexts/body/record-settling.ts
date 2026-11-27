/**
 * How a body's records are written again once the type arguments its locals' uses decide have
 * settled (proposal 21, Rule 3; wiring/body/scopes/open-locals.ts): each kind of record with the
 * settled types in place, as it was recorded otherwise, never laid out as an instantiation reads
 * it. Each table of records says which kind it holds as it is made (../passes/passes.ts `table`),
 * and the body writes every table again at once (`Passes.settleBody`), so no fact keeps a variable
 * once its body has settled.
 *
 * A constraint scope's own variables are written out otherwise, record by record as each scope
 * settles (`Scopes.recorded`), since a scope settles while the body is still being checked and what
 * reads a record after it must see it solved. The open locals settle once, after every record is
 * written, so their tables are written again whole, here.
 *
 * The recording context owns the type-bearing fact slots. An instantiated view interprets the same
 * slots with concrete readers and supplies its own handling of fit steps.
 */

import type { ChainLink } from '../../surface/body/checked-body.ts';
import type { AssignedPart } from '../../surface/body/checked-fit.ts';
import type { CheckedFunction } from '../../surface/body/checked-function.ts';
import type { IterationForm } from '../../surface/body/checked-iteration.ts';
import type { ResolvedCall } from '../../surface/calls/resolved-call.ts';
import type { FieldRead } from '../../surface/fields/checked-field.ts';
import type { CheckedPattern, TargetBinding } from '../../surface/patterns/checked-pattern.ts';
import type { FieldMember, Type } from '../../types/type/index.ts';

/** The type-bearing record families interpreted by settling and instantiation. */
export interface FactSlots {
  readonly field: (field: FieldMember) => FieldMember;
  readonly target: (binding: TargetBinding) => TargetBinding;
  readonly assigned: (part: AssignedPart) => AssignedPart;
  readonly function: (checked: CheckedFunction) => CheckedFunction;
  readonly pattern: (checked: CheckedPattern) => CheckedPattern;
  readonly iteration: (form: IterationForm) => IterationForm;
  readonly chain: (link: ChainLink) => ChainLink;
  readonly fieldRead: (read: FieldRead) => FieldRead;
}

export interface RecordSettling extends FactSlots {
  readonly type: (type: Type) => Type;
  readonly call: (call: ResolvedCall) => ResolvedCall;
}
