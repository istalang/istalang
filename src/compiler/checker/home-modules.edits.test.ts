/**
 * Rule 4 under editing: after an edit to the module that declares a type, to a re-export between
 * the type and its users, or to a cycle through them, a checker that took over the previous
 * program's results reports what a program made from scratch reports (§13.1), in every module.
 */
import { expect, it } from 'vitest';
import { stdProgramOf } from '../binder/bind.test-kit.ts';
import { diagnosedAt, editedProgramOf } from '../compile.test-kit.ts';
import { type Files, idOf } from '../program/program.test-kit.ts';
import { checkProgram } from './wiring/program/program-checking.ts';

const original: Files = {
  main: "from '/pkg/api' import X\nfrom '/pkg/other' import Foo as Other\nfn use(x: X) -> Int: x.twice()\nfn own(x: X) -> Int: 1\n",
  api: "from '/pkg/home' export Foo as X\n",
  home: 'struct Foo { n: Int }\nfn twice(self: Foo) -> Int: self.n * 2\n',
  other: 'struct Foo { n: Int }\n',
};

/** Each module's diagnostics, as code and message, for a program checked from nothing. */
function summary(program: ReturnType<typeof stdProgramOf>, files: Files) {
  return Object.keys(files)
    .filter((key) => program.modules.has(idOf(key)))
    .map((key) => [
      key,
      diagnosedAt(program, key).diagnostics.map(({ code, message }) => `${code} ${message}`),
    ]);
}

function fromScratch(files: Files) {
  const program = stdProgramOf(files);
  checkProgram(program);
  return summary(program, files);
}

const edits: Record<string, { files: Partial<Files>; reports: Record<string, number[]> }> = {
  'the home drops the function the call used': {
    files: { home: 'struct Foo { n: Int }\n' },
    reports: { main: [5214] },
  },
  'the home gains a function clashing with a user declaration': {
    files: { home: `${original.home}fn own(self: Foo) -> Int: 0\n` },
    reports: { main: [5105] },
  },
  'the re-export points at another declaration': {
    files: { api: "from '/pkg/other' export Foo as X\n" },
    reports: { main: [5214] },
  },
  'the re-export disappears': {
    files: { api: '' },
    reports: { main: [4009] },
  },
  'the re-export joins a cycle through its importer': {
    files: { api: "from '/pkg/home' export Foo as X\nfrom '/pkg/main' export *\n" },
    reports: {},
  },
  'the home is edited back to the original': { files: {}, reports: {} },
};

for (const [name, { files: changed, reports }] of Object.entries(edits)) {
  it(`reports as a fresh program does when ${name}`, () => {
    const files = { ...original, ...changed } as Files;
    const edited = editedProgramOf(files, original);
    expect(summary(edited, files)).toEqual(fromScratch(files));
    for (const [key, codes] of Object.entries(reports)) {
      expect(diagnosedAt(edited, key).diagnostics.map(({ code }) => code)).toEqual(codes);
    }
  });
}
