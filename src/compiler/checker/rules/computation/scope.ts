/**
 * Constant evaluation checks field defaults in the body's own instantiation. Its checker supplies
 * the same selected-conversion readers as lifetime analysis, alongside declaration lookup, the
 * signatures a witness computed in a requirement's place is typed by, and what a call's callee and
 * result are judged by. What a call of a function computes to is the owner's to say (`calls`): the
 * walk only judges the call and computes its arguments.
 */
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Call } from '../../../syntax/expressions/calls/index.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { CheckedConstant } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { SignatureReader } from '../../resolution/choosing/choice.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { FunctionInstance } from '../../surface/calls/witness-closing/index.ts';
import type {
  ConstantClosureOwner,
  ConstantForm,
} from '../../surface/declared/constants/constant-form.ts';
import type { PartRules } from '../../types/fitting/conversion-parts.ts';
import type { HeldReader } from '../../types/properties/value-walk.ts';
import type { Outcome } from './forms.ts';

/**
 * What a call of a function computes to where the walk meets one (§5.1, §5.5): refused, in an
 * annotation, which stays call-free; refused as data, in a module an app reads without running
 * code (`ProgramInputs.isDataModule`); or run at build time by `run`, the closed instance called
 * with its arguments' forms, one per parameter.
 */
export type ConstantCalls =
  | { readonly kind: 'refused' }
  | { readonly kind: 'data' }
  | {
      readonly kind: 'run';
      readonly run: (
        call: Call,
        instance: FunctionInstance,
        args: readonly ConstantForm[],
      ) => Outcome;
    };

/** What the walk reads: layouts, field defaults, the constant or annotation checked, and others. */
export interface ComputationScope {
  readonly checker: PartRules &
    SignatureReader &
    HeldReader &
    Pick<
      CheckerContext,
      | 'fieldNamed'
      | 'fieldNamesOf'
      | 'defaultsOf'
      | 'moduleOf'
      | 'bindings'
      | 'constantNamed'
      | 'traitObjects'
      | 'fieldsOf'
      | 'typeRules'
      | 'annotations'
      | 'wellKnownType'
      | 'languageFunctions'
      | 'markOf'
      | 'valueKindsOf'
    >;
  readonly owner: ConstantClosureOwner;
  readonly module: ModuleId;
  readonly body: CheckedBody;
  readonly valueNamed: (name: Identifier) => CheckedConstant | undefined;
  readonly calls: ConstantCalls;
}
