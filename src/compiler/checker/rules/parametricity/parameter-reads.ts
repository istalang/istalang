/**
 * Parametricity (§8.1): what a generic function's code reads of each of its type parameters
 * (surface/parameter-reads.ts); one it reads nowhere is opaque, passed on and never asked which
 * type it is, so one instance per representation of its argument runs every instantiation alike
 * (lowering/tables/instances/stencils.ts). Lowering writes a body from its flows alone
 * (surface/flow/flow-ir.ts), and closes the calls its code reaches (rules/reach/index.ts), so those
 * two are what is read. Conservative: a parameter is read wherever a type could tell, which costs
 * an instance, never a wrong one.
 *
 * - Its condition reads it where witnesses or kinds are per type (type-reads.ts).
 * - An extern's natives read every one, unless it is `@_Parametric`: its native reads none.
 * - A function a test mocks has every one read: a mock replaces one entry (§18).
 * - Its signature and the flows of its code (its body's, its defaults', its closures') read it
 *   where a type naming it is laid out by it, or an operation takes values apart by it
 *   (flow-reads.ts).
 * - Every call its code reaches (rules/reach/index.ts: written, made by the language, a wait's, a
 *   type's `dispose`) reads it where it instantiates a requirement through it, or gives it in a
 *   type read by its layout, or to a callee parameter read.
 * - A call giving it to a callee is listed as an edge (`callee`) without asking the callee. The
 *   verdict (`opaque`) asks callees only of a parameter nothing else reads, in the order its calls
 *   are reached, up to the first reading it: every answer asked is an edge of the call graph, and
 *   each cycle is answered conservatively. A call of the function itself giving each parameter
 *   itself reads nothing new; any other cycle answers its table's stand-in, every parameter read.
 */

import { wellKnown } from '../../../../foundation/language/well-known/index.ts';
import {
  sameEntries,
  sameItems,
  sameProperties,
} from '../../../../foundation/structures/equality.ts';
import { memo } from '../../../../foundation/structures/memo/index.ts';
import { type TypeBinder, typeParametersOf } from '../../../syntax/declarations/binders.ts';
import type { FunctionDeclaration } from '../../../syntax/declarations/functions.ts';
import type { NodeOf } from '../../../syntax/tree/node.ts';
import type { CheckerContext } from '../../contexts/context.ts';
import type { FlowChecker } from '../../surface/body/checked-body.ts';
import { instantiatingTypesOf, type ReachedCall } from '../../surface/calls/call-walks.ts';
import type { FlowFunction } from '../../surface/flow/flow-ir.ts';
import {
  isOpaque,
  type ParameterRead,
  type ParameterReading,
  type ParameterReads,
} from '../../surface/parameter-reads.ts';
import { mentions } from '../../types/parts/type-parts.ts';
import type { Type } from '../../types/type/index.ts';
import { codeFlowsOf } from '../flow/function-code.ts';
import { flowReads, type Reading } from './flow-reads.ts';
import { conditionReads, layoutParts } from './type-reads.ts';

type Reader = FlowChecker &
  Pick<
    CheckerContext,
    | 'annotations'
    | 'bodyOf'
    | 'defaultsOf'
    | 'disposalOf'
    | 'externHeldOf'
    | 'fieldsOf'
    | 'inputs'
    | 'json'
    | 'languageFunctions'
    | 'conditionOf'
    | 'moduleOf'
    | 'parametersOf'
    | 'reachedCalls'
    | 'resultOf'
    | 'sharedValueOf'
    | 'typeKeys'
    | 'typeRules'
    | 'variantsOf'
    | 'wellKnownEntity'
    | 'wellKnownType'
  >;

type ReadsOf = (callee: FunctionDeclaration) => ParameterReads;

/**
 * `parameterReadsOf` over `checker`'s entries: each function's answer an entry of its own, every
 * parameter read per instance for a function `mocked` gives, which a mock replaces at one instance.
 */
export function parameterReadsQuery(
  checker: Reader & Pick<CheckerContext, 'entries'>,
  mocked: CheckerContext['mockedFunctions'],
): CheckerContext['parameterReadsOf'] {
  const table = checker.entries.table({
    name: 'parameter reads',
    compute: (declaration: FunctionDeclaration) =>
      mocked().has(declaration)
        ? readEverywhere(declaration, 'perInstance')
        : parameterReadsOf(checker, declaration, query),
    equal: sameEntries(sameReading),
    cyclic: { standIn: (declaration) => readEverywhere(declaration, 'cycle') },
  });
  const query = (declaration: FunctionDeclaration): ParameterReads => table.get(declaration);
  return query;
}

/** Whether two readings of a parameter are alike: their reads, item by item, and their verdict. */
function sameReading(first: ParameterReading, second: ParameterReading): boolean {
  return first.opaque === second.opaque && sameItems(sameProperties)(first.reads, second.reads);
}

/** Every type parameter of `declaration` read as `kind`, at its name. */
function readEverywhere(
  declaration: FunctionDeclaration,
  kind: 'perInstance' | 'native' | 'cycle',
): ParameterReads {
  const reading: ParameterReading = { reads: [{ kind, at: declaration.name }], opaque: false };
  return new Map(typeParametersOf(declaration.typeParameters).map((each) => [each, reading]));
}

