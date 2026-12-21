/**
 * Constant evaluation checks field defaults in the body's own instantiation. Its checker supplies
 * the same selected-conversion readers as lifetime analysis, alongside declaration lookup and the
 * signatures a witness computed in a requirement's place is typed by.
 */
import type { ModuleId } from '../../../program/module-ids.ts';
import type { Identifier } from '../../../syntax/tree/node.ts';
import type { CheckedConstant } from '../../check.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { SignatureReader } from '../../resolution/choosing/choice.ts';
import type { CheckedBody } from '../../surface/body/checked-body.ts';
import type { ConstantClosureOwner } from '../../surface/declared/constants/constant-form.ts';
import type { PartRules } from '../../types/fitting/conversion-parts.ts';

/** What the walk reads: layouts, field defaults, the constant or annotation checked, and others. */
export interface ComputationScope {
  readonly checker: PartRules &
    SignatureReader &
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
    >;
  readonly owner: ConstantClosureOwner;
  readonly module: ModuleId;
  readonly body: CheckedBody;
  readonly valueNamed: (name: Identifier) => CheckedConstant | undefined;
}
