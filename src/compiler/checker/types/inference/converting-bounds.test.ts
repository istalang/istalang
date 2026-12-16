/**
 * A variable whose upper bound its values refuse, converted into it instead, keeps that type as a
 * converting bound (variable-bounds.ts): where its values go, read by `destinationIn`, deciding
 * nothing; a probe that fails leaves none behind.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { checkedApart } from '../../check.test-kit.ts';
import { openKeysIn } from '../parts/type-parts.ts';
import { typeText } from '../text/type-text.ts';
import type { OpenKey, Type } from '../type/index.ts';
import { tupleType } from '../type/tuples.ts';
import { Inference } from './infer.ts';
import { destinationIn, expectationIn } from './system-reading.ts';

const text = `
trait Component<E>:
  fn draw(self: Self) -> Array<E>
struct Stat { label: String }
fn draw<E>(self: Stat) -> Array<E>: []
struct Respond<E> { value: E }
fn draw<E>(self: Respond<E>) -> Array<E>: [self.value]
struct Bad { label: String }
fn holder<T, E>(t: T, c: any(Component<E>), stat: Stat, bad: Bad, respond: Respond<E>): ()
`;

const program = stdProgramOf({ 'main.ista': text });
const checker = checkedApart(program);
const holder = program.modules
  .get(idOf('main.ista'))
  ?.tree.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'holder',
  ) as FunctionDeclaration;
const [t, component, stat, bad, respond] = checker.parametersOf(holder).map(({ type }) => type) as [
  Type,
  Type,
  Type,
  Type,
  Type,
];
const parameters = [...openKeysIn(t), ...openKeysIn(component)] as OpenKey[];

/**
 * An inference of `T` given a `Stat`, a `Bad` and a `Respond<E>`, which no one `any(Component<E>)`
 * takes, as a collection literal's items are.
 */
function givenStatAndBad() {
  const inference = new Inference(parameters, checker.fitting);
  for (const type of [stat, bad, respond]) {
    inference.matchArgument(t, { type });
  }
  return { inference, variable: inference.open(t) };
}

const convertingOf = (inference: Inference, variable: Type) =>
  variable.kind === 'variable' ? inference.reading.boundsOf(variable.variable).converting : [];

describe('converting bounds', () => {
  it('keep where values go that refuse it as an upper bound', () => {
    const { inference, variable } = givenStatAndBad();
    expect(inference.match(component, variable)).toBe(true);
    expect(convertingOf(inference, variable).map(({ type }) => typeText(type))).toEqual([
      'any(Component<E>)',
    ]);
    expect(expectationIn(variable, inference.reading)).toBeUndefined();
    const destination = destinationIn(variable, inference.reading);
    expect(destination === undefined ? undefined : typeText(destination)).toBe('any(Component<E>)');
  });

  it('are left behind by no match that converts and then fails', () => {
    const { inference, variable } = givenStatAndBad();
    // The first item converts; the second, a `Bad` where a `Stat` goes, fails the whole match.
    expect(inference.match(tupleType([component, stat]), tupleType([variable, bad]))).toBe(false);
    expect(convertingOf(inference, variable)).toEqual([]);
  });

  it('are left behind by no probe that fails', () => {
    const { inference, variable } = givenStatAndBad();
    const keptInside = inference.collectEqualities(
      () => inference.match(component, variable) && convertingOf(inference, variable).length > 0,
      () => false,
    );
    expect(keptInside).toBe(true);
    expect(convertingOf(inference, variable)).toEqual([]);
    expect(destinationIn(variable, inference.reading)).toBeUndefined();
  });
});
