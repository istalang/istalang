/**
 * Which variables hand their whole value over at their last use (hand-overs.ts), the one answer
 * lowering lets go by and the checker's demands read: a copy converting nothing, a part of a value
 * made, an argument a declared function owns; never a conversion nor an argument borrowed.
 */

import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../../../binder/bind.test-kit.ts';
import { idOf } from '../../../program/program.test-kit.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import { bodyOf } from '../../../syntax/tree/index.ts';
import { checkProgram } from '../../check.ts';
import { handsOverAt } from './hand-overs.ts';
import { readFactsOf } from './held-reads.ts';
import { lifeEndsOf } from './liveness.ts';

/** The names of `subject`'s variables handing their value over where their life ends. */
function handingOver(source: string): readonly string[] {
  const program = stdProgramOf({ main: source });
  const checker = checkProgram(program);
  const tree = program.modules.get(idOf('main'))?.tree;
  const subject = tree?.root.items.find(
    (item): item is FunctionDeclaration =>
      item.kind === 'FunctionDeclaration' && item.name.text === 'subject',
  );
  const block = tree === undefined || subject === undefined ? undefined : bodyOf(tree, subject);
  const checked = subject === undefined ? undefined : checker.bodyOf(subject);
  if (block === undefined || checked === undefined) {
    throw new Error('The subject was never checked.');
  }
  const flow = checked.flowOf(block, checker);
  const ends = lifeEndsOf(flow, readFactsOf(flow, checker, new Set()));
  return [...ends].flatMap(([variable, each]) => {
    const found = flow.values[variable];
    const handed = each.some(
      (end) =>
        end.kind === 'after' &&
        handsOverAt(flow, { variable, at: end.at }, (declaration) =>
          checker.parametersOf(declaration),
        ),
    );
    return handed && found?.kind === 'variable' ? [found.entity.name.text] : [];
  });
}

describe('a variable at its last use', () => {
  it('hands its whole value to a struct made of it, which the flow returns', () => {
    expect(
      handingOver(`struct Wrap:
  inner: Array<Int>

fn subject() -> Wrap:
  let xs = [1]
  Wrap{inner: xs}`),
    ).toEqual(['xs']);
  });

  it('hands its value to a variable it is copied into as it is', () => {
    expect(
      handingOver(`struct Email { to: String }

fn subject() -> String:
  let email = Email{to: "a"}
  let same: Email = email
  same.to`),
    ).toEqual(['email']);
  });

  it('hands nothing over where its copy converts it', () => {
    expect(
      handingOver(`trait Named:
  fn name(self: Self) -> String
struct Email { to: String }
fn name(self: Email) -> String: self.to

fn subject() -> String:
  let email = Email{to: "a"}
  let named: any(Named) = email
  named.name()`),
    ).toEqual([]);
  });

  it('hands its value to a parameter a declared function owns, reassigned from the call', () => {
    expect(
      handingOver(`fn grown(mut xs: Array<Int>) -> Array<Int>:
  xs.push(2)
  xs

fn subject() -> Int:
  let xs = [1]
  xs = grown(xs)
  xs.length()`),
    ).toEqual(['xs']);
  });

  it('hands nothing to a parameter the callee borrows', () => {
    expect(
      handingOver(`fn kept(xs: Array<Int>) -> Array<Int>:
  xs

fn subject() -> Int:
  let xs = [1]
  xs = kept(xs)
  xs.length()`),
    ).toEqual([]);
  });
});
