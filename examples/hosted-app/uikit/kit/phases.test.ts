/**
 * Where states, computeds and queries may be made and read is the compiler's to check, not the
 * kit's at run time: a setup provides `view` as a `ReactiveSetup`, a computed's evaluation as a
 * `ReactiveRunner` (/std/reactives), so each misplaced make or read is a context error (§6.1). Each case
 * is a module laid over the uikit package on disk, checked as `ista check` checks it.
 */

import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { diagnoseModule } from '../../../../src/compiler/compile.ts';
import { moduleIdIn } from '../../../../src/project/file-loader.test-kit.ts';
import { loadProject } from '../../../../src/project/project.ts';
import { overlaidFiles } from '../../../../src/project/project-files.ts';
import { testSideRunner } from '../../../../src/runtime/host/side-program.test-kit.ts';

const uikit = join(import.meta.dirname, '..');

const header = `from '/std/reactives' import computed, State, state
from './mount' import mount, Mounted
from './queries' import query, ViewSetup
from '/lib/contract/people' import Viewer
from './component' import Node
from '../content/text/text' import text
from '../actions/button/button' import button
from '../layout/card/card' import card
from './action' import runs
`;

/**
 * Each case's module: a view written as an app writes one, the codes checking it reports, and, where
 * stated, the message of its one error: a context is named by its shape, never by the kit's
 * private types, and a read by what was written, never `op_call`.
 */
const cases = {
  'a state made inside a computed': {
    body: `fn v() using ViewSetup -> Node<Never>:
  computed { const s = state(1); text("x") }`,
    codes: [5554],
    message:
      "'state' needs a 'ReactiveSetup' context, and the nearest 'view' provided here is a 'ReactiveRunner' context's (§6.1).",
  },
  'a state read in its setup': {
    body: `fn v() using ViewSetup -> Node<Never>:
  const s = state(1)
  text(\`\${s()}\`)`,
    codes: [5554],
    message:
      "'s' needs a 'ReactiveRunner' context, and the nearest 'view' provided here is a 'ViewSetup' context's (§6.1).",
  },
  'a computed read in its setup': {
    body: `fn v() using ViewSetup -> Node<Never>:
  const c = computed { 1 }
  text(\`\${c()}\`)`,
    codes: [5554],
  },
  'a computed made inside a computed': {
    body: `fn v() using ViewSetup -> Node<Never>:
  computed { const c = computed { 1 }; text("x") }`,
    codes: [5554],
  },
  'a state made where no setup provides one': {
    body: `fn v() using{} -> Node<Never>:
  const s = state(1)
  text("x")`,
    codes: [5553],
    message:
      "'state' needs a 'ReactiveSetup' context, and nothing here provides 'view': call it in a function whose 'using' clause is 'ReactiveSetup' (§6.1).",
  },
  'a query made inside a computed': {
    body: `ista async fn answer(viewer: Viewer, n: Int) -> Int: n

fn v() using ViewSetup -> Node<Never>:
  computed { const q = query(answer, 1); text("x") }`,
    codes: [5554],
  },
  'a state read in a children block of its setup': {
    body: `fn v() using ViewSetup -> Node<Never>:
  const s = state(1)
  card("c") {[ text(\`\${s()}\`) ]}`,
    codes: [5554],
  },
  'a state made inside a handler': {
    body: `fn v() using ViewSetup -> Node<Never>:
  button("b", runs { const s = state(1) })`,
    codes: [5554],
  },
  'states read and set in a handler': {
    body: `fn v() using ViewSetup -> Node<Never>:
  const s = state(1)
  button("b", runs { s.set(s() + 1) })`,
    codes: [],
  },
  'states made in setup and read in a computed': {
    body: `fn v() using ViewSetup -> Node<Never>:
  const s = state(1)
  const c = computed { s() + 1 }
  text(computed { \`\${s()} \${c()}\` })`,
    codes: [],
  },
  'a view writing no clause making states and reading them in a computed': {
    body: `fn v() -> Node<Never>:
  const s = state(1)
  text(computed { \`\${s()}\` })`,
    codes: [],
  },
  'a view writing no clause reading a state in its setup': {
    body: `fn v() -> Node<Never>:
  const s = state(1)
  text(\`\${s()}\`)`,
    codes: [5558],
  },
  'a view writing no clause making a state and a query then mounted': {
    body: `ista async fn answer(viewer: Viewer, n: Int) -> Int: n

fn v(n: Int) -> Node<Never>:
  const s = state(n)
  const q = query(answer, s)
  text(computed { _ = q(); \`\${s()}\` })

fn w() -> Mounted<Never>: mount(v, 1)`,
    codes: [],
  },
  'a setup helper writing no clause called by a view writing none': {
    body: `fn counter() -> State<Int>: state(0)

fn v(n: Int) -> Node<Never>:
  const s = counter()
  text(computed { \`\${s()}\` })

fn w() -> Mounted<Never>: mount(v, 1)`,
    codes: [],
  },
  'a view writing no clause reading a query in its setup': {
    body: `ista async fn answer(viewer: Viewer, n: Int) -> Int: n

fn v() -> Node<Never>:
  const q = query(answer, 1)
  _ = q()
  text("x")`,
    codes: [5558],
  },
  'a view writing no clause that only reads where mount takes it': {
    body: `fn r(s: State<Int>) -> Node<Never>: text(\`\${s()}\`)

fn w(s: State<Int>) -> Mounted<Never>: mount(r, s)`,
    codes: [5001],
  },
} as const;

const fileOf = (name: string) => join(uikit, 'kit', `phases-${name.replaceAll(' ', '-')}.ista`);
const texts = new Map(
  Object.entries(cases).map(([name, { body }]) => [fileOf(name), `${header}\n${body}\n`]),
);

const { program } = loadProject(uikit, [...texts.keys()], {
  sideRunner: testSideRunner,
  files: overlaidFiles(texts),
});

/** The errors checking case `name`'s module reports. */
function errorsOf(name: string) {
  const { diagnostics } = diagnoseModule(program, moduleIdIn(fileOf(name), uikit));
  return diagnostics.filter(({ severity }) => severity === 'error');
}

describe('making and reading states and computeds, checked', () => {
  for (const [name, { codes }] of Object.entries(cases)) {
    it(`reports ${codes.length === 0 ? 'nothing for' : codes.join(', ')} ${name}`, () => {
      expect(errorsOf(name).map(({ code }) => code)).toEqual(codes);
    });
  }
  for (const [name, checked] of Object.entries(cases)) {
    if ('message' in checked) {
      it(`names the context by its shape for ${name}`, () => {
        expect(errorsOf(name).map(({ message }) => message)).toEqual([checked.message]);
      });
    }
  }
});