/** What `declaration`'s code reads of its type parameters; `readsOf` answers it of a callee. */
function parameterReadsOf(
  checker: Reader,
  declaration: FunctionDeclaration,
  readsOf: ReadsOf,
): ParameterReads {
  const own = typeParametersOf(declaration.typeParameters);
  if (own.length > 0 && declaration.isExtern && !isParametric(checker, declaration)) {
    return readEverywhere(declaration, 'native');
  }
  const code = declaration.isExtern ? undefined : new Code(checker, declaration);
  return new Map(
    own.map((parameter) => {
      const read = [...conditionReads(checker, own, parameter), ...(code?.reads(parameter) ?? [])];
      const opaque = read.length === 0 && (code?.callsOpaque(parameter, readsOf) ?? true);
      return [parameter, { reads: [...read, ...(code?.callReads(parameter) ?? [])], opaque }];
    }),
  );
}

/** Whether `declaration` is marked as a native reading none of its type arguments. */
function isParametric(checker: Reader, declaration: FunctionDeclaration): boolean {
  return checker.annotations.namedOn(declaration, wellKnown.parametric) !== undefined;
}

/**
 * How a call gives a parameter to one of its type arguments: not at all, or to the function
 * itself as that very parameter (`none`); in a type that reads it; or to a callee, at its type
 * parameter `given`, none where it declares none there.
 */
type Giving =
  | { readonly kind: 'none' }
  | { readonly kind: 'read'; readonly reads: readonly ParameterRead[] }
  | {
      readonly kind: 'callee';
      readonly callee: FunctionDeclaration;
      readonly position: number;
      readonly given: TypeBinder | undefined;
    };

/** What one function's code reads of its type parameters. */
class Code {
  readonly #checker: Reader;
  readonly #declaration: FunctionDeclaration;
  /** Read for every parameter, found once: the flows of the code and the calls it reaches. */
  #flows: readonly FlowFunction[] | undefined;
  #reached: readonly ReachedCall[] | undefined;
  /** The parts of each type its layout reads each parameter by: the code repeats its types. */
  readonly #layoutParts = new Map<TypeBinder, Map<Type, readonly Type[]>>();

  constructor(checker: Reader, declaration: FunctionDeclaration) {
    this.#checker = checker;
    this.#declaration = declaration;
  }

  /** What the signature and the flows of the code read of `parameter`. */
  reads(parameter: TypeBinder): readonly ParameterRead[] {
    const checker = this.#checker;
    const declaration = this.#declaration;
    const laidOut = (type: Type, at: NodeOf<string>) => this.#laidOut(type, parameter, at);
    const reading: Reading = { parameter, laidOut, mentions: (type) => mentions(type, parameter) };
    this.#flows ??= codeFlowsOf(checker, declaration);
    return [
      ...checker.parametersOf(declaration).flatMap(({ node, type }) => laidOut(type, node)),
      ...laidOut(checker.resultOf(declaration), declaration.returnType ?? declaration.name),
      ...this.#flows.flatMap((flow) => flowReads(reading, flow)),
    ];
  }

  /** What the calls the code reaches read of `parameter`, each callee given it an edge. */
  callReads(parameter: TypeBinder): readonly ParameterRead[] {
    return this.#calls().flatMap(({ site, call }) =>
      this.#givings({ site, call }, parameter).flatMap((giving): readonly ParameterRead[] => {
        switch (giving.kind) {
          case 'none':
            return [];
          case 'read':
            return giving.reads;
          case 'callee':
            return [{ kind: 'callee', at: site, callee: giving.callee, position: giving.position }];
          default: {
            const unhandled: never = giving;
            return unhandled;
          }
        }
      }),
    );
  }

  /**
   * Whether the calls the code reaches leave `parameter` opaque: none reads it, and the callees
   * given it, asked in order up to the first reading it (the banner), read it nowhere.
   */
  callsOpaque(parameter: TypeBinder, readsOf: ReadsOf): boolean {
    return this.#calls().every((reached) =>
      this.#givings(reached, parameter).every(
        (giving) =>
          giving.kind === 'none' ||
          (giving.kind === 'callee' &&
            giving.given !== undefined &&
            isOpaque(readsOf(giving.callee), giving.given)),
      ),
    );
  }

  /** The reads of `parameter` by the layout of `type`, at `at` (type-reads.ts). */
  #laidOut(type: Type, parameter: TypeBinder, at: NodeOf<string>): readonly ParameterRead[] {
    const parts = memo(
      memo(this.#layoutParts, parameter, () => new Map<Type, readonly Type[]>()),
      type,
      () => layoutParts(this.#checker, type, parameter),
    );
    return parts.map((part) => ({ kind: 'layout', at, type: part }));
  }

  #calls(): readonly ReachedCall[] {
    this.#reached ??= this.#checker.reachedCalls(this.#declaration);
    return this.#reached;
  }

  /**
   * How `call` gives `parameter`, type argument by type argument; a requirement call instantiated
   * through it reads it as one.
   */
  #givings({ site, call }: ReachedCall, parameter: TypeBinder): readonly Giving[] {
    if (call.kind === 'requirement') {
      return instantiatingTypesOf(call).some((type) => mentions(type, parameter))
        ? [{ kind: 'read', reads: [{ kind: 'requirement', at: site, call }] }]
        : [];
    }
    const calleeParameters = typeParametersOf(call.function.typeParameters);
    return call.typeArguments.map((argument, position): Giving => {
      if (!mentions(argument, parameter)) {
        return { kind: 'none' };
      }
      const laidOut = this.#laidOut(argument, parameter, site);
      if (laidOut.length > 0) {
        return { kind: 'read', reads: laidOut };
      }
      const given = calleeParameters[position];
      const itself =
        call.function === this.#declaration &&
        argument.kind === 'parameter' &&
        argument.declaration === given;
      return itself ? { kind: 'none' } : { kind: 'callee', callee: call.function, position, given };
    });
  }
}
