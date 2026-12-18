/**
 * What lowering knows of a program's interface (proposal 26 §7; definition/formats/interface.ts),
 * in two calls, each returning all it finds:
 *
 * - **Before the starts are listed**, the constants a build exports, walked for their JSON
 *   (constant-export.ts), with the functions they name, which the build lists as starts.
 * - **After lowering**, the signatures of the starts listed and of the host externs the module
 *   holds, each type as keys spell it, structured, with the JSON Schema of its JSON the way it
 *   crosses: what the program reads (a start's parameters, an extern's result) as its codecs read
 *   it, what it writes (a start's result, an extern's parameters) as they write it; and the schemas
 *   of the named types those mention, in each direction. A held extern's annotations are walked too;
 *   a function in one must be a start listed, since nothing lists one for an annotation.
 *
 * A location is `<module>:<line>:<column>`, one-based, as a trace writes one.
 */

import type {
  InterfaceExtern,
  InterfaceStart,
  ProgramInterface,
} from '../../../../../definition/formats/interface.ts';
import type { KeyType } from '../../../../../definition/keys/extern-key.ts';
import { unreachable } from '../../../../../foundation/structures/unreachable.ts';
import { lineMapOf } from '../../../../../foundation/text/line-map.ts';
import { locationText } from '../../../../../foundation/text/locations.ts';
import type { CheckedAnnotation } from '../../../../checker/surface/declared/checked-annotation.ts';
import {
  constantPlace,
  functionPlace,
} from '../../../../checker/surface/declared/checked-annotation.ts';
import { lambdaRunBy } from '../../../../checker/surface/declared/constant-form.ts';
import { isHostExtern } from '../../../../checker/surface/declared/host-externs.ts';
import type { JsonDirection } from '../../../../checker/surface/declared/json-form.ts';
import { namesDeclaration, qualifiedNameOf } from '../../../../checker/surface/qualified-names.ts';
import { awaitedOf } from '../../../../checker/types/type/functions/futures.ts';
import type { Type } from '../../../../checker/types/type/index.ts';
import type { ModuleId } from '../../../../program/module-ids.ts';
import { ownItems, programModule } from '../../../../program/modules.ts';
import type { FunctionDeclaration } from '../../../../syntax/declarations/functions.ts';
import type {
  ConstantDeclaration,
  ExternConstantDeclaration,
} from '../../../../syntax/declarations/index.ts';
import { writtenPart } from '../../../../syntax/expressions/literals/written-parts.ts';
import { type AnchoredSpan, spanIn } from '../../../../syntax/tree/positions.ts';
import type { Lowering } from '../../../context.ts';
import { type StartTarget, startDeclarationOf } from '../../../tables/entries.ts';
import { keyOf, keyType } from '../../../tables/keys/extern-keys.ts';
import { type Startable, startableOf } from '../starts/starts.ts';
import { type ExportedJson, type ExportProblem, exportedValue } from './constant-export.ts';
import { type JsonSchema, JsonSchemas } from './json-schemas.ts';

/** A value walked for its JSON (an exported constant's, an annotation's), of its static type. */
interface WalkedValue {
  readonly type: Type;
  readonly json: ExportedJson;
}

/** A type as keys spell it, with the schema of its JSON one way. */
interface TypedJson {
  readonly type: KeyType;
  readonly schema: JsonSchema;
}

/** A value walked for its JSON, its type as keys spell it, with the schema of its JSON as written. */
export interface DescribedValue extends TypedJson {
  readonly json: ExportedJson;
}

/** A host extern, described but for its annotations' JSON, which the build fills. */
interface DescribedExtern extends Omit<InterfaceExtern, 'annotations'> {
  readonly annotations: readonly DescribedValue[];
}

/**
 * A constant the build exports, its value and its annotations' as `Value` has them, and the type
 * of each part an `any` type holds as `Held` has it.
 */
