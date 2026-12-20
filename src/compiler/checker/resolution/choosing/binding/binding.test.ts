/**
 * The binding rule (§6.1) over generated parameter lists: arguments by position fill parameters in
 * order, named ones the parameter of their name in any order, a rest parameter collects what is
 * left, a trailing lambda the last parameter where it is function-typed (§6.5), and every
 * parameter left out takes its default; anything else fails with its reason.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Binding } from '../../../surface/calls/call-bindings.ts';
import { simpleMark } from '../../../types/type/functions/code-marks.ts';
import { sendableSend } from '../../../types/type/functions/function-qualifiers.ts';
import { functionType } from '../../../types/type/functions/function-types.ts';
import { plainValue } from '../../../types/type/functions/passing.ts';
import type { Type } from '../../../types/type/index.ts';
import { intType } from '../../../types/type/primitives.ts';
import {
  type Binder,
  type BoundArgument,
  type BoundSlot,
  bindArguments as bindToParameters,
  bindValue as bindValueToParameters,
  isBinding,
} from './binding.ts';

/** `binder` over `slots`, the written parameters, with a context after them where `takesContext`. */
function boundBy(binder: Binder, takesContext: boolean) {
  return (
    slots: readonly BoundSlot[],
    callArguments: readonly BoundArgument[],
    trailing?: BoundArgument,
  ) => binder({ slots, takesContext }, callArguments, trailing);
}

const bindArguments = boundBy(bindToParameters, false);
const bindValue = boundBy(bindValueToParameters, false);

/**
 * `count` parameters named `p0`…, the last `defaults` with a default, and maybe a rest one after.
 */
function slotsOf(count: number, defaults: number, rest: boolean): BoundSlot[] {
  const fixed = Array.from({ length: count }, (_, index) => ({
    name: `p${index}`,
    hasDefault: index >= count - defaults,
  }));
  return rest ? [...fixed, { name: 'rest', hasDefault: false, rest: { kind: 'array' } }] : fixed;
}

const shapes = fc
  .tuple(fc.nat(5), fc.nat(5), fc.boolean())
  .map(([count, defaults, rest]) => ({ count, defaults: Math.min(defaults, count), rest }));

/**
 * The binding positional arguments must give: the first `given`, then defaults, then the rest's.
 */
function positional(count: number, given: number, rest: number | undefined): Binding {
  const fixed: Binding[number][] = Array.from({ length: count }, (_, index) =>
    index < given ? { kind: 'argument', index } : { kind: 'default' },
  );
  if (rest === undefined) {
    return fixed;
  }
  const items = Array.from({ length: rest }, (_, index) => ({
    kind: 'passed' as const,
    index: given + index,
    isSpread: false,
  }));
  return [...fixed, { kind: 'rest', items }];
}

describe('binding arguments by position', () => {
  it('fills the parameters in order, the rest taking every argument past them', () => {
    fc.assert(
      fc.property(shapes, fc.nat(8), ({ count, defaults, rest }, extra) => {
        const required = count - defaults;
        const total = rest ? required + extra : required + (extra % (defaults + 1));
        const binding = bindArguments(
          slotsOf(count, defaults, rest),
          Array.from({ length: total }, () => ({})),
        );
        const given = Math.min(total, count);
        expect(binding).toEqual(positional(count, given, rest ? total - given : undefined));
      }),
    );
  });

  it('refuses too few arguments, and too many with no rest parameter', () => {
    fc.assert(
      fc.property(shapes, fc.boolean(), ({ count, defaults, rest }, tooMany) => {
        const required = count - defaults;
        fc.pre(tooMany ? !rest : required > 0);
        const given = tooMany ? count + 1 : required - 1;
        const binding = bindArguments(
          slotsOf(count, defaults, rest),
          Array.from({ length: given }, () => ({})),
        );
        expect(binding).toMatchObject({ kind: 'arity', minimum: required });
      }),
    );
  });
});

