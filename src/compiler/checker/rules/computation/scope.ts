/**
 * Constant evaluation checks field defaults in the body's own instantiation. Its checker supplies
 * the same selected-conversion readers as lifetime analysis, alongside declaration lookup.
 */
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { CheckedConstant } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { ConstantClosureOwner } from '../../surface/declared/constant-form.ts';
import type { PartRules } from '../../types/fitting/conversion-parts.ts';

/** What the walk reads: layouts, field defaults, the constant or annotation checked, and others. */
export interface ComputationScope {
  readonly checker: PartRules &
    Pick<
      CheckerContext,
      | 'fieldNamed'
      | 'parametersOf'
      | 'defaultsOf'
      | 'moduleOf'
      | 'bindings'
      | 'constantNamed'
      | 'traitObjects'
      | 'typeRules'
    >;
  readonly owner: ConstantClosureOwner;
  readonly module: ModuleId;
  readonly body: CheckedBody;
  readonly valueNamed: (name: Identifier) => CheckedConstant | undefined;
}