interface ExportedConstant<Value, Held> {
  readonly key: string;
  readonly declaration: ConstantDeclaration;
  readonly value: Value;
  readonly annotations: readonly Value[];
  /** Where each JSON pointer into its value is written. */
  readonly locations: Readonly<Record<string, string>>;
  /** The type each part an `any` type holds is a value of, by its JSON pointer. */
  readonly held: Readonly<Record<string, Held>>;
}

/** A part of an exported value the export can't write, at its location. */
export interface DescribedProblem {
  readonly location: string;
  readonly message: string;
}

/** The constants a build exports, walked before its starts are listed. */
export interface ExportedConstants {
  readonly constants: readonly ExportedConstant<WalkedValue, Type>[];
  /** The functions they name, each a start to list. */
  readonly functions: readonly StartTarget[];
  readonly problems: readonly DescribedProblem[];
  /** Those of the names naming none. */
  readonly unnamed: readonly string[];
}

/** What lowering describes of a program's interface. */
export interface DescribedInterface {
  /**
   * Where the build's program writing the leaves stands, for its traces: the first constant
   * exported, else the first held extern annotated; none when nothing is exported.
   */
  readonly anchor:
    | ConstantDeclaration
    | FunctionDeclaration
    | ExternConstantDeclaration
    | undefined;
  readonly starts: readonly InterfaceStart[];
  readonly externs: readonly DescribedExtern[];
  readonly constants: readonly ExportedConstant<DescribedValue, TypedJson>[];
  readonly types: ProgramInterface['types'];
  readonly problems: readonly DescribedProblem[];
}

/**
 * The top-level constants of the program's own modules `names` names, as a person names one, by
 * its qualified name or its name alone, each walked for its JSON with its annotations.
 */
export function exportedConstants(lowering: Lowering, names: readonly string[]): ExportedConstants {
  const { checker } = lowering;
  const named = (name: string) => (item: ConstantDeclaration) =>
    namesDeclaration(checker, name, item);
  const declared = ownItems(checker.program).flatMap((item) =>
    item.kind === 'VariableDeclaration' ? [item] : [],
  );
  const found = declared.filter((item) => names.some((name) => named(name)(item)));
  const walked = found.map((declaration) => exportedConstant(lowering, declaration));
  return {
    constants: walked.map(({ constant }) => constant),
    functions: walked.flatMap(({ functions }) => functions),
    problems: walked.flatMap(({ problems }) => problems),
    unnamed: names.filter((name) => !declared.some(named(name))),
  };
}

/** `declaration` walked for its JSON, with its annotations. */
function exportedConstant(lowering: Lowering, declaration: ConstantDeclaration) {
  const { checker, tables } = lowering;
  const module = checker.moduleOf(declaration);
  const locate = (path: Parameters<typeof writtenPart>[1]) =>
    locationIn(lowering, module, writtenPart(declaration.initializer, path).span);
  const { form, type } = tables.declared.writtenConstantOf(declaration) ?? {};
  if (form === undefined || type === undefined) {
    // A constant compile time can't compute fails the check (5026) before lowering describes it.
    return unreachable('A constant a build exports has the value compile time computed.');
  }
  const value = exportedValue(lowering, { form, type, own: declaration });
  const annotated = annotationsOf(
    lowering,
    module,
    checker.annotations.of(module, declaration, constantPlace(declaration)),
  );
  return {
    constant: {
      key: qualifiedNameOf(checker, declaration),
      declaration,
      value: { type, json: value.json },
      annotations: annotated.annotations,
      locations: Object.fromEntries(
        value.parts.map(({ pointer, path }) => [pointer, locate(path)]),
      ),
      held: value.held,
    } satisfies ExportedConstant<WalkedValue, Type>,
    functions: [...value.functions, ...annotated.functions],
    problems: [...located(value.problems, locate), ...annotated.problems],
  };
}

