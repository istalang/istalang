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
 * - **Falling through is no jump:** a jump to the next instruction, at the end of an instruction's
 *   line, is left out, so only the positions lines go to through `pc` are cases (`goTo` records
 *   them as it writes them).
 */

import {
  type Instruction,
  type InstructionOf,
  operandsOf,
} from '../definition/instructions/instruction.ts';
import type { Place } from '../definition/instructions/places.ts';
import type { Register } from '../definition/operands.ts';
import type { SlotRead } from '../definition/tables/dictionaries.ts';
import {
  type Building,
  builtTypeOf,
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
import { callLine } from './calls.ts';
import { closureLiteral, slotRead } from './dictionaries.ts';
import { constantExpression, literal, register } from './literal.ts';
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
  /** The positions control goes to through `pc`, each recorded as a line going there is emitted. */
  readonly targets: Set<number>;
}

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

/**
 * Goes on at `target`, through `pc`; ending the line of the instruction before `next`, nothing where
 * `target` is `next`, which control falls into.
 */
function goTo(scope: EntryScope, target: number, next?: number): string {
  if (target === next) {
    return '';
  }
  scope.targets.add(target);
  return `pc = ${target}; continue;`;
}

/** `then` where `condition` holds; nothing where `then` is nothing. */
function when(condition: string, then: string): string {
  return then.trim() === '' ? '' : `if (${condition}) { ${then.trim()} }`;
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
 * Empties each of `registers` holding a counted value, as it is let go of or moved out, so a panic
 * unwinding lets go of none twice (`countedRegisters`); any other holds nothing to let go of.
 */
function emptied(scope: EntryScope, registers: readonly Register[]): string {
  return registers
    .filter((each) => lifetime(scope, each) === 'counted')
    .map((each) => ` ${register(each)} = undefined;`)
    .join('');
}

/** Empties each register `instruction` moves out of (`operandsOf`) but writes again. */
function movedOut(scope: EntryScope, instruction: Instruction): string {
  const { moved, written } = operandsOf(instruction);
  return emptied(
    scope,
    moved.filter((each) => !written.includes(each)),
  );
}

/** `dst = expression`, then what its holding takes. */
function assigned(dst: Register, expression: string, keep: string): string {
  return `${register(dst)} = ${expression};${keep}`;
}

/** A place's path as the runtime walks it: each step's property and position. */
function pathOf(place: Place): string {
  const steps = place.path.map((step) =>
    step.kind === 'tuple' ? `['elements', ${step.index}]` : `['fields', ${fieldOf(step.field)}]`,
  );
  return `[${steps.join(', ')}]`;
}

/** A field's position, or the slot's it is read from where instances or passes differ in it. */
function fieldOf(field: number | SlotRead): string {
  return typeof field === 'number' ? String(field) : slotRead(field);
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

/**
 * The type entry a value built in `dst` is: the one its slot reads where the entry is shared, else
 * the one `dst`'s type names (validation holds it to a struct or an enum).
 */
function builtType(scope: EntryScope, built: Building): string {
  const type = builtTypeOf(scope.entry, built);
  if (type === undefined) {
    return unreachable(`Register ${String(built.dst)} names no entry.`);
  }
  return typeof type === 'number' ? String(type) : slotRead(type);
}

/** The registers `values` as an array's elements. */
function listed(values: readonly string[]): string {
  return `[${values.join(', ')}]`;
}

/** A new variant `variant` of the enum entry `type`, holding `fields`. */
function variantOf(type: string, variant: string, fields: readonly Register[]): string {
  return `variant(${type}, ${variant}, ${listed(fields.map(register))})`;
}

/** Each kind's line, of the instruction at `at`. */
const emitters: Handlers<EntryScope, Instruction, [at: number], string> = {
  constant: (scope, i) =>
    assigned(
      i.dst,
      typeof i.constant === 'number'
        ? constantExpression(scope.constants, i.constant)
        : slotRead(i.constant),
      '',
    ),
  move: (scope, i) => assigned(i.dst, register(i.src), movedOut(scope, i)),
  copy: (scope, i) => assigned(i.dst, register(i.src), held(scope, i.dst)),
  tuple: (scope, i) =>
    assigned(
      i.dst,
      `tuple(${listed(i.elements.map(register))})`,
      made(scope, i.dst) + movedOut(scope, i),
    ),
  struct: (scope, i) =>
    assigned(
      i.dst,
      `struct(${builtType(scope, i)}, ${listed(i.fields.map(register))})`,
      made(scope, i.dst) + movedOut(scope, i),
    ),
  // Its fields are stored one by one (definition/instructions/data.ts).
  blankStruct: (scope, i) =>
    assigned(i.dst, `struct(${builtType(scope, i)}, [])`, made(scope, i.dst)),
  variant: (scope, i) =>
    assigned(
      i.dst,
      variantOf(
        builtType(scope, i),
        typeof i.variant === 'number' ? String(i.variant) : slotRead(i.variant),
        i.fields,
      ),
      made(scope, i.dst) + movedOut(scope, i),
    ),
  intoUnion: (scope, i) => {
    const { placement } = i;
    switch (placement.kind) {
      case 'itself':
        return assigned(i.dst, register(i.src), movedOut(scope, i));
      case 'member':
        return assigned(
          i.dst,
          variantOf(builtType(scope, i), String(placement.variant), [i.src]),
          made(scope, i.dst) + movedOut(scope, i),
        );
      default: {
        // A union's variants, or a slot's placement, which only the run tells apart.
        const placed = placement.kind === 'slot' ? slotRead(placement) : literal(placement);
        const counted = lifetime(scope, i.dst) === 'counted';
        return assigned(
          i.dst,
          `intoUnion(${register(i.src)}, ${placed}, ${builtType(scope, i)}, ${counted})`,
          movedOut(scope, i),
        );
      }
    }
  },
  literalOf: (_, i) => `${register(i.dst)} = literalOf(${register(i.src)});`,
  array: (scope, i) => {
    const counted = lifetime(scope, i.dst) === 'counted';
    const items = i.elements.map((element) =>
      element.spread ? `...items(${register(element.value)}, ${counted})` : register(element.value),
    );
    return assigned(i.dst, `array(${listed(items)})`, made(scope, i.dst) + movedOut(scope, i));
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
      closureLiteral(i.instance, i.captures.map(register).join(', ')),
      made(scope, i.dst) + movedOut(scope, i),
    ),
  currentClosure: (_, i) => `${register(i.dst)} = cl;`,
  tupleItem: (_, i) => `${register(i.dst)} = ${register(i.src)}.elements[${i.index}];`,
  structField: (_, i) => `${register(i.dst)} = ${register(i.src)}.fields[${fieldOf(i.field)}];`,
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
    const dispose = disposing(scope, i);
    const made_ = `${register(i.dst)} = cell(${register(i.value)}, ${counted}${dispose});${movedOut(scope, i)}`;
    return shared
      ? `${made_} shareTransient(${transient(scope, i.dst)}, ${register(i.dst)});`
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
  transient: (scope, i, at) =>
    `${register(i.dst)} = sharedTransient(${transient(scope, i.dst)}); ${when(`${register(i.dst)} !== undefined`, goTo(scope, i.target, at + 1))}`,
  contextConstant: (scope, i, at) =>
    `${register(i.dst)} = contextConstant(${literal(i.name)}); ${when(`${register(i.dst)} !== undefined`, `${held(scope, i.dst)} ${goTo(scope, i.target, at + 1)}`)}`,
  makeContextConstant: (_, i) => `makeContextConstant(${literal(i.name)}, ${register(i.value)});`,
  jump: (scope, i, at) => goTo(scope, i.target, at + 1),
  branch: (scope, i, at) => {
    const condition = register(i.condition);
    const next = at + 1;
    if (i.whenTrue === next || i.whenFalse === next) {
      const [falling, going] =
        i.whenTrue === next ? [i.whenFalse, `!${condition}`] : [i.whenTrue, condition];
      return when(going, goTo(scope, falling, next));
    }
    scope.targets.add(i.whenTrue).add(i.whenFalse);
    return `pc = ${condition} ? ${i.whenTrue} : ${i.whenFalse}; continue;`;
  },
  switch: (scope, i) => {
    for (const each of [...i.targets, ...(i.otherwise === undefined ? [] : [i.otherwise])]) {
      scope.targets.add(each);
    }
    const variant = `${register(i.value)}.variant`;
    const position = i.order === undefined ? variant : `${slotRead(i.order)}[${variant}]`;
    const target = `${literal(i.targets)}[${position}]`;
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
  call: (scope, i) => callLine(scope.functions, i),
  currentCall: (scope, i) =>
    `${register(i.dst)} = ${startsExecution(scope.entry) ? 'frame.execution' : 'currentExecution()'};`,
  given: (scope, i, at) =>
    when(`${register(i.parameter)} !== undefined`, goTo(scope, i.target, at + 1)),
  rebound: (scope, i, at) => {
    const passed = i.arguments.map(register).join(', ');
    // The register holds an answer only where a bound function gives one, never the marker of none.
    const result = literal(scope.entry.registers[i.dst]?.type);
    return `if (!started) { const answer = rebound(${scope.index}, [${passed}], ${result}); if (answer !== NOT_REBOUND) { ${register(i.dst)} = answer; ${goTo(scope, i.landing, at + 1)} } }`;
  },
  // A stop goes on past the line, so it never falls through.
  park: (scope, i, at) => {
    const saved = scope.entry.registers.map((_, index) => register(index)).join(', ');
    return `if (frame.stopping) { ${goTo(scope, i.stop)} } frame.parkedAt = ${at}; frame.registers = [${saved}]; return PARKED;`;
  },
  stopped: () => 'return STOPPED;',
  letGo: (scope, i) => {
    const counted = i.registers.filter((each) => lifetime(scope, each) === 'counted');
    return counted.length === 0
      ? ''
      : `letGo(${counted.map(register).join(', ')});${emptied(scope, counted)}`;
  },
};

/**
 * The transient in `dst` of the running instance, by its entry, its dictionary, where the entry is
 * shared, and its register: each instance of a shared entry has its own.
 */
function transient(scope: EntryScope, dst: Register): string {
  return `${scope.index}, cl?.dictionary, ${dst}`;
}

/**
 * What `newCell` passes to dispose of its cell: the type entry whose declared `dispose` it runs,
 * the slot's where the entry is shared; nothing for a type with none.
 */
function disposing(scope: EntryScope, i: InstructionOf<'newCell'>): string {
  const type = builtTypeOf(scope.entry, i);
  if (type === undefined) {
    return '';
  }
  if (typeof type !== 'number') {
    return `, ${slotRead(type)}`;
  }
  return disposeOf(scope.types, type) === undefined ? '' : `, ${String(type)}`;
}

/** Before a `return`: the transients this call shared stop being shared with calls nested later. */
function transientEnds(scope: EntryScope): string {
  return transientRegistersOf(scope.entry)
    .map((each) => `unshareTransient(${transient(scope, each)}, ${register(each)}); `)
    .join('');
}

/**
 * The case a frame parked at `park` resumes at: one of its own past every instruction's (entry.ts),
 * which takes the decision, then falls into the instruction after the `park`.
 */
export function parkResumeOf(entry: CodeFunction, at: number): number {
  return resumeCasesFrom(entry) + at;
}

/** Where the resume cases of `entry`'s parks start, each at its park's label past it. */
export function resumeCasesFrom(entry: CodeFunction): number {
  return entry.instructions.length;
}

/** `instruction`, at `at` of the entry `scope` emits, as a line. */
export function emitInstruction(scope: EntryScope, instruction: Instruction, at: number): string {
  return handlerOf(emitters, instruction)(scope, instruction, at);
}

/**
 * The line a frame parked at `park`, at `at`, resumes at, which takes the position its wait was
 * decided for, then falls into the instruction after the `park`.
 */
export function resumed(scope: EntryScope, park: InstructionOf<'park'>, at: number): string {
  const decision = register(park.dst);
  return `${decision} = frame.decision; frame.decision = undefined; ${when(`${decision} === STOP`, goTo(scope, park.stop, at + 1))}`;
}
