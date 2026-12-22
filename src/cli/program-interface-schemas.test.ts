/**
 * The JSON Schemas a program's interface gives (proposal 26 §7) held to the codecs they describe:
 * what each start's encoder writes meets its result's schema, and a part of another type doesn't,
 * for derived codecs over generated values and for every declared codec over one value of each.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { stdProgramOf } from '../compiler/binder/bind.test-kit.ts';
import { compileProgram } from '../compiler/compile.ts';
import { idOf } from '../compiler/program/program.test-kit.ts';
import type { ProgramInterface } from '../definition/formats/interface.ts';
import { keyedTablesOf } from '../definition/run/program-identity.ts';
import { compareOrdered } from '../foundation/language/values/order.ts';
import { realTime } from '../runtime/clock.ts';
import { testSideRunner } from '../runtime/host/side-program.test-kit.ts';
import { startLive } from '../runtime/program.ts';
import { Refusal } from '../runtime/refusal.ts';
import { compiledInProcess } from '../runtime/run/compiled/in-process.ts';
import { stdNatives } from '../stdlib/natives.ts';
import { admitted, validator } from './json-schema-arbitrary.test-kit.ts';
import { programInterface } from './program-interface.ts';

/**
 * Boundary types of every form a schema writes: each start echoes what it reads. A type crossing
 * as text, such as a `Duration`, reads only its own text, which a schema of a string doesn't
 * generate; program-interface.test.ts's constant export holds its JSON.
 */
const boundary = `from '/std/json' import JsonBigInt, JsonName

enum Shape { Circle(radius: Int), Box(width: Int, height: Int), Empty }

struct Person:
  name: String

  @JsonName{"years"}
  age: Int?

  @JsonBigInt
  id: Int
  tags: Array<String>
  scores: Map<String, Int>
  pair: (Int, Bool)
  level: "low" | "high"
  shape: Shape
  nick: String = "none"

struct Folder:
  name: String
  children: Array<Folder>

fn echoPerson(value: Person) -> Person: value
fn echoFolder(value: Folder) -> Folder: value
fn echoShapes(value: Array<Shape?>) -> Array<Shape?>: value
`;

describe("an interface's schemas", () => {
  const echoed = echoing(boundary);

  it.each(['echoPerson', 'echoFolder', 'echoShapes'])(
    'of %s admit what the encoder writes, and refuse a part of another type',
    async (name) => {
      const { written, echo } = await echoed;
      const start = written.starts.find(({ key }) => key.startsWith(`/pkg/main.${name}(`));
      const [parameter] = start?.parameters ?? [];
      const valid = validator(start?.result.schema ?? {}, written.types.write);
      await fc.assert(
        fc.asyncProperty(admitted(parameter?.schema ?? {}, written.types.read), async (value) => {
          const out = await echo(start?.key ?? '', value);
          fc.pre(out !== undefined);
          expect(valid(out)).toBe(true);
          expect(valid(wronged(out))).toBe(false);
        }),
        { numRuns: 20 },
      );
    },
  );
});

/**
 * One value of every type whose codecs the json module or the std declares (§17.4's table), as JSON a
 * decoder takes: what json-schemas.ts states of each beside its codec is held to the codec here.
 */
const declared = `from '/std/decimal' import Decimal
from '/std/regex' import Regex
from '/std/time' import Time, Duration, Zone, DateTime
from '/std/json' import Json

struct Declared:
  int: Int
  float: Float
  flag: Bool
  text: String
  nothing: Unit
  decimal: Decimal
  regex: Regex
  time: Time
  duration: Duration
  zone: Zone
  dateTime: DateTime
  json: Json
  maybe: Int?
  list: Array<Int>
  map: Map<String, Int>

fn echoDeclared(value: Declared) -> Declared: value
`;

const declaredSample = {
  int: 3,
  float: 1.5,
  flag: true,
  text: 'a',
  nothing: null,
  decimal: '-12.5',
  regex: 'a+',
  time: '2026-10-25T12:00:00.000Z',
  duration: 'PT1H30M',
  zone: 'Europe/Berlin',
  dateTime: '2026-10-25T12:00:00',
  json: { any: [1, 'two', null] },
  maybe: null,
  list: [1, 2],
  map: { a: 1 },
};

