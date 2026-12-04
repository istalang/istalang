/**
 * A getter meeting a trait's field requirement (§8.2): read through a type parameter and an `any`
 * value as a stored field is, chosen as a witness is, and never meeting a struct constraint.
 */

import { describe, expect, it } from 'vitest';
import { mainGives } from '../../../../stdlib/prelude/prelude.test-kit.ts';
import { binderDiagnostics } from '../../../binder/diagnostics.ts';
import { reported } from '../../check.test-kit.ts';
import { checkerDiagnostics } from '../../diagnostics/index.ts';

const sized = [
  'trait HasSize:',
  '  size: Int',
  '',
  'struct Box:',
  '  items: Array<Int>',
  '',
  'fn get size(self: Box) -> Int: self.items.length()',
  '',
  'shared struct Lease:',
  '  n: Int',
  '',
  'fn get size(self: Lease) -> Int: self->n * 10',
  '',
  'struct Stored:',
  '  size: Int',
  '',
  'fn sizeOf<T: HasSize>(x: T) -> Int: x.size',
  '',
  'fn anySize(x: any(HasSize)) -> Int: x.size',
].join('\n');

/** What checking `declarations` beside `sized` and a function of `body` reports. */
function reportedBeside(declarations: string, body: string) {
  return reported(`${sized}\n\n${declarations}\n\nfn subject():\n  ${body}\n`);
}

