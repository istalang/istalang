import { describe, expect, it } from 'vitest';
import { sharedName } from './shared-names.ts';

describe('a shared entry’s name', () => {
  it('is its members’ where they spell one name', () => {
    expect(sharedName(['/m.f<Int>', '/m.f<Int>'])).toBe('/m.f<Int>');
  });

  it('spells the type arguments its members differ in as `_`', () => {
    expect(sharedName(['/m.f<Int, String>', '/m.f<Bool, String>'])).toBe('/m.f<_, String>');
    expect(sharedName(['/m.f<Int8>', '/m.f<Int16>'])).toBe('/m.f<_>');
    expect(sharedName(['/m.f<Int>.lambda@3:5', '/m.f<Text>.lambda@3:5'])).toBe(
      '/m.f<_>.lambda@3:5',
    );
  });

  it('closes every bracket the differing part opened, an arrow closing none', () => {
    expect(sharedName(['/m.f<Optional<Int>>', '/m.f<Int>'])).toBe('/m.f<_>');
    expect(sharedName(['/m.f<(Int) -> Int>', '/m.f<(Text) -> Int>'])).toBe('/m.f<(_) -> Int>');
  });
});