describe('the schemas of declared codecs', () => {
  it('admit what each declared codec writes, and refuse a part of another type', async () => {
    const { written, echo } = echoing(declared);
    const start = written.starts.find(({ key }) => key.startsWith('/pkg/main.echoDeclared('));
    const valid = validator(start?.result.schema ?? {}, written.types.write);
    const out = await echo(start?.key ?? '', declaredSample);
    expect(out).toBeDefined();
    expect(valid(out)).toBe(true);
    for (const key of Object.keys(declaredSample).filter((each) => each !== 'json')) {
      const wrong = { ...(out as Record<string, unknown>) };
      wrong[key] = otherThan(wrong[key]);
      expect({ key, valid: valid(wrong) }).toEqual({ key, valid: false });
    }
  });
});

describe('the two directions of a schema', () => {
  it('read admits what a reader does without or reads besides, which write refuses', () => {
    const { written } = echoing(boundary);
    const start = written.starts.find(({ key }) => key.startsWith('/pkg/main.echoPerson('));
    const [parameter] = start?.parameters ?? [];
    const asRead = validator(parameter?.schema ?? {}, written.types.read);
    const asWritten = validator(start?.result.schema ?? {}, written.types.write);
    const person = {
      name: 'a',
      years: null,
      id: '12',
      tags: [],
      scores: {},
      pair: [1, true],
      level: 'low',
      shape: { _type: 'Empty' },
    };
    // `nick` has an initializer, so a reader does without it; `id` is read from an integer too.
    for (const value of [person, { ...person, id: 12 }]) {
      expect({ value, read: asRead(value), written: asWritten(value) }).toEqual({
        value,
        read: true,
        written: false,
      });
    }
    expect(asWritten({ ...person, nick: 'n' })).toBe(true);
  });
});

/** The interface of the program `main`, built for every function named `echo…`, and a way to start one. */
function echoing(main: string): {
  readonly written: ProgramInterface;
  readonly echo: (key: string, value: unknown) => Promise<unknown>;
} {
  const program = stdProgramOf({ main });
  const names = [...main.matchAll(/^fn (?<name>echo\w+)/gmu)].map(
    ({ groups }) => groups?.name ?? '',
  );
  const compilation = compileProgram(program, idOf('main'), {
    starts: names,
    describe: { constants: [] },
  });
  if (compilation.kind !== 'compiled' || compilation.described === undefined) {
    throw new Error(`main doesn't compile: ${compilation.kind}`);
  }
  const outcome = programInterface(compilation.described, testSideRunner);
  if (outcome.kind !== 'written') {
    throw new Error(JSON.stringify(outcome.problems));
  }
  const { definition } = compilation;
  const keyed = keyedTablesOf({ definition });
  const code = compiledInProcess(definition);
  // What the decoder refuses, such as a `Duration`'s text that isn't one, gives nothing.
  const echo = async (key: string, value: unknown) => {
    const started = startLive(
      keyed,
      { natives: stdNatives, clock: realTime, seed: new Uint8Array(32) },
      { key, arguments: [value] },
      { code },
    );
    const { end } = await started.catch((error: unknown) => {
      if (error instanceof Refusal) {
        return { end: undefined };
      }
      throw error;
    });
    const text = end?.kind === 'finished' ? end.encoded?.text : undefined;
    return text === undefined ? undefined : (JSON.parse(text) as unknown);
  };
  return { written: outcome.value, echo };
}

/**
 * `value` with one part of another JSON type than it has: itself, or an object's first key's, or
 * an empty object as a number.
 */
function wronged(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return otherThan(value);
  }
  const [key] = Object.keys(value).sort(compareOrdered);
  return key === undefined
    ? 0
    : { ...value, [key]: otherThan((value as Record<string, unknown>)[key]) };
}

/** A value of another JSON type than `value`'s. */
function otherThan(value: unknown): unknown {
  return typeof value === 'string' ? 0 : 'x';
}

