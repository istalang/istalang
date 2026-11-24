import { describe, expect, it } from 'vitest';
import {
  reportedNothing,
  reportedOnce,
} from '../../../../foundation/diagnostics/diagnostic.test-kit.ts';
import { inFunction, reported } from '../../check.test-kit.ts';
import { checkerDiagnostics as reports } from '../../diagnostics/index.ts';

const started = 'ista async fn job() -> Int: 1\n\n';

describe('labels', () => {
  it.each([
    ['a label spelled like its function', 'subject: for x in [1]: break subject'],
    ['a labelled break', 'outer: for x in [1]:\n  for y in [2]:\n    break outer'],
    ['a labelled continue', 'outer: while c:\n  for y in [2]:\n    continue outer'],
    ['one label on two loops side by side', 'a: for x in [1]: break a\na: for y in [2]: break a'],
  ])('accept %s', (_, body) => {
    expect(reported(started + inFunction(body, 'ista'))).toEqual(reportedNothing);
  });

  it.each([
    ['an exit naming no loop', 'for x in [1]: break outer', reports.unknownLoopLabel, 'outer'],
    [
      'an exit leaving its local function',
      'outer: for x in [1]:\n  fn inner():\n    for y in [2]: break outer\n  break outer',
      reports.unknownLoopLabel,
      'outer',
    ],
    [
      'a label repeating one around it',
      'a: for x in [1]:\n  a: for y in [2]: break a\n  break a',
      reports.repeatedLabel,
      'a',
    ],
    ['a label nothing names', 'outer: for x in [1]: x', reports.unusedLabel, 'outer'],
  ])('report %s', (_, body, diagnostic, spanText) => {
    expect(reported(started + inFunction(body, 'ista'))).toEqual(
      reportedOnce(diagnostic.code, spanText),
    );
  });
});

describe('iterate', () => {
  const unmetConstraint = [
    'struct P { x: Int }',
    'struct Wrap<T> { inner: T }',
    'fn iterate<T is Comparable>(self: Wrap<T>) -> fn() -> Step<Int>:',
    '  fn next() -> Step<Int>: Done',
    '  next',
    'fn subject(w: Wrap<P>):',
  ];

  it.each([
    ['a for loop', '  for x in w: x'],
    ['a comprehension', '  const xs = [for x in w: x]'],
    ['a spread', '  const xs = [...w]'],
  ])('reports an unmet constraint of its call on the iterable of %s', (_case, line) => {
    expect(reported([...unmetConstraint, line].join('\n'))).toEqual(
      reportedOnce(reports.notConforming.code, 'w'),
    );
  });

  it('reports a cursor giving an optional, whose stored none would read as the end', () => {
    const text = [
      'struct Holes { items: Array<Int?> }',
      'fn iterate(self: Holes) -> fn() -> Int?: fn(): none',
      'fn subject(holes: Holes):',
      '  for x in holes: x',
    ].join('\n');
    expect(reported(text)).toEqual(reportedOnce(reports.notIterable.code, 'holes'));
  });
});
