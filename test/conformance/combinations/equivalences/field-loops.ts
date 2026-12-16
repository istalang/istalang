/**
 * §11.2: a loop over a struct's fields commutes with instantiation and with writing it out. Over
 * the fields (`for k, v in ...s`) and over a type (`for K in keyof(S)`), a generic loop
 * instantiated, the loop over the concrete struct and the body written once per field, in name
 * order, give one value. A loop whose pass reads a field's value as only one type allows still
 * checks every pass, the others as code that never runs (§11.1, §4.1), and gives the same.
 *
 * - A pass matching its key against one field's name, and its value against each type, rules out
 *   every case but its own (§11.3): the loop over the struct and the passes by hand agree, and a
 *   generic loop does too where it matches keys alone, its other fields' types unknown (§8.1).
 * - Each struct is a draw of fields in any declaration order (generated-fields.test-kit.ts), drawn
 *   from the engine's seed, so a set is the same on every run and its name rebuilds it.
 * - A set's struct and functions are named for it, so sets share a combined module.
 */

import fc from 'fast-check';
import { unreachable } from '../../../../src/foundation/structures/unreachable.ts';
import {
  type GeneratedField,
  generatedFieldsArbitrary,
} from '../../../computed/generated-fields.test-kit.ts';
import type { RunEquivalence } from '../equivalences.ts';
import { capitalized, sampleSeed } from '../generated.ts';

/** The structs drawn, each a set of each loop: a space's size, which a tier's share doesn't scale. */
const structsDrawn = 6;

const drawnStructs = fc.sample(generatedFieldsArbitrary, {
  seed: sampleSeed,
  numRuns: structsDrawn,
});

/** A field's value, from the literal source writes it as. */
function literalValue({ value }: GeneratedField): number | string | boolean {
  return JSON.parse(value) as number | string | boolean;
}

/** `fields` in name order, the order a field loop takes them in (§11.2). */
function byName(fields: readonly GeneratedField[]): readonly GeneratedField[] {
  return fields.toSorted((first, second) => first.name.localeCompare(second.name));
}

/** A set's struct: its name, its fields as declared, and its value. */
interface Struct {
  readonly name: string;
  readonly declared: string;
  readonly value: string;
}

/** The struct of `set`, named for it. */
function structOf(set: string, fields: readonly GeneratedField[]): Struct {
  const name = capitalized(set);
  return {
    name,
    declared: fields.map((field) => `${field.name}: ${field.type}`).join(', '),
    value: `${name}{${fields.map((field) => `${field.name}: ${field.value}`).join(', ')}}`,
  };
}

/**
 * A loop's spellings, each a function's head and body after its name: generic, over the concrete
 * struct, and written out by hand, the generic one left out where a pass needs its value's type.
 */
interface Spellings {
  readonly generic?: string;
  readonly concrete: string;
  readonly written: string;
}

/** The set `set` of a loop over `fields`: each spelling a function named `<set><Spelling>`. */
function loopSet(
  set: string,
  fields: readonly GeneratedField[],
  spell: (struct: Struct) => Spellings,
  outcome: string,
): RunEquivalence {
  const struct = structOf(set, fields);
  const spellings = spell(struct);
  return {
    name: set,
    type: 'String',
    outcome: JSON.stringify(outcome),
    declarations: [
      `struct ${struct.name} { ${struct.declared} }`,
      ...Object.entries(spellings).map(
        ([spelling, function_]) => `fn ${set}${capitalized(spelling)}${function_}`,
      ),
    ],
    members: Object.fromEntries(
      Object.keys(spellings).map((spelling) => [
        spelling,
        `${set}${capitalized(spelling)}(${struct.value})`,
      ]),
    ),
  };
}

/** Over the fields: each pass appends its key and value. */
function valuesLoop(at: number, fields: readonly GeneratedField[]): RunEquivalence {
  const loop = ['  let out = ""', '  for k, v in ...s:', '    out = `${out}${k}=${v};`', '  out'];
  const written = byName(fields).map(({ name }) => `  out = \`\${out}${name}=\${s.${name}};\``);
  return loopSet(
    `fieldLoop${at}`,
    fields,
    ({ name }) => ({
      generic: ['<S: { [_]: Stringable }>(s: S) -> String:', ...loop].join('\n'),
      concrete: [`(s: ${name}) -> String:`, ...loop].join('\n'),
      written: [`(s: ${name}) -> String:`, '  let out = ""', ...written, '  out'].join('\n'),
    }),
    byName(fields)
      .map((field) => `${field.name}=${String(literalValue(field))};`)
      .join(''),
  );
}

/** Over a type: each pass reads the field its key names. */
function typeLoop(at: number, fields: readonly GeneratedField[]): RunEquivalence {
  const written = byName(fields).map(({ name }) => `\`${name}=\${s.${name}}\``);
  return loopSet(
    `typeLoop${at}`,
    fields,
    ({ name }) => ({
      generic:
        '<S: { [_]: Stringable }>(s: S) -> String: [for K in keyof(S): `${K}=${s[K]}`].join(";")',
      concrete: `(s: ${name}) -> String: [for K in keyof(${name}): \`\${K}=\${s[K]}\`].join(";")`,
      written: `(s: ${name}) -> String: [${written.join(', ')}].join(";")`,
    }),
    byName(fields)
      .map((field) => `${field.name}=${String(literalValue(field))}`)
      .join(';'),
  );
}

