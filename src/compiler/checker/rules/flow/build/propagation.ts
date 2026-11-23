/**
 * Flow for the two postfix propagation exits (§12). An optional shares the presence branch
 * with `??`. An Err carries its payload across the function boundary with the declared error fit.
 */

import { resultVariants } from '../../../../../foundation/language/well-known/variants.ts';
import type { Propagate } from '../../../../syntax/expressions/index.ts';
import { unitForm } from '../../../surface/constant-form.ts';
import type { BlockId, ValueId } from '../../../surface/flow-ir.ts';
import type { Type } from '../../../types/type/index.ts';
import { resultPartsOf } from '../../../types/type/well-known.ts';
import { presentOr } from './chains.ts';
import type { FlowBuilder } from './flow-builder.ts';
import { payload, readAlong } from './parts.ts';
import { madeVariant, variantTest } from './variants.ts';

export function propagateNone(builder: FlowBuilder, node: Propagate, operand: ValueId): ValueId {
  const into = builder.temporaryOf(node);
  presentOr(builder, operand, { site: node, into }, () => {
    const value = builder.constant(node, builder.result, unitForm);
    builder.end({ kind: 'return', value, site: node });
  });
  return into;
}

export function propagateErr(
  builder: FlowBuilder,
  node: Propagate,
  operand: ValueId,
  error: Type,
): ValueId {
  const test = variantTest(builder, operand, resultVariants.ok);
  const [ok, failed] = builder.branch(test) as [BlockId, BlockId];
  builder.resumeIn(failed);
  const passed = readAlong(builder, operand, [payload(resultVariants.err, error)], node);
  const returned = resultPartsOf(builder.inputs.checker, builder.result)?.err;
  const converted = builder.fittedTo(node, passed, returned);
  const err = { site: node, type: builder.result, name: resultVariants.err };
  const value = madeVariant(builder, err, [converted]);
  builder.end({ kind: 'return', value, site: node });
  builder.resumeIn(ok);
  return readAlong(builder, operand, [payload(resultVariants.ok, builder.body.typeOf(node))], node);
}