/**
 * What the build tells a host of the starts `listed` and of the host externs whose keys `held`
 * holds, with the constants exported, and every problem met.
 */
export function describedInterface(
  lowering: Lowering,
  {
    listed,
    held,
    exported,
  }: {
    readonly listed: readonly Startable[];
    readonly held: ReadonlySet<string>;
    readonly exported: ExportedConstants;
  },
): DescribedInterface {
  const { checker } = lowering;
  const schemas = {
    read: new JsonSchemas(checker, 'read'),
    write: new JsonSchemas(checker, 'write'),
  } satisfies Record<JsonDirection, JsonSchemas>;
  const typed: Typed = (type, direction) => ({
    type: keyType(checker, type),
    schema: schemas[direction].schemaOf(type),
  });
  const described = describedBy(typed);
  const constants = exported.constants.map((constant) => ({
    ...constant,
    value: described(constant.value),
    annotations: constant.annotations.map(described),
    held: Object.fromEntries(
      Object.entries(constant.held).map(([pointer, type]) => [pointer, typed(type, 'write')]),
    ),
  }));
  const starts = listed.map((startable) => describedStart(lowering, startable, typed));
  const externs = ownItems(lowering.checker.program)
    .flatMap((item) => hostExternOf(lowering, item, typed))
    .filter(({ extern }) => held.has(extern.key));
  const listedKeys = new Set(listed.map(({ key }) => key));
  const unlisted = externs.flatMap(({ extern, functions }) =>
    functions.flatMap((target) => {
      const key = startableOf(lowering, target)?.key;
      return key !== undefined && listedKeys.has(key)
        ? []
        : [
            {
              location: extern.location,
              message: `a function in this extern's annotations is no start of this build`,
            },
          ];
    }),
  );
  const annotated = externs.find(({ extern }) => extern.annotations.length > 0);
  return {
    anchor: exported.constants[0]?.declaration ?? annotated?.item,
    starts,
    externs: externs.map(({ extern }) => extern),
    constants,
    // Read last: every schema above has written its named types.
    types: { read: schemas.read.types, write: schemas.write.types },
    problems: [...exported.problems, ...externs.flatMap(({ problems }) => problems), ...unlisted],
  };
}

/** A type crossing in `direction`, structured, with its schema that way. */
type Typed = (type: Type, direction: JsonDirection) => TypedJson;

/** A walked value described as it is written, by `typed`. */
function describedBy(typed: Typed): (walked: WalkedValue) => DescribedValue {
  return ({ type, json }) => ({ ...typed(type, 'write'), json });
}

function describedStart(lowering: Lowering, startable: Startable, typed: Typed): InterfaceStart {
  const declaration = startDeclarationOf(startable.target);
  const names = parameterNamesOf(startedParameters(startable.target));
  return {
    key: startable.key,
    mark: startable.mark ?? null,
    async: startable.awaits,
    parameters: startable.parameters.map((type, index) => ({
      name: names[index] ?? `_${index}`,
      ...typed(type, 'read'),
    })),
    result: typed(startable.outcome, 'write'),
    location: declarationLocation(lowering, declaration),
  };
}

/** Every exported value's JSON of `described`: each constant's and its annotations', each extern's annotations'. */
export function exportedJsonsOf(described: DescribedInterface): readonly ExportedJson[] {
  return [
    ...described.constants.flatMap(({ value, annotations }) => [
      value.json,
      ...annotations.map((each) => each.json),
    ]),
    ...described.externs.flatMap(({ annotations }) => annotations.map((each) => each.json)),
  ];
}

