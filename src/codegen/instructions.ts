/**
 * Each instruction as one line of JavaScript (entry.ts), one emitter per kind.
 *
 * - **Registers are locals,** `r<n>`. A value is held as the runtime represents it in memory
 *   (definition/values/values.ts); a handle is the runtime object itself.
 * - **Holders** (docs/arch/definition.md, "Holders"): a register's lifetime class says what keeping
 *   one takes (definition/tables/type-facts.ts `lifetimeOf`): a counted value is held and let go of
 *   by the runtime, which disposes what loses its last holder; an in-place value is marked shared
 *   once it has a second holder, so a write changes it in place only while it has one; a plain
 *   value needs neither. A construction's new value is held by its register.
 * - **Places:** a step into a tuple is its `elements`, into a struct or variant its `fields`; the
 *   runtime writes along a path, copying each value it reaches that something else holds.
 * - Control goes through `pc` where the entry jumps (entry.ts); an entry running on its frame
 *   record (async today) saves its registers to it at a `park` and returns.
 */

import {
  type Instruction,
  type InstructionOf,
  operandsOf,
} from '../definition/instructions/instruction.ts';
import type { Place } from '../definition/instructions/places.ts';
import type { Register } from '../definition/operands.ts';
import {
  type CodeFunction,
  type FunctionDefinition,
  startsExecution,
  transientRegistersOf,
} from '../definition/tables/functions.ts';
import { disposeOf, lifetimeOf } from '../definition/tables/type-facts.ts';
import type { TypeDefinition } from '../definition/tables/types.ts';
import type { Value } from '../definition/values/values.ts';
import { type Handlers, handlerOf } from '../foundation/structures/kind-table.ts';
import { unreachable } from '../foundation/structures/unreachable.ts';
import { closureCallHelper, directCallArities } from './calling-convention.ts';
import { literal } from './literal.ts';
import { primitiveExpressions } from './primitives.ts';

/** What emitting one entry's instructions reads. */
export interface EntryScope {
  readonly index: number;
  readonly entry: CodeFunction;
  readonly functions: readonly FunctionDefinition[];
  readonly types: readonly TypeDefinition[];
  readonly constants: readonly Value[];
  /** Whether the entry runs on its frame record, saving its registers where it parks. */
  readonly onFrames: boolean;
  /** Whether control goes through `pc`: the entry jumps somewhere. */
  readonly jumps: boolean;
}

export const register = (index: Register): string => `r${index}`;

/**
 * The registers of `scope`'s entry holding counted values, which it lets go of as a panic passed
 * over unwinds through it: a register let go of or moved out is emptied, so what one holds then
 * is what it holds.
 */
export function countedRegisters(scope: Pick<EntryScope, 'entry' | 'types'>): readonly string[] {
  return scope.entry.registers.flatMap((_, index) =>
    lifetime(scope, index) === 'counted' ? [register(index)] : [],
  );
}

/** Goes on at `target`. */
function goTo(target: number): string {
  return `pc = ${target}; continue;`;
}

function lifetime(scope: Pick<EntryScope, 'entry' | 'types'>, index: Register) {
  const entry = scope.entry.registers[index];
  return entry === undefined || entry.borrowed ? 'plain' : lifetimeOf(scope.types, entry.type);
}

/** What keeping another holder of the value in `index` takes, as a statement. */
function held(scope: EntryScope, index: Register): string {
  switch (lifetime(scope, index)) {
    case 'counted':
      return ` hold(${register(index)});`;
    case 'inPlace':
      return ` share(${register(index)});`;
    default:
      return '';
  }
}

/** What a new value in `index` takes: its register holds it, when its holders are counted. */
function made(scope: EntryScope, index: Register): string {
  return lifetime(scope, index) === 'counted' ? ` hold(${register(index)});` : '';
}

/**
 * Empties each register `instruction` moves out of (`operandsOf`), where letting go of it would
 * count, but one it writes again: their holder is now what the instruction made.
 */
function movedOut(scope: EntryScope, instruction: Instruction): string {
  const { moved, written } = operandsOf(instruction);
  return moved
    .filter((each) => !written.includes(each) && lifetime(scope, each) === 'counted')
    .map((each) => ` ${register(each)} = undefined;`)
    .join('');
}

/** `dst = expression`, then what its holding takes. */
function assigned(dst: Register, expression: string, keep: string): string {
  return `${register(dst)} = ${expression};${keep}`;
}

