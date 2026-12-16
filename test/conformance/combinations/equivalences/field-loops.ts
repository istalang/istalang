/**
 * §11.2: a loop over a struct's fields commutes with instantiation and with writing it out. Over
 * the fields (`for k, v in ...s`) and over a type (`for K in keyof(S)`), a generic loop
 * instantiated, the loop over the concrete struct and the body written once per field, in name
 * order, give one value. A loop whose pass reads a field's value as only one type allows still
 * checks every pass, the others as code that never runs (§11.1, §4.1), and gives the same.
 *
 * - Each struct is a draw of fields in any declaration order (generated-fields.test-kit.ts), drawn
 *   from the engine's seed, so a set is the same on every run and its name rebuilds it.
 * - A set's struct and functions are named for it, so sets share a combined module.
 */

import fc from 'fast-check';
import {
  type GeneratedField,
  generatedFieldsArbitrary,
} from '../../../computed/generated-fields.test-kit.ts';
import type { RunEquivalence } from '../equivalences.ts';
import { capitalized, sampleSeed } from '../generated.ts';

/** The structs drawn, each a set of each loop. */
const drawnStructs = fc.sample(generatedFieldsArbitrary, { seed: sampleSeed, numRuns: 6 });

/** A field's value as a template shows it. */
function shown({ type, value }: GeneratedField): string {
  return type === 'String' ? value.slice(1, -1) : value;
}

/** `fields` in name order, the order a field loop takes them in (§11.2). */
function byName(fields: readonly GeneratedField[]): readonly GeneratedField[] {
  return fields.toSorted((first, second) => first.name.localeCompare(second.name));
}

/** The set's struct, named for it, and its value. */
function structOf(set: string, fields: readonly GeneratedField[]) {
  const name = capitalized(set);
  return {
    name,
    declared: fields.map((field) => `${field.name}: ${field.type}`).join(', '),
    value: `${name}{${fields.map((field) => `${field.name}: ${field.value}`).join(', ')}}`,
  };
}

/** The three spellings of a loop, each a function of the set named `<set><Spelling>`. */
function loopSet(
  set: string,
  fields: readonly GeneratedField[],
  bodies: { readonly generic: string; readonly concrete: string; readonly written: string },
  outcome: string,
): RunEquivalence {
  const struct = structOf(set, fields);
  return {
    name: set,
    type: 'String',
    outcome: JSON.stringify(outcome),
    declarations: [
      `struct ${struct.name} { ${struct.declared} }`,
      `fn ${set}Generic${bodies.generic}`,
      `fn ${set}Concrete${bodies.concrete}`,
      `fn ${set}Written${bodies.written}`,
    ],
    members: Object.fromEntries(
      ['generic', 'concrete', 'written'].map((spelling) => [
        spelling,
        `${set}${capitalized(spelling)}(${struct.value})`,
      ]),
    ),
  };
}

/** Over the fields: each pass appends its key and value. */
function valuesLoop(at: number, fields: readonly GeneratedField[]): RunEquivalence {
  const set = `fieldLoop${at}`;
  const loop = ['  let out = ""', '  for k, v in ...s:', '    out = `${out}${k}=${v};`', '  out'];
  const written = byName(fields).map(({ name }) => `  out = \`\${out}${name}=\${s.${name}};\``);
  return loopSet(
    set,
    fields,
    {
      generic: ['<S: { [_]: Stringable }>(s: S) -> String:', ...loop].join('\n'),
      concrete: [`(s: ${capitalized(set)}) -> String:`, ...loop].join('\n'),
      written: [`(s: ${capitalized(set)}) -> String:`, '  let out = ""', ...written, '  out'].join(
        '\n',
      ),
    },
    byName(fields)
      .map((field) => `${field.name}=${shown(field)};`)
      .join(''),
  );
}

/** Over a type: each pass reads the field its key names. */
function typeLoop(at: number, fields: readonly GeneratedField[]): RunEquivalence {
  const set = `typeLoop${at}`;
  const written = byName(fields).map(({ name }) => `\`${name}=\${s.${name}}\``);
  return loopSet(
    set,
    fields,
    {
      generic:
        '<S: { [_]: Stringable }>(s: S) -> String: [for K in keyof(S): `${K}=${s[K]}`].join(";")',
      concrete: `(s: ${capitalized(set)}) -> String: [for K in keyof(${capitalized(set)}): \`\${K}=\${s[K]}\`].join(";")`,
      written: `(s: ${capitalized(set)}) -> String: [${written.join(', ')}].join(";")`,
    },
    byName(fields)
      .map((field) => `${field.name}=${shown(field)}`)
      .join(';'),
  );
}

/** Code checking only for a field of `type`, reading its value `v`, and what it gives of `value`. */
function onlyFor(type: GeneratedField['type']) {
  switch (type) {
    case 'Int':
      return {
        code: (v: string) => `\`\${${v} + 1}\``,
        gives: (value: string) => `${Number(value) + 1}`,
      };
    case 'String':
      return {
        code: (v: string) => `\`\${${v}.length()}\``,
        gives: (value: string) => `${value.length - 2}`,
      };
    default:
      return {
        code: (v: string) => `\`\${not ${v}}\``,
        gives: (value: string) => `${value !== 'true'}`,
      };
  }
}

/** A pass reading its field's value as the type of the target field alone, the others ruled out. */
function ruledOut(at: number, fields: readonly GeneratedField[]): RunEquivalence {
  const set = `ruledOut${at}`;
  const target = fields[at % fields.length] as GeneratedField;
  const { code, gives } = onlyFor(target.type);
  const declared = fields.map((field) => `${field.name}: ${field.type}`).join(', ');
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
    set,
    fields,
    {
      generic: [`<S: { ${declared} }>(s: S) -> String:`, ...loop].join('\n'),
      concrete: [`(s: ${capitalized(set)}) -> String:`, ...loop].join('\n'),
      written: [`(s: ${capitalized(set)}) -> String:`, '  let out = "-"', ...written, '  out'].join(
        '\n',
      ),
    },
    gives(target.value),
  );
}

export const runSets: readonly RunEquivalence[] = drawnStructs.flatMap((fields, at) => [
  valuesLoop(at, fields),
  typeLoop(at, fields),
  ruledOut(at, fields),
]);
