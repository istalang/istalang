/**
 * §3 and §5: every way one value may be written builds that value. A field shorthand is the field
 * naming its variable (§5.2), a single field's value may stand by position (§5.2), an indented
 * block builds what its brace or bracket literal builds (§3.2), a field's block of field
 * declarations is an anonymous struct (§5.2), a field read by its key is the dotted read (§5.2), a
 * shared struct's field reads alike through `->`, a dereference and its key (§5.4), a duration
 * literal is the `Duration` it counts (§3.1), a template appends as `+` does (§3.1), an updated
 * copy names every field (§5.2), and an annotation of one field takes its value by position (§5.5).
 * Each spelling against its long form once got two verdicts (research/bug-history.md, P4).
 */

import type { CheckedEquivalence, RunEquivalence } from '../equivalences.ts';

export const runSets: readonly RunEquivalence[] = [
  {
    // `Pair{first}` is short for `Pair{first: first}`.
    name: 'shorthandFields',
    type: 'Couple',
    outcome: '{"first":1,"second":"b"}',
    declarations: ['struct Couple { first: Int, second: String }'],
    members: {
      shorthand: '{ const first = 1; const second = "b"; Couple{first, second} }',
      spelledOut: '{ const first = 1; const second = "b"; Couple{first: first, second: second} }',
      reordered: 'Couple{second: "b", first: 1}',
    },
  },
  {
    // A single field's value may be given by position.
    name: 'positionalField',
    type: 'Int',
    outcome: '2',
    declarations: ['struct Secret { n: Int }'],
    members: {
      positional: 'Secret{2}.n',
      named: 'Secret{n: 2}.n',
      shorthand: '{ const n = 2; Secret{n}.n }',
    },
  },
  {
    // An indented block builds what the brace or bracket literal of its lines builds.
    name: 'indentedValues',
    type: 'String',
    outcome: '"api:2:80,443:debug"',
    declarations: [
      'struct Service { name: String, replicas: Int = 2, ports: Array<Int>, env: Map<String, String> }',
      'fn indented() -> Service:',
      '  const s = Service:',
      '    name: "api"',
      '    ports:',
      '      - 80',
      '      - 443',
      '    env:',
      '      "LOG_LEVEL": "debug"',
      '  s',
      'fn braced() -> Service:',
      '  Service{name: "api", ports: [80, 443], env: ["LOG_LEVEL": "debug"]}',
      'fn serviceShown(s: Service) -> String:',
      '  `${s.name}:${s.replicas}:${s.ports.map { String(it) }.join(",")}:${s.env["LOG_LEVEL"] ?? "-"}`',
    ],
    members: {
      indented: 'serviceShown(indented())',
      braced: 'serviceShown(braced())',
    },
  },
  {
    // A field written as an indented block of field declarations is an anonymous struct.
    name: 'nestedStructField',
    type: 'Int',
    outcome: '7',
    declarations: [
      'struct Sugared:',
      '  retry:',
      '    times: Int',
      '    backoff: Int',
      'struct Written { retry: { times: Int, backoff: Int } }',
    ],
    members: {
      sugar:
        '{ const s = Sugared{retry: struct{times: 3, backoff: 4}}; s.retry.times + s.retry.backoff }',
      written:
        '{ const s = Written{retry: struct{times: 3, backoff: 4}}; s.retry.times + s.retry.backoff }',
    },
  },
  {
    // A field read by its key names the field, `s["x"]` as `s.x`.
    name: 'keyedFieldReads',
    type: 'Int',
    outcome: '5',
    declarations: ['struct Spot { x: Int, y: Int }', 'fn spot() -> Spot: Spot{x: 2, y: 3}'],
    members: {
      dotted: 'spot().x + spot().y',
      keyed: 'spot()["x"] + spot()["y"]',
    },
  },
  {
    // A shared struct's field is read alike through `->`, a dereference and its key.
    name: 'sharedReads',
    type: 'Int',
    outcome: '9',
    declarations: ['shared struct Counter { n: Int }'],
    members: {
      arrow: '{ const c = new Counter{n: 3}; c->n * 3 }',
      dereferenced: '{ const c = new Counter{n: 3}; (*c).n * 3 }',
      keyed: '{ const c = new Counter{n: 3}; (*c)["n"] * 3 }',
    },
  },
  {
    // A duration literal, in each unit, is the `Duration` of its milliseconds.
    name: 'durationLiterals',
    type: 'Bool',
    outcome: 'true',
    declarations: ["import Duration from '/std/time'"],
    members: {
      milliseconds: '5000ms == Duration{value: 5000}',
      seconds: '5s == Duration{value: 5000}',
      minutes: '2m == Duration{value: 120000}',
      hours: '2h == Duration{value: 7200000}',
      days: '5d == Duration{value: 432000000}',
    },
  },
  {
    // A template appends each part as `+` does.
    name: 'templateParts',
    type: 'String',
    outcome: '"a7b"',
    members: {
      template: '{ const n = 7; `a${n}b` }',
      appended: '{ const n = 7; "a" + n + "b" }',
      converted: '{ const n = 7; "a" + String(n) + "b" }',
    },
  },
  {
    // An updated copy is the literal naming every field.
    name: 'updatedCopy',
    type: 'Order',
    outcome: '{"id":1,"label":"b","qty":4}',
    declarations: ['struct Order { id: Int, label: String, qty: Int }'],
    members: {
      updated: '{ const base = Order{id: 1, label: "a", qty: 4}; Order{...base, label: "b"} }',
      spelledOut:
        '{ const base = Order{id: 1, label: "a", qty: 4}; Order{id: base.id, label: "b", qty: base.qty} }',
    },
  },
  {
    // An annotation of one field takes its value by position, as a struct literal does.
    name: 'annotationShortForm',
    type: 'String',
    outcome: '"{\\"user_id\\":1}"',
    declarations: [
      "import * as json from '/std/json'",
      'struct ShortNamed { userId: Int @json.JsonName{"user_id"} }',
      'struct LongNamed { userId: Int @json.JsonName{name: "user_id"} }',
    ],
    members: {
      short: 'json.stringify(ShortNamed{userId: 1})',
      long: 'json.stringify(LongNamed{userId: 1})',
    },
  },
];

export const checkedSets: readonly CheckedEquivalence[] = [
  {
    // A field shorthand naming nothing in scope is the spelled-out field's error.
    name: 'fieldShorthandUndeclared',
    codes: [4000],
    declarations: ['struct Couple { first: Int }'],
    members: {
      shorthand: ['fn subject() -> Couple: Couple{first}'],
      spelledOut: ['fn subject() -> Couple: Couple{first: first}'],
    },
  },
];