/** The expression of constant `index`: a primitive inline, anything else the shared table's. */
function constantExpression(scope: EntryScope, index: number): string {
  const value = scope.constants[index];
  return value === null || typeof value !== 'object' ? literal(value) : `K[${index}]`;
}

/** A place's path as the runtime walks it: each step's property and position. */
function pathOf(place: Place): string {
  return literal(
    place.path.map((step) =>
      step.kind === 'tuple' ? ['elements', step.index] : ['fields', step.field],
    ),
  );
}

/** The helper writing a place, by its root's kind (runtime/run/compiled/places.ts). */
const storeHelpers = {
  register: 'storeRegister',
  cell: 'storeCell',
  reference: 'storeReference',
} as const satisfies Record<Place['root']['kind'], string>;

/** The expression a place's root is read by, as `load` and `reference` take it. */
function rootOf(place: Place): string {
  return `${literal(place.root.kind)}, ${register(place.root.register)}`;
}

/** The arguments of a call, an omitted one `undefined`. */
function argumentsOf(call: InstructionOf<'call'>): string {
  return call.arguments
    .map((argument) => {
      switch (argument.kind) {
        case 'omitted':
          return 'undefined';
        case 'value':
          return register(argument.register);
        case 'whenGiven':
          return `${register(argument.condition)} ? ${register(argument.register)} : undefined`;
        default: {
          const unhandled: never = argument;
          return unreachable(`Unknown call argument ${String(unhandled)}.`);
        }
      }
    })
    .join(', ');
}

/**
 * A call of the function value in `callee` with `count` arguments, `passed`: as they are through
 * the run's helper for that many (`closureCallHelper`), which runs a plain entry at once, or in an
 * array past `directCallArities`.
 */
function closureCall(callee: string, count: number, passed: string): string {
  return count <= directCallArities
    ? `${closureCallHelper(count)}(${[callee, passed].filter((part) => part !== '').join(', ')})`
    : `callValue(${callee}, [${passed}])`;
}

/** The entry `dst`'s type names, a struct or enum code builds there (validation holds it to one). */
function builtType(scope: EntryScope, dst: Register): number {
  const type = scope.entry.registers[dst]?.type;
  return type?.kind === 'named'
    ? type.type
    : unreachable(`Register ${String(dst)} names no entry.`);
}

/** The expression calling the entry `index` with `passed`: as its kind is called. */
function callExpression(scope: EntryScope, index: number, passed: string): string {
  const callee = scope.functions[index];
  if (callee === undefined || callee.kind === 'extern') {
    return `x${index}(${passed})`;
  }
  return startsExecution(callee)
    ? `start(${index}, [${passed}], undefined)`
    : `f${index}(${passed}${passed === '' ? '' : ', '}undefined)`;
}

