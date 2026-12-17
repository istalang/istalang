/**
 * A head's clause, a type's `implements` and a trait's or a shape's `extends`, has its names read by
 * the editor as any condition's (§8.2, §8.6): a hover shows the trait a clause names, the trait's
 * references include the clause's use, and renaming the trait renames it there.
 */

import { describe, expect, it } from 'vitest';
import { hoverAt } from './hover/index.ts';
import { programAt } from './language-service.test-kit.ts';
import { spanOfUse } from './navigation/declarations.ts';
import { navigable, placeOf, renamed } from './navigation/navigation.test-kit.ts';
import { referencesAt } from './navigation/references.ts';

describe('an implements clause in the editor', () => {
  it('shows the trait it names on hover', () => {
    const at = programAt(
      'trait Shows { fn show(self: Self) -> String }',
      'struct Plain implements Sh‸ows { n: Int }',
      'fn show(self: Plain) -> String: "plain"',
    );
    expect(hoverAt(at.program, at.module, at.offset)?.code).toEqual([
      'trait Shows { fn show(self: Self) -> String }',
    ]);
  });

  it('counts among the references of the trait it names', () => {
    const { program, named } = navigable({
      main: 'trait Shows { fn show(self: Self) -> String }\nstruct Plain implements Shows { n: Int }\nfn show(self: Plain) -> String: "plain"\nfn f<T: Shows>(t: T): ()\n',
    });
    const declared = named('main', 'Shows', 0);
    const places = referencesAt(program, declared.module, spanOfUse(program, declared).start).map(
      (each) => placeOf(program, each),
    );
    expect(new Set(places)).toEqual(
      new Set([0, 1, 2].map((nth) => placeOf(program, named('main', 'Shows', nth)))),
    );
  });

  it('renames the traits and shapes it names with their declarations', () => {
    const main = [
      'trait Shows { fn show(self: Self) -> String }',
      'shape Priced { price: Int }',
      'struct Plain implements Shows & Priced { price: Int }',
      'fn show(self: Plain) -> String: "plain"',
      '',
    ].join('\n');
    const { program, named } = navigable({ main });
    expect(renamed(program, named('main', 'Shows'), 'Displays')).toEqual({
      main: main.replaceAll('Shows', 'Displays'),
    });
    expect(renamed(program, named('main', 'Priced', 1), 'Costed')).toEqual({
      main: main.replaceAll('Priced', 'Costed'),
    });
  });
});

describe('an extends clause in the editor', () => {
  it('renames the traits and shapes it names with their declarations', () => {
    const main = [
      'trait Shows { fn show(self: Self) -> String }',
      'trait Ranked extends Shows { fn rank(self: Self) -> Int }',
      'shape Priced { price: Int }',
      'shape Item extends Priced { qty: Int }',
      '',
    ].join('\n');
    const { program, named } = navigable({ main });
    expect(renamed(program, named('main', 'Shows'), 'Displays')).toEqual({
      main: main.replaceAll('Shows', 'Displays'),
    });
    expect(renamed(program, named('main', 'Priced'), 'Costed')).toEqual({
      main: main.replaceAll('Priced', 'Costed'),
    });
  });
});
