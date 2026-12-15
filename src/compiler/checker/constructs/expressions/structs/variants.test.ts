/**
 * Variant calls (§5.3): a call binds its arguments to the fields as a call binds parameters
 * (§6.1), so over generated variants and calls, positional and named in any order, defaults left
 * out and a rest collecting the extra positional arguments, the value a call builds is the one the
 * call naming every field builds, its defaults written out. A variant named as a value (§5.3), as
 * any function type its fields fit, builds what calling it does, and is a function value capturing
 * nothing: sendable, and equal to another naming it. A bare name several enums' variants share
 * with a type names each enum to qualify it by. What variant calls refuse and warn of is a
 * conformance test (test/conformance/05-declarations/03-enums/).
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { slowTestTimeout } from '../../../../../../test/timeouts.ts';
import { decodeJson } from '../../../../../definition/formats/codec.ts';
import { startToEnd, testRuntime } from '../../../../../runtime/runtime.test-kit.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { compiledEncoded, diagnosedAt } from '../../../../compile.test-kit.ts';

/** A variant of Int fields, the first `required` without a default, maybe ending in a rest. */
interface GeneratedVariant {
  readonly fields: number;
  readonly required: number;
  readonly hasRest: boolean;
}

/** A call of it: how many fields it gives by position, then which by name, in what order. */
interface GeneratedCall {
  readonly positional: number;
  readonly named: readonly number[];
  readonly extra: readonly number[];
}

const variants = fc
  .record({ fields: fc.integer({ min: 1, max: 4 }), hasRest: fc.boolean() })
  .chain(({ fields, hasRest }) =>
    fc.integer({ min: 0, max: fields }).map((required) => ({ fields, required, hasRest })),
  );

function callsOf({ fields, required, hasRest }: GeneratedVariant): fc.Arbitrary<GeneratedCall> {
  return fc.integer({ min: 0, max: fields }).chain((positional) => {
    const rest = Array.from({ length: fields - positional }, (_, index) => positional + index);
    const mustName = rest.filter((field) => field < required);
    const mayName = rest.filter((field) => field >= required);
    const extra =
      hasRest && positional === fields ? fc.array(fc.integer(), { maxLength: 3 }) : fc.constant([]);
    return fc.record({
      positional: fc.constant(positional),
      named: fc.subarray(mayName).chain((chosen) =>
        fc.shuffledSubarray([...mustName, ...chosen], {
          minLength: mustName.length + chosen.length,
        }),
      ),
      extra,
    });
  });
}

function declaration({ fields, required, hasRest }: GeneratedVariant): string {
  const declared = Array.from({ length: fields }, (_, index) =>
    index < required ? `f${index}: Int` : `f${index}: Int = ${100 + index}`,
  );
  return `enum E { V(${[...declared, ...(hasRest ? ['...more: Array<Int>'] : [])].join(', ')}), Other }`;
}

function call({ positional, named, extra }: GeneratedCall): string {
  const given = [
    ...Array.from({ length: positional }, (_, index) => String(index + 1)),
    ...extra.map(String),
    ...named.map((field) => `f${field}: ${field + 1}`),
  ];
  return `E.V(${given.join(', ')})`;
}

/**
 * The call giving every field of `variant` by name, as `made` leaves them: the values it gives, the
 * defaults it leaves out written out (`100 + i`), the rest one array.
 */
function everyFieldNamed(
  variant: GeneratedVariant,
  { positional, named, extra }: GeneratedCall,
): string {
  const given = new Set([...Array.from({ length: positional }, (_, index) => index), ...named]);
  const fields = Array.from(
    { length: variant.fields },
    (_, field) => `f${field}: ${given.has(field) ? field + 1 : 100 + field}`,
  );
  const rest = variant.hasRest ? [`more: [${extra.join(', ')}]`] : [];
  return `E.V(${[...fields, ...rest].join(', ')})`;
}

async function outcomeOf(source: string): Promise<unknown> {
  const state = await startToEnd(testRuntime(), compiledEncoded(source));
  return state.kind === 'finished' ? decodeJson(String(state.outcome)) : state;
}

/** A function type a variant's fields fit: its first `taken` fields, and the rest as one array. */
interface GeneratedShape {
  readonly taken: number;
  readonly takesRest: boolean;
  readonly extra: readonly number[];
}

function shapesOf({ fields, required, hasRest }: GeneratedVariant): fc.Arbitrary<GeneratedShape> {
  return fc.integer({ min: required, max: fields }).chain((taken) =>
    fc.record({
      taken: fc.constant(taken),
      takesRest: hasRest && taken === fields ? fc.boolean() : fc.constant(false),
      extra: fc.array(fc.integer(), { maxLength: 3 }),
    }),
  );
}

function functionType({ taken, takesRest }: GeneratedShape): string {
  const parameters = [
    ...Array.from({ length: taken }, () => 'Int'),
    ...(takesRest ? ['Array<Int>'] : []),
  ];
  return `fn(${parameters.join(', ')}) -> E`;
}

function argumentsOf({ taken, takesRest, extra }: GeneratedShape, spread: boolean): string {
  const given = Array.from({ length: taken }, (_, index) => String(index + 1));
  if (!takesRest) {
    return given.join(', ');
  }
  return [...given, ...(spread ? extra.map(String) : [`[${extra.join(', ')}]`])].join(', ');
}

describe('a variant call', () => {
  it('builds what the call naming every field, defaults written out, builds', {
    timeout: slowTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(
        variants.chain((variant) => callsOf(variant).map((made) => ({ variant, made }))),
        async ({ variant, made }) => {
          const source = [
            declaration(variant),
            "import * as runtime from '/std/runtime'\nlive async fn main() -> Bool: await runtime.run(runtime.id()) _main()\nista async fn _main() -> Bool:",
            `  const called: E = ${call(made)}`,
            `  called == ${everyFieldNamed(variant, made)}`,
          ].join('\n');
          expect(await outcomeOf(source)).toBe(true);
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe('a variant named as a value', () => {
  it('builds what calling the variant builds, and is a sendable value equal to another naming it', {
    timeout: slowTestTimeout,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(
        variants.chain((variant) => shapesOf(variant).map((shape) => ({ variant, shape }))),
        async ({ variant, shape }) => {
          const type = functionType(shape);
          const source = [
            declaration(variant),
            "import * as runtime from '/std/runtime'\nlive async fn main() -> Bool: await runtime.run(runtime.id()) _main()\nista async fn _main() -> Bool:",
            `  const made: ${type} = E.V`,
            `  const again: sendable ${type} = E.V`,
            `  made == again and made(${argumentsOf(shape, false)}) == E.V(${argumentsOf(shape, true)})`,
          ].join('\n');
          expect(await outcomeOf(source)).toBe(true);
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe('a bare variant name a type shares (§5.3)', () => {
  it('names every enum having the variant, where none is expected', () => {
    const main = [
      'struct Cancel { reason: String }',
      'enum Outcome { Done, Cancelled(cancel: Cancel) }',
      'enum Refund { Cancelled(cancel: Cancel) }',
      'fn f(c: Cancel) -> Int:',
      '  _ = Cancelled(c)',
      '  0',
    ].join('\n');
    const { diagnostics } = diagnosedAt(stdProgramOf({ 'main.ista': main }), 'main.ista');
    expect(diagnostics.map(({ message }) => message)).toEqual([
      "'Cancelled' names a type here, though Outcome.Cancelled and Refund.Cancelled are variants of that name: write 'Outcome.Cancelled' or 'Refund.Cancelled', as a name a variant and a type share is qualified (§5.3).",
    ]);
  });
});