const emitters: Handlers<EntryScope, Instruction, [], string> = {
  constant: (scope, i) => assigned(i.dst, constantExpression(scope, i.constant), ''),
  move: (scope, i) => assigned(i.dst, register(i.src), movedOut(scope, i)),
  copy: (scope, i) => assigned(i.dst, register(i.src), held(scope, i.dst)),
  tuple: (scope, i) =>
    assigned(
      i.dst,
      `{ kind: 'tuple', elements: [${i.elements.map(register).join(', ')}] }`,
      made(scope, i.dst) + movedOut(scope, i),
    ),
  struct: (scope, i) =>
    assigned(
      i.dst,
      `{ kind: 'struct', type: ${builtType(scope, i.dst)}, fields: [${i.fields.map(register).join(', ')}] }`,
      made(scope, i.dst) + movedOut(scope, i),
    ),
  variant: (scope, i) =>
    assigned(
      i.dst,
      `{ kind: 'variant', type: ${builtType(scope, i.dst)}, variant: ${i.variant}, fields: [${i.fields.map(register).join(', ')}] }`,
      made(scope, i.dst) + movedOut(scope, i),
    ),
  array: (scope, i) => {
    const counted = lifetime(scope, i.dst) === 'counted';
    const items = i.elements.map((element) =>
      element.spread ? `...items(${register(element.value)}, ${counted})` : register(element.value),
    );
    return assigned(
      i.dst,
      `{ kind: 'array', elements: [${items.join(', ')}] }`,
      made(scope, i.dst) + movedOut(scope, i),
    );
  },
  map: (scope, i) => {
    const counted = lifetime(scope, i.dst) === 'counted';
    const entries = i.entries.map((entry) =>
      entry.kind === 'spread'
        ? `...entries(${register(entry.value)}, ${counted})`
        : `[${register(entry.key)}, ${register(entry.value)}]`,
    );
    return assigned(
      i.dst,
      `mapOf([${entries.join(', ')}])`,
      made(scope, i.dst) + movedOut(scope, i),
    );
  },
  // The collection's holder becomes `dst`'s: the same value, or the copy `owned` made of it.
  append: (scope, i) =>
    assigned(i.dst, `append(${register(i.collection)}, ${register(i.item)})`, movedOut(scope, i)),
  appendEntry: (scope, i) =>
    assigned(
      i.dst,
      `appendEntry(${register(i.collection)}, ${register(i.key)}, ${register(i.value)}, ${lifetime(scope, i.dst) === 'counted'})`,
      movedOut(scope, i),
    ),
  closure: (scope, i) =>
    assigned(
      i.dst,
      `{ kind: 'closure', function: ${i.function}, captures: [${i.captures.map(register).join(', ')}] }`,
      made(scope, i.dst) + movedOut(scope, i),
    ),
  currentClosure: (_, i) => `${register(i.dst)} = cl;`,
  tupleItem: (_, i) => `${register(i.dst)} = ${register(i.src)}.elements[${i.index}];`,
  structField: (_, i) => `${register(i.dst)} = ${register(i.src)}.fields[${i.field}];`,
  variantField: (_, i) => `${register(i.dst)} = ${register(i.src)}.fields[${i.field}];`,
  equal: (_, i) => `${register(i.dst)} = equal(${register(i.left)}, ${register(i.right)});`,
  not: (_, i) => `${register(i.dst)} = !${register(i.src)};`,
  order: (_, i) => {
    const operators = { less: '<', lessOrEqual: '<=', greater: '>', greaterOrEqual: '>=' };
    return `${register(i.dst)} = ${register(i.comparison)} ${operators[i.relation]} 0n;`;
  },
  primitive: (_, i) =>
    `${register(i.dst)} = ${primitiveExpressions[i.op](i.operands.map(register))};`,
  newCell: (scope, i) => {
    const counted = lifetime(scope, i.dst) === 'counted';
    const shared = transientRegistersOf(scope.entry).includes(i.dst);
    const type = scope.entry.registers[i.dst]?.type;
    const dispose = type?.kind === 'named' ? disposeOf(scope.types, type.type) : undefined;
    const made_ = `${register(i.dst)} = cell(${register(i.value)}, ${counted}${dispose === undefined ? '' : `, ${dispose}`});${movedOut(scope, i)}`;
    return shared
      ? `${made_} shareTransient(${scope.index}, ${i.dst}, ${register(i.dst)});`
      : made_;
  },
  load: (scope, i) => {
    const borrowed = scope.entry.registers[i.dst]?.borrowed === true;
    return assigned(
      i.dst,
      `load(${rootOf(i.place)}, ${pathOf(i.place)})`,
      borrowed ? '' : held(scope, i.dst),
    );
  },
  store: (scope, i) => {
    const counted = lifetime(scope, i.value) === 'counted';
    const written = `${storeHelpers[i.place.root.kind]}(${register(i.place.root.register)}, ${pathOf(i.place)}, ${register(i.value)}, ${counted})`;
    const done = movedOut(scope, i);
    return i.place.root.kind === 'register'
      ? `${register(i.place.root.register)} = ${written};${done}`
      : `${written};${done}`;
  },
  reference: (_, i) => `${register(i.dst)} = reference(${rootOf(i.place)}, ${pathOf(i.place)});`,
  // A call sharing a transient shares it on too, so each call's `return` unshares its own.
  transient: (scope, i) =>
    `${register(i.dst)} = sharedTransient(${scope.index}, ${i.dst}); if (${register(i.dst)} !== undefined) { ${goTo(i.target)} }`,
  contextConstant: (scope, i) =>
    `${register(i.dst)} = contextConstant(${literal(i.name)}); if (${register(i.dst)} !== undefined) {${held(scope, i.dst)} ${goTo(i.target)} }`,
  makeContextConstant: (_, i) => `makeContextConstant(${literal(i.name)}, ${register(i.value)});`,
  jump: (_, i) => goTo(i.target),
  branch: (_, i) => `pc = ${register(i.condition)} ? ${i.whenTrue} : ${i.whenFalse}; continue;`,
  switch: (_, i) => {
    const target = `${literal(i.targets)}[${register(i.value)}.variant]`;
    // Without `otherwise`, the targets cover every variant (definition/instructions/control.ts).
    return i.otherwise === undefined
      ? `pc = ${target}; if (pc === undefined) { throw unreachableHere(); } continue;`
      : `pc = ${target} ?? ${i.otherwise}; continue;`;
  },
  return: (scope, i) => {
    const counted = i.releasing.filter((each) => lifetime(scope, each) === 'counted').map(register);
    const value = register(i.value);
    const released = (also: readonly string[]) =>
      counted.length + also.length === 0 ? '' : `letGo(${[...counted, ...also].join(', ')}); `;
    const returned = `${released([])}${transientEnds(scope)}return ${value};`;
    if (!scope.onFrames) {
      return returned;
    }
    // A call stopping as it is disposed returns into no future: its value goes with the exit's.
    const stopping = `${released(lifetime(scope, i.value) === 'counted' ? [value] : [])}${transientEnds(scope)}return STOPPED;`;
    return `if (frame.stopping) { ${stopping} } ${returned}`;
  },
  unreachable: () => 'throw unreachableHere();',
  call: (scope, i) => {
    const passed = argumentsOf(i);
    const called =
      i.callee.kind === 'function'
        ? callExpression(scope, i.callee.function, passed)
        : closureCall(register(i.callee.register), i.arguments.length, passed);
    return `${register(i.dst)} = ${called};`;
  },
  currentCall: (scope, i) =>
    `${register(i.dst)} = ${startsExecution(scope.entry) ? 'frame.execution' : 'currentExecution()'};`,
  given: (_, i) => `if (${register(i.parameter)} !== undefined) { ${goTo(i.target)} }`,
  rebound: (scope, i) => {
    const passed = i.arguments.map(register).join(', ');
    // The register holds an answer only where a bound function gives one, never the marker of none.
    return `if (!started) { const answer = rebound(${scope.index}, [${passed}]); if (answer !== NOT_REBOUND) { ${register(i.dst)} = answer; ${goTo(i.landing)} } }`;
  },
  park: (scope, i) => {
    const saved = scope.entry.registers.map((_, index) => register(index)).join(', ');
    return `if (frame.stopping) { ${goTo(i.stop)} } frame.parkedAt = ${scope.entry.instructions.indexOf(i)}; frame.registers = [${saved}]; return PARKED;`;
  },
  stopped: () => 'return STOPPED;',
  letGo: (scope, i) => {
    const counted = i.registers.filter((each) => lifetime(scope, each) === 'counted');
    const released = counted.length === 0 ? '' : `letGo(${counted.map(register).join(', ')}); `;
    return released + i.registers.map((each) => `${register(each)} = undefined;`).join(' ');
  },
};