describe('binding named arguments', () => {
  it('binds names in any order as their positions would', () => {
    fc.assert(
      fc.property(
        shapes.chain((shape) =>
          fc.tuple(
            fc.constant(shape),
            fc.shuffledSubarray(
              Array.from({ length: shape.count }, (_, index) => index),
              { minLength: shape.count - shape.defaults },
            ),
          ),
        ),
        ([{ count, defaults, rest }, named]) => {
          fc.pre(named.every((parameter) => parameter < count));
          const required = Array.from({ length: count - defaults }, (_, index) => index);
          fc.pre(required.every((parameter) => named.includes(parameter)));
          const binding = bindArguments(
            slotsOf(count, defaults, rest),
            named.map((parameter) => ({ name: `p${parameter}` })),
          );
          const expected = Array.from({ length: count }, (_, parameter) => {
            const index = named.indexOf(parameter);
            return index === -1 ? { kind: 'default' } : { kind: 'argument', index };
          });
          expect(binding).toEqual(rest ? [...expected, { kind: 'rest', items: [] }] : expected);
        },
      ),
    );
  });

  it.each<[string, readonly BoundArgument[], unknown]>([
    ['a name no parameter has', [{}, { name: 'q' }], { kind: 'unnamed', name: 'q' }],
    [
      'a parameter given by position and by name',
      [{}, { name: 'p0' }],
      { kind: 'twice', name: 'p0' },
    ],
    ['a parameter named twice', [{ name: 'p0' }, { name: 'p0' }], { kind: 'twice', name: 'p0' }],
    ['a required parameter left out', [{ name: 'p1' }], { kind: 'missing', name: 'p0' }],
    [
      'a rest parameter given items and named',
      [{}, {}, {}, { name: 'rest' }],
      { kind: 'twice', name: 'rest' },
    ],
  ])('refuses %s', (_, callArguments, failure) => {
    expect(bindArguments(slotsOf(2, 1, true), callArguments)).toEqual(failure);
  });

  it("doesn't name a method's self", () => {
    const slots = [{ hasDefault: false }, { name: 'x', hasDefault: false }];
    expect(bindArguments(slots, [{}, { name: 'self' }])).toEqual({ kind: 'unnamed', name: 'self' });
  });
});

describe('binding spreads', () => {
  it('collects a spread and every positional argument after it into the rest', () => {
    const binding = bindArguments(slotsOf(2, 1, true), [{}, { isSpread: true }, {}]);
    expect(binding).toEqual([
      { kind: 'argument', index: 0 },
      { kind: 'default' },
      {
        kind: 'rest',
        items: [
          { kind: 'passed', index: 1, isSpread: true },
          { kind: 'passed', index: 2, isSpread: false },
        ],
      },
    ]);
  });

  it('names the parameter a spread passes over, since no count of arguments says it', () => {
    const slots = slotsOf(2, 0, true);
    expect(bindArguments(slots, [{}, { isSpread: true }])).toEqual({ kind: 'missing', name: 'p1' });
  });

  it('refuses a spread with no rest parameter to fill', () => {
    expect(bindArguments(slotsOf(2, 1, false), [{ isSpread: true }])).toEqual({ kind: 'spread' });
  });
});

describe('binding a function named as a value', () => {
  it('takes the rest parameter as one array, and leaves trailing defaults out', () => {
    expect(bindValue(slotsOf(2, 1, true), [{}, {}, {}])).toEqual([
      { kind: 'argument', index: 0 },
      { kind: 'argument', index: 1 },
      { kind: 'argument', index: 2 },
    ]);
    expect(bindValue(slotsOf(2, 1, true), [{}])).toEqual([
      { kind: 'argument', index: 0 },
      { kind: 'default' },
      { kind: 'rest', items: [] },
    ]);
  });
});

/** `slots` with their rest parameter a pack's (§8.1). */
function withPackRest(slots: readonly BoundSlot[]): BoundSlot[] {
  return slots.map((slot) =>
    slot.rest === undefined ? slot : { ...slot, rest: { kind: 'pack' } },
  );
}

describe('binding a pack', () => {
  it('collects positional arguments as an array does, from a call and as a value alike', () => {
    fc.assert(
      fc.property(shapes, fc.nat(6), ({ count, defaults }, given) => {
        const slots = withPackRest(slotsOf(count, defaults, true));
        const arguments_ = Array.from({ length: given }, () => ({}));
        expect(bindValue(slots, arguments_)).toEqual(bindArguments(slots, arguments_));
      }),
    );
  });

  it('gives no name to its arguments', () => {
    const slots = withPackRest(slotsOf(1, 0, true));
    expect(bindArguments(slots, [{}, { name: 'rest' }])).toEqual({
      kind: 'packNamed',
      name: 'rest',
    });
  });
});

/** A parameter of a function type, taking nothing or a value, or of another type. */
type SlotKind = 'call' | 'function' | 'value';

const typeOfKind: Record<SlotKind, Type> = {
  call: functionType({
    send: sendableSend,
    mark: simpleMark,
    parameters: [],
    result: intType,
  }),
  function: functionType({
    send: sendableSend,
    mark: simpleMark,
    parameters: [{ type: intType, passing: plainValue }],
    result: intType,
  }),
  value: intType,
};

/** Parameters `p0`… of `kinds`, each with a default, so only the last may be missed. */
function typedSlots(kinds: readonly SlotKind[]): BoundSlot[] {
  return kinds.map((kind, index) => ({
    name: `p${index}`,
    hasDefault: true,
    type: typeOfKind[kind],
  }));
}

