/**
 * What a member access `x.f` reads on a receiver, read alone or as the function a call calls
 * (`x.f(…)`): the field the checker found, a part of the value the access's step works on, or a
 * getter's or a keyed index's read (§5.2, §10.2), the call checking resolved at the access, on that
 * value; so a read inside an optional chain reads, or calls the getter, on the value inside. Such a
 * read is one call, its value typed by what the function gives: a getter is passed the receiver
 * alone, a keyed index the member's name after it, as the key its call takes. A field narrowing
 * narrowed is read as stored, then into the member it holds there (../parts.ts `narrowedRead`).
 */

import type { MemberAccess } from '../../../../../syntax/expressions/access/index.ts';
import type { Expression } from '../../../../../syntax/expressions/index.ts';
import type { ResolvedCall } from '../../../../surface/calls/resolved-call.ts';
import type { FieldRead } from '../../../../surface/fields/checked-field.ts';
import type { VariantFieldAt } from '../../../../surface/fields/named-variants.ts';
import type { BlockId, ValueId } from '../../../../surface/flow/flow-ir.ts';
import { stringType } from '../../../../types/type/primitives.ts';
import type { FlowBuilder } from '../builder/flow-builder.ts';
import { resolvedCall } from '../implicit-calls.ts';
import { narrowedRead, variantFieldStep } from '../parts.ts';
import { partOfField } from '../places.ts';
import { variantTest } from '../variants.ts';
import { stepTarget } from './chains.ts';

/**
 * The value `access` reads on what `link`'s step works on (`access`'s own, or its call's): a
 * getter's, or its field's, read into the value `into` makes; undefined where it reads neither.
 */
export function memberValue(
  builder: FlowBuilder,
  { link, access }: { readonly link: Expression; readonly access: MemberAccess },
  into: () => ValueId,
): ValueId | undefined {
  const call = builder.body.resolved.get(access);
  if (call !== undefined) {
    const receiver = stepTarget(builder, link, access.target);
    const passed = takesKey(call) ? [receiver, keyNamed(builder, access)] : [receiver];
    return resolvedCall(builder, call, { site: access, passed });
  }
  const read = builder.body.fieldReadOf(access);
  if (read === undefined) {
    return undefined;
  }
  const from = stepTarget(builder, link, access.target);
  return narrowedRead(builder, access, into, (value) =>
    read.kind === 'variant'
      ? readVariantField(builder, { site: access, into: value, from }, read)
      : builder.emit({
          op: 'read',
          site: access,
          into: value,
          from,
          part: partOfField(builder, read),
        }),
  );
}

/**
 * Reads into `into` the field of `from` that `read` reaches through the variants tests left it
 * (proposal 19, Rule 3): through the one, or through whichever of several it holds, testing each
 * in turn, the last needing no test.
 */
function readVariantField(
  builder: FlowBuilder,
  {
    site,
    into,
    from,
  }: { readonly site: MemberAccess; readonly into: ValueId; readonly from: ValueId },
  read: Extract<FieldRead, { readonly kind: 'variant' }>,
): void {
  const end = builder.newBlock();
  const reading = (at: VariantFieldAt) => {
    const step = variantFieldStep(builder, read.on, at);
    builder.emit({ op: 'read', site, into, from, part: { kind: 'step', step } });
    builder.end({ kind: 'goto', to: end });
  };
  const last = read.at.at(-1);
  for (const at of read.at.slice(0, -1)) {
    const [held, other] = builder.branch(variantTest(builder, from, at.variant)) as [
      BlockId,
      BlockId,
    ];
    builder.resumeIn(held);
    reading(at);
    builder.resumeIn(other);
  }
  if (last !== undefined) {
    reading(last);
  }
  builder.resumeIn(end);
}

/** Whether a member read's call takes an argument after its receiver: a keyed index's key. */
function takesKey(call: ResolvedCall): boolean {
  return call.binding.some((source) => source.kind === 'argument' && source.index === 1);
}

/** The key `access`'s name is, a String constant (§10.2). */
function keyNamed(builder: FlowBuilder, access: MemberAccess): ValueId {
  const { member } = access;
  const key = builder.temporary(member, stringType);
  const form = { kind: 'primitive', value: member.text } as const;
  return builder.compute(key, member, { kind: 'constant', form });
}