/** Before a `return`: the transients this call shared stop being shared with calls nested later. */
function transientEnds(scope: EntryScope): string {
  return transientRegistersOf(scope.entry)
    .map((each) => `unshareTransient(${scope.index}, ${each}, ${register(each)}); `)
    .join('');
}

/**
 * The case a frame parked at `park` resumes at: one of its own past every instruction's (entry.ts),
 * which takes the decision, then falls into the instruction after the `park`.
 */
export function parkResumeOf(scope: EntryScope, park: InstructionOf<'park'>): number {
  return resumeCasesFrom(scope.entry) + scope.entry.instructions.indexOf(park);
}

/** Where the resume cases of `entry`'s parks start, each at its park's label past it. */
export function resumeCasesFrom(entry: CodeFunction): number {
  return entry.instructions.length;
}

/** `instruction` of the entry `scope` emits, as a line. */
export function emitInstruction(scope: EntryScope, instruction: Instruction): string {
  return handlerOf(emitters, instruction)(scope, instruction);
}

/** The line a parked frame resumes at, which takes the position its wait was decided for. */
export function resumed(park: InstructionOf<'park'>): string {
  return `${register(park.dst)} = frame.decision; frame.decision = undefined; if (${register(park.dst)} === STOP) { ${goTo(park.stop)} }`;
}