describe('binding a trailing lambda (§6.5)', () => {
  it('fills the last parameter where it is function-typed, positions the ones before it', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom<SlotKind>('call', 'function', 'value'), { maxLength: 5 }),
        fc.nat(5),
        (kinds, count) => {
          const before = Math.max(kinds.length - 1, 0);
          const given = Math.min(count, before);
          const arguments_ = Array.from({ length: given }, () => ({}));
          const takes = kinds.length > 0 && kinds.at(-1) !== 'value';
          const filled = kinds.map((_, index) => {
            if (index < given) {
              return { kind: 'argument', index };
            }
            return index === kinds.length - 1
              ? { kind: 'argument', index: given }
              : { kind: 'default' };
          });
          expect(bindArguments(typedSlots(kinds), arguments_, {})).toEqual(
            takes ? filled : { kind: 'takesNoTrailing' },
          );
        },
      ),
    );
  });

  it('binds a trailing lambda as the last parameter named, whatever else is written', () => {
    const argument = fc.oneof(
      fc.constant<BoundArgument>({}),
      fc.constant<BoundArgument>({ isSpread: true }),
      fc.nat(4).map((index): BoundArgument => ({ name: `p${index}` })),
    );
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom<SlotKind>('call', 'function', 'value'), { maxLength: 4 }),
        fc.boolean(),
        fc.array(argument, { maxLength: 4 }),
        (front, withRest, written) => {
          const rest: BoundSlot[] = withRest
            ? [{ name: 'rest', hasDefault: false, rest: { kind: 'array' }, type: intType }]
            : [];
          const callback = { name: 'cb', hasDefault: false, type: typeOfKind.call };
          const slots = [...typedSlots(front), ...rest, callback];
          const trailing = bindArguments(slots, written, {});
          const named = bindArguments(slots, [...written, { name: 'cb' }]);
          // Both fail alike, though positions reaching `cb` fail them for different reasons.
          expect(isBinding(trailing) ? trailing : 'fails').toEqual(
            isBinding(named) ? named : 'fails',
          );
        },
      ),
    );
  });

  it('counts a positional argument past the parameters before the last as one too many', () => {
    const slots = typedSlots(['value', 'call']);
    expect(bindArguments(slots, [{}, {}], {})).toMatchObject({ kind: 'arity' });
  });

  it('refuses the last parameter given by name too', () => {
    const slots = typedSlots(['value', 'call']);
    expect(bindArguments(slots, [{ name: 'p1' }], {})).toEqual({
      kind: 'twice',
      name: 'p1',
    });
  });

  it('lets a rest parameter before the last collect the positional arguments', () => {
    const slots: BoundSlot[] = [
      { name: 'level', hasDefault: false, type: intType },
      { name: 'parts', hasDefault: false, rest: { kind: 'array' }, type: intType },
      { name: 'done', hasDefault: false, type: typeOfKind.call },
    ];
    expect(bindArguments(slots, [{}, {}, {}], {})).toEqual([
      { kind: 'argument', index: 0 },
      {
        kind: 'rest',
        items: [
          { kind: 'passed', index: 1, isSpread: false },
          { kind: 'passed', index: 2, isSpread: false },
        ],
      },
      { kind: 'argument', index: 3 },
    ]);
  });

  it('names a required last parameter positions reach only past a default', () => {
    const slots: BoundSlot[] = [
      { name: 'times', hasDefault: true, type: intType },
      { name: 'attempt', hasDefault: false, type: typeOfKind.call },
    ];
    expect(bindArguments(slots, [{}])).toEqual({ kind: 'missing', name: 'attempt' });
  });
});

describe("binding a function's `__context` (proposal 24)", () => {
  const argumentsWithContext = boundBy(bindToParameters, true);
  const valueWithContext = boundBy(bindValueToParameters, true);
  /** `binding` with the context's source after it as filled by its context, as failures stay. */
  const plusContext = (binding: ReturnType<typeof bindArguments>) =>
    isBinding(binding) ? [...binding, { kind: 'context' }] : binding;

  it('binds positions, spreads and a trailing lambda as without it, which takes its context', () => {
    fc.assert(
      fc.property(
        shapes,
        fc.nat(7),
        fc.array(fc.constantFrom<SlotKind>('call', 'function', 'value'), { maxLength: 4 }),
        fc.boolean(),
        ({ count, defaults, rest }, given, kinds, trailing) => {
          const arguments_ = Array.from({ length: given }, () => ({}));
          const lambda = trailing ? {} : undefined;
          for (const slots of [slotsOf(count, defaults, rest), typedSlots(kinds)]) {
            expect(argumentsWithContext(slots, arguments_, lambda)).toEqual(
              plusContext(bindArguments(slots, arguments_, lambda)),
            );
            expect(valueWithContext(slots, arguments_, lambda)).toEqual(
              plusContext(bindValue(slots, arguments_, lambda)),
            );
          }
        },
      ),
    );
  });

  it('is given by no name', () => {
    expect(argumentsWithContext(slotsOf(1, 0, false), [{}, { name: '__caller' }])).toEqual({
      kind: 'unnamed',
      name: '__caller',
    });
  });
});
