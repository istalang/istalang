/**
 * Completion in an import or a re-export: the names a module exports, imported cleanly when
 * written in, the stars each direction takes, and the words between the parts. The paths in it are module-paths.test.ts's.
 */

import { describe, expect, it } from 'vitest';
import { checkProgram } from '../../../../../compiler/checker/wiring/program/program-checking.ts';
import { stdModuleSources } from '../../../../../stdlib/std-sources.ts';
import { mainProgram, programAt } from '../../../language-service.test-kit.ts';
import { completionsAt } from '../../index.ts';

function names(...lines: readonly string[]): readonly string[] {
  const { program, module, offset } = programAt(...lines);
  return completionsAt(program, module, offset).items.map(({ name }) => name);
}

describe('completion in an import', () => {
  it('offers what a std module exports, each imported cleanly when written in', () => {
    const modules = Object.keys(stdModuleSources).filter(
      (name) => name !== 'prelude' && name !== 'testing',
    );
    for (const module of modules) {
      const offered = names(`from '/std/${module}' import ‸`).filter((name) => name !== '* as');
      expect(offered, module).not.toHaveLength(0);
      const written = mainProgram(`from '/std/${module}' import ${offered.join(', ')}\n`);
      expect(checkProgram(written.program).diagnosticsOf(written.module), module).toEqual([]);
    }
  });

  it('leaves out what the file imports by name already, but not the name being written', () => {
    const offered = names("from '/std/time' import Duration", "from '/std/time' import Ti‸, now");
    expect(offered).toContain('Time');
    expect(offered).not.toContain('Duration');
    expect(offered).not.toContain('now');
  });

  it('offers the direction after the path, and nothing after a name', () => {
    expect(names("from '/std/time' ‸")).toEqual(['import', 'export']);
    expect(names("from '/std/time' import Duration ‸")).toEqual([]);
    expect(names("from '/std/time' import (Duration) ‸")).toEqual([]);
  });

  it("offers `* as` beside an import's names, `*` beside a re-export's, `as` after an import's `*`", () => {
    expect(names("from '/std/time' import ‸")).toContain('* as');
    expect(names("from '/std/time' import ‸")).not.toContain('*');
    expect(names("from '/std/time' export ‸")).toEqual(expect.arrayContaining(['*', 'Duration']));
    expect(names("from '/std/time' export ‸")).not.toContain('* as');
    expect(names("from '/std/time' import * ‸")).toEqual(['as']);
    expect(names("from '/std/time' export * ‸")).toEqual([]);
  });

  it('offers nothing where the path names no module', () => {
    expect(names("from '/std/nowhere' import ‸")).toEqual([]);
    expect(names("from '/std/nowhere' export ‸")).toEqual([]);
    expect(names("from '/std/nowhere' import (‸)")).toEqual([]);
    expect(names("from '/std/nowhere' import (Duration, ‸)")).toEqual([]);
  });

  it('offers the exports in parentheses, on a line of their own too, by export name', () => {
    expect(names("from '/std/time' import (‸)")).toContain('Duration');
    const listed = names("from '/std/time' import (", '  Duration as Span', '  ‸', ')');
    expect(listed).toContain('Time');
    expect(listed).not.toContain('Duration');
    expect(names("from '/std/time' import (Time, ‸)")).not.toContain('Time');
  });

  it('offers nothing for an alias, which is a new name', () => {
    expect(names("from '/std/time' import Duration as ‸")).toEqual([]);
    expect(names("from '/std/time' import (Duration as ‸)")).toEqual([]);
    expect(names("from '/std/time' import Duration as Span ‸")).toEqual([]);
  });

  it('offers the exports at a name spelled as a keyword so far', () => {
    expect(names("from '/std/inbox' import in‸")).not.toHaveLength(0);
  });
});
