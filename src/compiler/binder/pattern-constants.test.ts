/**
 * A testing pattern's bare name sees constants through the scope an ordinary read does, and stays
 * refused across edits of what a star import brings: the incremental binding answers as a fresh one
 * does. Which names a program's patterns may bind is the conformance tree's
 * (test/conformance/11-control-flow-and-patterns/03-patterns/pattern-constants/).
 */

import { expect, it } from 'vitest';
import { idOf, programOf } from '../program/program.test-kit.ts';
import { entityOfName } from './bind.test-kit.ts';
import { bindProgram } from './bind.ts';

it('keeps a constant pattern an error when a star import gains and loses a competing export', () => {
  const files = {
    main: "import * from '/pkg/lib'\nconst limit = 9\nfn f(n: Int) -> Bool: n is limit",
    lib: 'fn other() -> Int: 2',
  };
  let previous = programOf(files);
  for (const [lib, code] of [
    [files.lib, 4025],
    ['const limit = 2', 4022],
    [files.lib, 4025],
  ] as const) {
    const revision = { ...files, lib };
    const edited = programOf(revision, { previous });
    const diagnostics = bindProgram(edited).diagnosticsOf(idOf('main'));
    expect(diagnostics).toEqual(bindProgram(programOf(revision)).diagnosticsOf(idOf('main')));
    expect(diagnostics.map((d) => d.code)).toEqual([code]);
    expect(entityOfName(edited, 'main', 'limit', 1)).toBeUndefined();
    previous = edited;
  }
});
