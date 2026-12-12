/**
 * What a start reaches (reached.test-kit.ts) measures what a program built for that start alone
 * ships: an entry outside it never counts, whatever the names that order a declaration's instances.
 */

import { describe, expect, it } from 'vitest';
import { mainDefinition } from '../compiler/compile.test-kit.ts';
import { reachedFromStarts } from './reached.test-kit.ts';
import type { Definition } from './tables/index.ts';

/**
 * A program with two starts, `main` and `ofPoint`, each running its own instance of `wrap`: one
 * over an enum named `enumName`, held as a tag, one over a struct, held in place, so the two never
 * fold together.
 */
function twoStarts(enumName: string): Definition {
  return mainDefinition(`
import * as runtime from '/std/runtime'

enum ${enumName}:
  On
  Off

struct Point:
  x: Int

struct Box<T>:
  value: T

fn wrap<T>(value: T) -> Box<T>: Box{value: value}

live async fn main() -> Bool: await runtime.run(runtime.id()) _ofEnum()
ista async fn _ofEnum() -> Bool: wrap(${enumName}.On).value == ${enumName}.On

live async fn ofPoint() -> Int: await runtime.run(runtime.id()) _ofPoint()
ista async fn _ofPoint() -> Int: wrap(Point{x: 1}).value.x
`);
}

/** The names of `wrap`'s entries the start `ofPoint` reaches in `definition`. */
function wrapsOfPoint(definition: Definition): string[] {
  const [start] = definition.starts.flatMap(({ key }) => (key.includes('ofPoint') ? [key] : []));
  const reached = reachedFromStarts(definition, [start ?? '']).functions;
  return [...reached].flatMap((index) => {
    const name = definition.functions[index]?.name ?? '';
    return name.startsWith('/pkg/main.wrap<') ? [name] : [];
  });
}

describe('what a start reaches', () => {
  it.each([
    ['sorts after', 'Toggle'],
    ['sorts before', 'Alpha'],
  ])('leaves out the instance of another start, whose type argument %s its own', (_, enumName) => {
    expect(wrapsOfPoint(twoStarts(enumName))).toEqual(['/pkg/main.wrap<#/pkg/main.Point<>>']);
  });
});