describe('a getter meets a field a trait requires (§8.2)', () => {
  it("reads through a type parameter and an any value, a struct's and a shared struct's handle", async () => {
    const body = [
      'const box = Box{items: [1, 2]}',
      'const lease = new Lease{n: 3}',
      'const stored = Stored{size: 7}',
      '[sizeOf(box), anySize(box), sizeOf(lease), anySize(lease), sizeOf(stored), anySize(stored)]',
    ].join('\n');
    expect(await mainGives('Array<Int>', body, sized)).toEqual([2, 2, 30, 30, 7, 7]);
  });

  it('reads through a getter generic over its receiver, and in an array of any values', async () => {
    const declarations = [
      sized,
      'struct Bag<T>:',
      '  items: Array<T>',
      'fn get size<T>(self: Bag<T>) -> Int: self.items.length()',
    ].join('\n\n');
    const body = [
      'const all: Array<any(HasSize)> = [Bag{items: ["a", "b", "c"]}, Box{items: []}]',
      '[sizeOf(Bag{items: [true]}), ...all.map(anySize)]',
    ].join('\n');
    expect(await mainGives('Array<Int>', body, declarations)).toEqual([1, 3, 0]);
  });

  it('meets a generic trait at what its getter gives, and through `any` at what that stands for', async () => {
    const declarations = [
      'trait Source<T>:\n  value: T',
      'struct Box:\n  n: Int',
      'fn get value(self: Box) -> Int: self.n',
      'fn exact<S: Source<Int>>(s: S) -> Int: s.value',
      'fn wide(s: any(Source<Int?>)) -> Int: s.value ?? 0',
    ].join('\n\n');
    const body = '[exact(Box{n: 1}), wide(Box{n: 2})]';
    expect(await mainGives('Array<Int>', body, declarations)).toEqual([1, 2]);
  });

  it('reads a field a trait requires before its functions, stored or by a getter', async () => {
    const declarations = [
      'trait Labelled:\n  size: Int\n  fn label(self: Self) -> String\n  weight: Int',
      'struct Kept:\n  size: Int\n  weight: Int',
      'fn label(self: Kept) -> String: "kept"',
      'struct Made:\n  n: Int',
      'fn get size(self: Made) -> Int: self.n',
      'fn get weight(self: Made) -> Int: self.n * 2',
      'fn label(self: Made) -> String: "made"',
      'fn read<T: Labelled>(x: T) -> String: `${x.label()} ${x.size} ${x.weight}`',
      'fn readAny(x: any(Labelled)) -> String: `${x.label()} ${x.size} ${x.weight}`',
    ].join('\n\n');
    const body =
      '[read(Kept{size: 1, weight: 2}), readAny(Kept{size: 3, weight: 4}), read(Made{n: 5}), readAny(Made{n: 6})]';
    expect(await mainGives('Array<String>', body, declarations)).toEqual([
      'kept 1 2',
      'kept 3 4',
      'made 5 10',
      'made 6 12',
    ]);
  });

  it('takes a getter written as one as the same requirement as a field (proposal 22, Rule 1)', async () => {
    const declarations = [
      'trait Labelled:\n  fn get size(self: Self) -> Int\n  fn label(self: Self) -> String\n  weight: Int',
      'struct Kept:\n  size: Int\n  weight: Int',
      'fn label(self: Kept) -> String: "kept"',
      'struct Made:\n  n: Int',
      'fn get size(self: Made) -> Int: self.n',
      'fn get weight(self: Made) -> Int: self.n * 2',
      'fn label(self: Made) -> String: "made"',
      'fn read<T: Labelled>(x: T) -> String: `${x.label()} ${x.size} ${x.weight}`',
      'fn readAny(x: any(Labelled)) -> String: `${x.label()} ${x.size} ${x.weight}`',
    ].join('\n\n');
    const body = '[read(Kept{size: 1, weight: 2}), readAny(Made{n: 6})]';
    expect(await mainGives('Array<String>', body, declarations)).toEqual(['kept 1 2', 'made 6 12']);
  });

  it('refuses a getter requirement taking more than its receiver, as any getter', () => {
    const declarations = 'trait Wide:\n  fn get size(self: Self, n: Int) -> Int';
    expect(reportedBeside(declarations, '_ = 1').codes).toEqual([
      checkerDiagnostics.getterShape.code,
    ]);
  });

  it('refuses a getter requirement with a body, or reading another type than Self', () => {
    const codesOf = (getter: string) => reportedBeside(`trait Odd:\n  ${getter}`, '_ = 1').codes;
    expect(codesOf('fn get size(self: Self) -> Int: 1')).toEqual([
      checkerDiagnostics.getterRequirementBody.code,
    ]);
    expect(codesOf('fn get size(self: Int) -> Int')).toEqual([
      checkerDiagnostics.getterRequirementSelf.code,
    ]);
    expect(codesOf('fn get size(self: Self) -> Int')).toEqual([]);
  });

  it('refuses a getter requirement written twice, in either spelling', () => {
    const twice = (lines: readonly string[]) =>
      reportedBeside(['trait Twice:', ...lines.map((line) => `  ${line}`)].join('\n'), '_ = 1')
        .codes;
    const getter = 'fn get size(self: Self) -> Int';
    expect(twice([getter, 'size: Int'])).toEqual([checkerDiagnostics.getterRequiredTwice.code]);
    expect(twice(['size: Int', getter])).toEqual([checkerDiagnostics.getterRequiredTwice.code]);
    expect(twice([getter, getter])).toEqual([checkerDiagnostics.getterRequiredTwice.code]);
    expect(twice(['size: Int', 'size: Int'])).toEqual([
      binderDiagnostics.duplicateDeclaration.code,
    ]);
  });

  it('reads and writes a field a struct constraint names as stored, a trait requiring it too', async () => {
    const declarations = [
      sized,
      'fn grown<T: HasSize & { size: exactly Int }>(x: T) -> T:',
      '  let y = x',
      '  y.size += 1',
      '  y',
    ].join('\n\n');
    expect(await mainGives('Int', 'grown(Stored{size: 1}).size', declarations)).toBe(2);
  });

  it('never meets a struct constraint, which stored fields alone meet', () => {
    const declarations = 'fn stored<T: { size: Int }>(x: T) -> Int: x.size';
    expect(reportedBeside(declarations, '_ = stored(Box{items: []})').codes).toEqual([
      checkerDiagnostics.unmetCondition.code,
    ]);
    expect(reportedBeside(declarations, '_ = stored(Stored{size: 1})').codes).toEqual([]);
  });

  it('is met only by a getter giving the field its type, of a kind an unmarked requirement takes', () => {
    const declarations = [
      'struct Text:\n  s: String',
      'fn get size(self: Text) -> String: self.s',
      'struct Plain:\n  n: Int',
      'fn size(self: Plain) -> Int: self.n',
      'struct Timed:\n  n: Int',
      'ista fn get size(self: Timed) -> Int: self.n',
    ].join('\n\n');
    const body = '_ = sizeOf(Text{s: ""})\n  _ = sizeOf(Plain{n: 1})\n  _ = sizeOf(Timed{n: 1})';
    expect(reportedBeside(declarations, body).codes).toEqual([
      checkerDiagnostics.notConforming.code,
      checkerDiagnostics.notConforming.code,
      checkerDiagnostics.notConforming.code,
    ]);
  });
});