/** `item` described as a host extern, with what its annotations name and meet; none otherwise. */
function hostExternOf(lowering: Lowering, item: ReturnType<typeof ownItems>[number], typed: Typed) {
  const { checker, tables } = lowering;
  const isExtern =
    (item.kind === 'FunctionDeclaration' || item.kind === 'ExternConstantDeclaration') &&
    isHostExtern(checker, item);
  if (!isExtern) {
    return [];
  }
  const module = checker.moduleOf(item);
  const place = item.kind === 'FunctionDeclaration' ? functionPlace(item) : constantPlace(item);
  const annotated = annotationsOf(lowering, module, checker.annotations.of(module, item, place));
  const common = {
    module,
    annotations: annotated.annotations.map(describedBy(typed)),
    location: declarationLocation(lowering, item),
  };
  const extern: DescribedExtern =
    item.kind === 'FunctionDeclaration'
      ? { ...common, ...externFunction(lowering, item, typed) }
      : {
          ...common,
          key: qualifiedNameOf(checker, item),
          kind: 'constant',
          mark: null,
          async: false,
          parameters: [],
          result: typed(tables.declared.writtenTypeOf(item), 'read'),
        };
  return [{ item, extern, functions: annotated.functions, problems: annotated.problems }];
}

/** An extern function's key and signature. */
function externFunction(lowering: Lowering, declaration: FunctionDeclaration, typed: Typed) {
  const { checker, tables } = lowering;
  const { parameters, result } = tables.declared.writtenSignatureOf(declaration);
  const awaited = awaitedOf(checker, result);
  const names = parameterNamesOf(declaration.parameters);
  return {
    key: keyOf(checker, declaration, parameters),
    kind: 'fn' as const,
    mark: declaration.qualifiers.kind ?? null,
    async: awaited !== undefined,
    parameters: parameters.map(({ type }, index) => ({
      name: names[index] ?? `_${index}`,
      ...typed(type, 'write'),
    })),
    result: typed(awaited?.value ?? result, 'read'),
  };
}

/** `annotations`, each walked for its JSON, with what they name and meet. */
function annotationsOf(
  lowering: Lowering,
  module: ModuleId,
  annotations: readonly CheckedAnnotation[],
) {
  const walked = annotations.map(({ node, type, form }) => ({
    node,
    type,
    value: exportedValue(lowering, { form, type, own: undefined }),
  }));
  return {
    annotations: walked.map(({ type, value }): WalkedValue => ({ type, json: value.json })),
    functions: walked.flatMap(({ value }) => value.functions),
    problems: walked.flatMap(({ node, value }) =>
      located(value.problems, () => locationIn(lowering, module, node.span)),
    ),
  };
}

/** `problems`, each at the location `locate` gives its path. */
function located(
  problems: readonly ExportProblem[],
  locate: (path: ExportProblem['path']) => string,
): readonly DescribedProblem[] {
  return problems.map(({ path, message }) => ({ location: locate(path), message }));
}

/** Where `declaration` is named. */
export function declarationLocation(
  lowering: Lowering,
  declaration: FunctionDeclaration | ConstantDeclaration | ExternConstantDeclaration,
): string {
  return locationIn(
    lowering,
    lowering.checker.moduleOf(declaration),
    declaration.kind === 'VariableDeclaration' ? declaration.span : declaration.name.span,
  );
}

/** `<module>:<line>:<column>` of where `at` starts in `module`. */
function locationIn(lowering: Lowering, module: ModuleId, at: AnchoredSpan): string {
  const { tree } = programModule(lowering.checker.program, module);
  return locationText(module, lineMapOf(tree.source).positionAt(spanIn(tree, at).start));
}

/** What `target` takes, as its declaration or the lambda its constant holds writes it. */
function startedParameters(target: StartTarget): FunctionDeclaration['parameters'] {
  return target.kind === 'instance'
    ? target.instance.declaration.parameters
    : (lambdaRunBy(target.form)?.lambda.parameters ?? []);
}

/** The names `parameters` write, none for a parameter written as a pattern. */
function parameterNamesOf(
  parameters: FunctionDeclaration['parameters'],
): readonly (string | undefined)[] {
  return parameters.map((parameter) =>
    parameter.kind === 'Parameter' ? parameter.name?.text : undefined,
  );
}