/** Host externs of both kinds, each reached by a start, over types crossing in one direction only. */
const externs = `struct Cfg:
  limit: Float

  @JsonBigInt
  seed: Int
  note: String = "none"

struct Out:
  ratio: Float

  @JsonBigInt
  big: Int
  tag: String = "x"

struct OnlyRead { a: Int }
struct OnlyWritten { b: Int }

extern limits: OnlyRead
extern fn compute(cfg: Cfg, ratio: Float) -> Out
extern fn emit(w: OnlyWritten) -> Unit

fn echoUse(cfg: Cfg) -> Float:
  emit(OnlyWritten{b: 1})
  compute(cfg, limits.a * 1.0).ratio
`;

describe('the directions of an extern', () => {
  it("writes its parameters' schemas, reads its result's and a constant's", () => {
    const { written } = echoing(`from '/std/json' import JsonBigInt\n${externs}`);
    const extern = (key: string) => written.externs.find((each) => each.key === `/pkg/main.${key}`);
    const compute = extern('compute(/pkg/main.Cfg, Float)');
    const [cfg, ratio] = compute?.parameters ?? [];
    const asWritten = validator(cfg?.schema ?? {}, written.types.write);
    const asRead = validator(compute?.result.schema ?? {}, written.types.read);
    const config = { limit: 1.5, seed: '3', note: 'n' };
    // Written, a parameter holds every field; a result is read, so `tag` may be missing and `big` an integer.
    expect(asWritten(config)).toBe(true);
    expect(asWritten({ limit: 1.5, seed: '3' })).toBe(false);
    expect(asRead({ ratio: 1.5, big: 3 })).toBe(true);
    expect(asRead({ ratio: null, big: '3' })).toBe(false);
    expect(ratio?.schema).toEqual({ type: ['number', 'null'] });
    expect(compute?.result.schema).toEqual({ $ref: '#/$defs/~1pkg~1main.Out' });
    expect(extern('limits')?.result.schema).toEqual({ $ref: '#/$defs/~1pkg~1main.OnlyRead' });
    expect(Object.keys(written.types.read)).toContain('/pkg/main.OnlyRead');
    expect(Object.keys(written.types.write)).toContain('/pkg/main.OnlyWritten');
  });
});

describe('what a start reads', () => {
  const person = {
    name: 'a',
    years: null,
    id: '12',
    tags: [],
    scores: {},
    pair: [1, true],
    level: 'low',
    shape: { _type: 'Empty' },
  };
  const { years: _years, ...withoutYears } = person;
  const { name: _name, ...withoutName } = person;

  it.each([
    ['one without the field an initializer defaults', person],
    ['one with it', { ...person, nick: 'n' }],
    ['an @JsonBigInt read from an integer', { ...person, id: 12 }],
    ['an optional field missing', withoutYears],
    ['a required field missing', withoutName],
    ['an integer for a string', { ...person, name: 1 }],
    ['an unknown variant', { ...person, shape: { _type: 'Cube' } }],
  ])("is what the parameter's read schema admits, the decoder's too: %s", async (_case, value) => {
    const { written, echo } = echoing(boundary);
    const start = written.starts.find(({ key }) => key.startsWith('/pkg/main.echoPerson('));
    const [parameter] = start?.parameters ?? [];
    const admits = validator(parameter?.schema ?? {}, written.types.read)(value);
    expect({ admits, decoded: (await echo(start?.key ?? '', value)) !== undefined }).toEqual({
      admits,
      decoded: admits,
    });
  });

  it('refuses a Float that is null, as the decoder does, though a writer writes NaN as null', async () => {
    const { written, echo } = echoing('fn echoFloat(x: Float) -> Float: x');
    const [start] = written.starts;
    const asRead = validator(start?.parameters[0]?.schema ?? {}, written.types.read);
    const asWritten = validator(start?.result.schema ?? {}, written.types.write);
    expect({ read: asRead(null), written: asWritten(null) }).toEqual({
      read: false,
      written: true,
    });
    expect(await echo(start?.key ?? '', null)).toBeUndefined();
    expect(await echo(start?.key ?? '', Number.NaN)).toBeUndefined();
  });
});