/** Code checking only for a field of `type`, reading its value `v`, and what it gives of a value. */
function onlyFor(type: GeneratedField['type']) {
  switch (type) {
    case 'Int':
      return {
        code: (v: string) => `\`\${${v} + 1}\``,
        gives: (value: unknown) => Number(value) + 1,
      };
    case 'String':
      return {
        code: (v: string) => `\`\${${v}.length()}\``,
        gives: (value: unknown) => String(value).length,
      };
    case 'Bool':
      return { code: (v: string) => `\`\${not ${v}}\``, gives: (value: unknown) => value !== true };
    default:
      return unreachable(`No code checks only for a field of ${String(type satisfies never)}`);
  }
}

/** A pass reading its field's value as the type of the target field alone, the others ruled out. */
function ruledOut(at: number, fields: readonly GeneratedField[]): RunEquivalence {
  const target = fields[at % fields.length] as GeneratedField;
  const { code, gives } = onlyFor(target.type);
  const loop = [
    '  let out = "-"',
    '  for k, v in ...s:',
    `    if k == "${target.name}": out = ${code('v')}`,
    '  out',
  ];
  const written = byName(fields).map(
    ({ name }) => `  if "${name}" == "${target.name}": out = ${code(`s.${name}`)}`,
  );
  return loopSet(
    `ruledOut${at}`,
    fields,
    ({ name, declared }) => ({
      generic: [`<S: { ${declared} }>(s: S) -> String:`, ...loop].join('\n'),
      concrete: [`(s: ${name}) -> String:`, ...loop].join('\n'),
      written: [`(s: ${name}) -> String:`, '  let out = "-"', ...written, '  out'].join('\n'),
    }),
    String(gives(literalValue(target))),
  );
}

/** What a pass reads of its field's value, and what that reading shows of a field. */
interface ValueReading {
  /** The lines binding `kind` from the value `v`. */
  readonly lines: (v: string) => readonly string[];
  readonly shows: (field: GeneratedField) => string;
}

/** Each field type a pass's `match` tells apart, and the letter its kind shows it by. */
const kinds: readonly { readonly type: GeneratedField['type']; readonly letter: string }[] = [
  { type: 'Int', letter: 'i' },
  { type: 'String', letter: 's' },
  { type: 'Bool', letter: 'b' },
];

/** A pass matching its value against each type, every case but its field's ruled out (§11.3). */
const byType: ValueReading = {
  lines: (v) => [
    `    const kind = match ${v}:`,
    ...kinds.map(({ type, letter }) => `      case ${type} as x: \`${letter}\${x}\``),
  ],
  shows: (field) =>
    `${kinds.find(({ type }) => type === field.type)?.letter ?? ''}${String(literalValue(field))}`,
};

/** A pass reading nothing of its value, as a generic loop must, its other fields' types unknown. */
const keysAlone: ValueReading = { lines: () => ['    const kind = ""'], shows: () => '' };

/** A loop's passes matching each key against `target`'s name, reading each value by `reading`. */
function matchingLoop(at: number, fields: readonly GeneratedField[], reading: ValueReading) {
  const target = (fields[(at + 1) % fields.length] as GeneratedField).name;
  const pass = (v: string, k: string) => [
    ...reading.lines(v),
    `    const first = match ${k}:`,
    `      case "${target}": "!"`,
    '      case _: "."',
    '    out = `${out}${kind}${first}`',
  ];
  const loop = ['  let out = ""', '  for k, v in ...s:', ...pass('v', 'k'), '  out'];
  const written = byName(fields).flatMap(({ name }) => [
    '  if true:',
    ...pass(`s.${name}`, `"${name}"`),
  ]);
  return {
    loop,
    spellings: (struct: string) => ({
      concrete: [`(s: ${struct}) -> String:`, ...loop].join('\n'),
      written: [`(s: ${struct}) -> String:`, '  let out = ""', ...written, '  out'].join('\n'),
    }),
    outcome: byName(fields)
      .map((field) => `${reading.shows(field)}${field.name === target ? '!' : '.'}`)
      .join(''),
  };
}

/** Matching keys and values' types: the loop over the struct and the passes by hand. */
function typeMatches(at: number, fields: readonly GeneratedField[]): RunEquivalence {
  const { spellings, outcome } = matchingLoop(at, fields, byType);
  return loopSet(`typeMatches${at}`, fields, ({ name }) => spellings(name), outcome);
}

/** Matching keys alone: a generic loop as well, its other fields' types unknown (§8.1). */
function keyMatches(at: number, fields: readonly GeneratedField[]): RunEquivalence {
  const { loop, spellings, outcome } = matchingLoop(at, fields, keysAlone);
  return loopSet(
    `keyMatches${at}`,
    fields,
    ({ name, declared }) => ({
      generic: [`<S: { ${declared} }>(s: S) -> String:`, ...loop].join('\n'),
      ...spellings(name),
    }),
    outcome,
  );
}

export const runSets: readonly RunEquivalence[] = drawnStructs.flatMap((fields, at) => [
  valuesLoop(at, fields),
  typeLoop(at, fields),
  ruledOut(at, fields),
  typeMatches(at, fields),
  keyMatches(at, fields),
]);
