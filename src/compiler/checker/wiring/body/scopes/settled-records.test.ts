/**
 * Once a body has settled its open locals (proposal 21, Rule 3), no fact it answers holds one of
 * their variables, in any of its tables: every table's records are written again as they settled
 * (wiring/body/facts/settling.ts), read here through every question a table answers, over
 * the corpus and programs reaching a lambda, a loop, targets and a literal.
 */

import { describe, expect, it } from 'vitest';
import { runPrograms } from '../../../../../../test/conformance/harness/tree.ts';
import { stdProgramOf } from '../../../../binder/bind.test-kit.ts';
import { programModule } from '../../../../program/modules.ts';
import { idOf } from '../../../../program/program.test-kit.ts';
import { functionsOf } from '../../../../syntax/declarations/field-defaults.ts';
import { bodyOf } from '../../../../syntax/tree/index.ts';
import { nodesUnder } from '../../../../syntax/tree/traversal.ts';
import { codesOf } from '../../../check.test-kit.ts';
import { checkProgram } from '../../program/program-checking.ts';
import { inF } from './open-locals.test-kit.ts';

/** Programs whose open locals reach the body's other tables: a lambda, a loop, targets, a literal. */
const reachingPrograms = [
  {
    name: 'open locals through every construct',
    text: [
      'struct Box<T> { v: T }',
      'fn total(xs: Array<Int>) -> Int: xs.length()',
      inF([
        'let xs = []',
        'const add = fn(x: Int): xs.push(x)',
        'add(1)',
        'let ys = []',
        'for x in xs:',
        '  ys.push(x)',
        'const (a, b) = (ys, 1)',
        'const box = Box { v: a }',
        'let zs = []',
        'zs = [2]',
        'match box.v.length():',
        '  case 0: 0',
        '  case n: total(box.v) + n + b + zs.length()',
      ]),
    ].join('\n'),
  },
];

/** What a body is besides its fact tables. */
const notFacts = new Set(['substitution', 'instantiated', 'concrete', 'joinedWith', 'flowOf']);

/**
 * Where in `value`, as `path` reaches it, a type holds an inference variable. A syntax node (one
 * with a span) holds no type, so it isn't entered.
 */
function variablesIn(value: unknown, path: string, seen = new Set<object>()): readonly string[] {
  if (typeof value !== 'object' || value === null || seen.has(value)) {
    return [];
  }
  seen.add(value);
  if ('kind' in value && value.kind === 'variable' && 'variable' in value) {
    return [path];
  }
  if ('span' in value) {
    return [];
  }
  const parts: readonly (readonly [string | number, unknown])[] =
    value instanceof Map || value instanceof Set || Array.isArray(value)
      ? [...value.values()].map((part, index) => [index, part] as const)
      : Object.entries(value);
  return parts.flatMap(([key, part]) => variablesIn(part, `${path}.${key}`, seen));
}

/** What `fact` answers of `node`, or nothing where it is no question of such a node. */
function askedOf(fact: unknown, node: unknown): unknown {
  try {
    if (typeof fact === 'function') {
      return fact(node);
    }
    return typeof fact === 'object' &&
      fact !== null &&
      'get' in fact &&
      typeof fact.get === 'function'
      ? fact.get(node)
      : undefined;
  } catch {
    return undefined;
  }
}

describe('a settled body', () => {
  it.each([...runPrograms, ...reachingPrograms])(
    'holds no open variable in any fact table: $name',
    ({ text }) => {
      const program = stdProgramOf({ main: text });
      const checker = checkProgram(program);
      const { tree } = programModule(program, idOf('main'));
      const open = functionsOf(tree.root).flatMap((declaration) => {
        const body = checker.bodyOf(declaration);
        const written = bodyOf(tree, declaration);
        if (body === undefined || written === undefined) {
          return [];
        }
        const nodes = nodesUnder(tree, written);
        return Object.entries(body)
          .filter(([name]) => !notFacts.has(name))
          .flatMap(([name, fact]) =>
            typeof fact === 'function' && fact.length === 0
              ? variablesIn(fact(), name)
              : nodes.flatMap((node) => variablesIn(askedOf(fact, node), `${name}(${node.kind})`)),
          );
      });
      expect(open).toEqual([]);
    },
  );

  it.each(reachingPrograms)('is checked without errors: $name', ({ text }) => {
    expect(codesOf(text)).toEqual([]);
  });
});
