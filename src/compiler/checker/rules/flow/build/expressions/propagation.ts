/**
 * Flow for the two postfix propagation exits (§12). An optional shares the presence branch
 * with `??`. An Err carries its payload across the function boundary with the declared error fit,
 * into the function's Result, or the one its optional result holds.
 */

import { resultVariants } from '../../../../../../foundation/language/well-known/variants.ts';
import type { Propagate } from '../../../../../syntax/expressions/control/index.ts';
import { unitForm } from '../../../../surface/declared/literal-forms.ts';
import type { BlockId, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { heldBesideNone } from '../../../../types/fitting/unwrapped.ts';
import { resultPartsOf } from '../../../../types/type/well-known.ts';
import type { FlowBuilder } from '../builder/flow-builder.ts';
import { readPayload } from '../parts.ts';
import { madeVariant, variantTest } from '../variants.ts';
import { presentOr } from './chains.ts';

export function propagateNone(builder: FlowBuilder, node: Propagate, operand: ValueId): ValueId {
  const into = builder.temporaryOf(node);
  presentOr(builder, operand, { site: node, into }, () => {
    const value = builder.constant(node, builder.result, unitForm);
    builder.end({ kind: 'return', value, site: node });
  });
  return into;
}

export function propagateErr(builder: FlowBuilder, node: Propagate, operand: ValueId): ValueId {
  const test = variantTest(builder, operand, resultVariants.ok);
  const [ok, failed] = builder.branch(test) as [BlockId, BlockId];
  builder.resumeIn(failed);
  const passed = readPayload(builder, { from: operand, variant: resultVariants.err }, node);
  const { inputs, result } = builder;
  // The function's Result, or the one its optional result holds beside `none`.
  const made = result && (heldBesideNone(result, inputs.checker.typeRules) ?? result);
  const converted = builder.fittedTo(node, passed, resultPartsOf(inputs.checker, made)?.err);
  const err = { site: node, type: made, name: resultVariants.err };
  const value = builder.fittedTo(node, madeVariant(builder, err, [converted]), result);
  builder.end({ kind: 'return', value, site: node });
  builder.resumeIn(ok);
  return readPayload(builder, { from: operand, variant: resultVariants.ok }, node);
}
