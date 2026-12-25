/**
 * The layers of src/ as allow-lists, the data .dependency-cruiser.mjs builds its rules from: which
 * layers each layer may import, the checker's folders lowest first, and what later phases may
 * import of the checker. A new layer, or a new checker surface file, is listed here.
 */

/**
 * Beneath every other layer: the language's fixed vocabulary and its `==` (`foundation/language/`),
 * and the generic structures every phase builds on (`foundation/structures/`: kind tables, memo,
 * scoped stacks). Both import nothing.
 */
export const beneathEveryLayer = ['foundation/structures', 'foundation/language'];

const syntaxDependencies = ['foundation/text', 'foundation/diagnostics', 'compiler/syntax'];

export const layers = {
  'foundation/structures': [],
  'foundation/language': [],
  'foundation/text': [],
  'foundation/diagnostics': ['foundation/text'],
  'compiler/syntax': ['foundation/text', 'foundation/diagnostics'],
  'compiler/scanner': syntaxDependencies,
  'compiler/parser': [...syntaxDependencies, 'compiler/scanner'],
  // A program names the runner of what its build runs (definition/run/side-programs.ts).
  'compiler/program': [...syntaxDependencies, 'compiler/parser', 'definition'],
  'compiler/binder': [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/syntax',
    'compiler/program',
  ],
  'compiler/checker': [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/syntax',
    'compiler/program',
    'compiler/binder',
    // Durable keys are spelled from normalized code, the formatter's canonical text of a node.
    'formatter',
  ],
  'compiler/lowering': [
    // A host's start names are text, whose type arguments lowering parses as it reads them.
    'compiler/parser',
    'foundation/text',
    'foundation/diagnostics',
    'compiler/syntax',
    'compiler/program',
    'compiler/binder',
    'compiler/checker',
    'definition',
    // A park's keys are positions in normalized code, the formatter's canonical text of a node.
    'formatter',
  ],
  'compiler/optimizer': ['definition'],
  'compiler/alias-rewrites': [
    'foundation/text',
    'compiler/checker',
    'compiler/program',
    'compiler/syntax',
  ],
  'compiler/module-diagnostics': [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/program',
    'compiler/binder',
    'compiler/checker',
  ],
  'compiler/compiled-by-use': [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/program',
    'compiler/checker',
    'compiler/lowering',
    'compiler/module-diagnostics',
  ],
  'compiler/compile': [
    'compiler/compiled-by-use',
    'compiler/module-diagnostics',
    'compiler/alias-rewrites',
    'foundation/text',
    'foundation/diagnostics',
    'compiler/syntax',
    'compiler/program',
    'compiler/binder',
    'compiler/checker',
    'compiler/lowering',
    'compiler/optimizer',
    'definition',
  ],
  stdlib: ['foundation/text', 'compiler/program', 'definition', 'runtime'],
  formatter: [...syntaxDependencies, 'compiler/parser'],
  // Pure: manifests arrive as data the compiler read (constant checks); I/O is the apps' and project's.
  packages: [...syntaxDependencies, 'compiler/program', 'formatter'],
  // A project's packages are read from its manifests, which are compiled to be read.
  project: [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/program',
    'compiler/compile',
    'stdlib',
    'packages',
    // A project names the runner of what its build runs (definition/run/side-programs.ts).
    'definition',
  ],
  'editor/language-service': [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/syntax',
    'compiler/parser',
    'compiler/program',
    'compiler/binder',
    'compiler/checker',
    'compiler/compile',
    'compiler/module-diagnostics',
    'compiler/alias-rewrites',
    'formatter',
  ],
  'editor/lsp': [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/syntax',
    'compiler/program',
    'editor/language-service',
    'formatter',
    'project',
    'stdlib',
  ],
  // What documents Istalang code reads the language as an editor does, over a project or the std.
  documentation: [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/syntax',
    'compiler/parser',
    'compiler/program',
    'compiler/binder',
    'compiler/checker',
    'compiler/compile',
    'editor/language-service',
    'formatter',
    'project',
    'stdlib',
    // An example is checked as a build checks it, so its entry names the runner of what a build
    // runs (runtime/host/side-program.ts), as the CLI's does.
    'definition',
    'runtime',
  ],
  cli: [
    'foundation/text',
    'foundation/diagnostics',
    'compiler/program',
    'compiler/compile',
    'codegen',
    'stdlib',
    'definition',
    'runtime',
    'formatter',
    'project',
    'packages',
    'editor/lsp',
  ],
  // The VS Code client, bundled on its own into the extension (.vscode/extensions/ista): of the
  // server it shares only the protocol's request, so no server code reaches the bundle.
  'editor/vscode-client': ['editor/lsp/client-protocol'],
  definition: ['foundation/text'],
  // The one run executes the code codegen emits from a Definition.
  runtime: ['definition', 'foundation/text', 'codegen'],
  // The runtime library of a built program: the run, over the code built with it.
  live: ['foundation/text', 'definition', 'runtime', 'stdlib'],
  // A host's loop around the runtime, which a browser runs too: no Node built-in.
  hosting: ['definition', 'runtime', 'stdlib'],
  codegen: ['definition'],
};

/**
 * The type model's sublayers, lowest first (docs/arch/architecture.md, Layers): representation, then
 * identity, printing and the marks of code, then the algebra (types as sets of values), then
 * construction and resolving written types, the properties of types, and conversion.
 */
export const typeModelLayers = [
  'types/type',
  'types/identity',
  'types/conditions/reading', // what a condition guarantees, which the algebra reads of a bound
  'types/text', // printing; it and marks/ import neither the other
  'types/marks',
  'types/algebra',
  'types/parts',
  'types/conditions', // the one record every bound resolves to
  'types/written',
  'types/variance',
  'types/properties',
  'types/fitting',
];

/**
 * The checker's folders, lowest first: each may import the folders before it, never one after, and
 * a folder not listed may import none. Its contracts (its entry, contexts/, and surface/ with the
 * models later phases read) may be imported by any folder, so they import no folder above the type
 * model, or every folder would reach every other through them; the modules wiring a body and a
 * program together are no contracts.
 * A layer may sit inside another's folder (`types/inference`): it is a layer of its own, and the
 * outer layer is the rest of the folder.
 * Type-only imports count, as the swc parser reports them: a cycle of types is a cycle of knowledge.
 */
export const checkerLayers = [
  'diagnostics',
  ...typeModelLayers,
  'types/inference',
  'types/traits',
  'resolution', // what a call or a name may mean, choosing among overloads, conformance
  'resolution/calls', // a call in a body: its arguments checked, the places it changes
  'rules/flow', // the order a body's code runs in, which flow rules follow
  'rules',
  'constructs/agreement', // producers agreeing on one type, and the placeholders an open agreement settles
  'constructs/variants', // the variant a bare name means, for a call, a value and a pattern
  'constructs/patterns',
  'constructs/narrowing', // facts that tests prove, carried forward through expressions and statements
  'constructs/loops', // iteration and a field loop's passes, for `for` and comprehensions
  'constructs/declarations',
  'constructs/closures',
  'constructs/expressions',
  'constructs/statements',
  'constructs/desugaring', // a sugar checked as the core tree it means, built where it is written
  'lookup', // what tools ask by position, read from what every layer beneath decided
];

/**
 * What later phases may import of the checker, its one home: its entry, the checked models in
 * surface/ (a surface/ file not listed is a checker-internal type those models name), and the
 * type-model files they name, which lowering reads module by module (architecture.md, Layers).
 */
export const checkerSurface = [
  // The entry.
  'check.ts',
  // Where a program's checker is made, which compile.ts alone asks (.dependency-cruiser.mjs).
  'wiring/program/program-checking.ts',
  // The catalog and its parts, through whose factories and argument types a tool reads what a
  // diagnostic was made from.
  'diagnostics/[^/]+.ts',
  // The checked models.
  'surface/body/checked-body.ts',
  'surface/body/checked-fit.ts',
  'surface/body/checked-function.ts',
  'surface/body/equality-fit.ts',
  'surface/calls/call-bindings.ts',
  'surface/calls/resolved-call.ts',
  'surface/calls/start-names.ts',
  'surface/calls/wait-calls.ts',
  'surface/calls/witness-closing/index.ts',
  'surface/declared/annotations/checked-annotation.ts',
  'surface/declared/checked-layout.ts',
  'surface/declared/language-functions.ts',
  'surface/declared/constants/constant-data.ts',
  'surface/declared/constants/constant-evaluator.ts',
  'surface/declared/annotations/annotation-answers.ts',
  'surface/declared/constants/constant-form.ts',
  'surface/declared/constants/form-types.ts',
  'surface/declared/host-externs.ts',
  'surface/declared/json-form.ts',
  'surface/declared/json-formless.ts',
  'surface/declared/constants/literal-forms.ts',
  'surface/declared/parameters.ts',
  'surface/durable-keys.ts',
  'surface/denotation.ts',
  'surface/parameter-reads.ts',
  'surface/qualified-names.ts',
  'surface/used-code.ts',
  'surface/fields/checked-field.ts',
  'surface/fields/checked-keys.ts',
  'surface/fields/named-variants.ts',
  'surface/fields/struct-items.ts',
  'surface/flow/flow-graph.ts',
  'surface/flow/flow-ir.ts',
  'surface/flow/held-reads.ts',
  'surface/flow/hand-overs.ts',
  'surface/flow/holder-kinds.ts',
  'surface/flow/liveness.ts',
  'surface/flow/releases.ts',
  'surface/flow/uses.ts',
  'surface/patterns/checked-pattern.ts',
  'surface/patterns/checked-steps.ts',
  'surface/patterns/checked-tests.ts',
  // The type model the checked models name.
  'resolution/choosing/binding/binding.ts',
  'types/algebra/index.ts',
  'types/algebra/layout.ts',
  'types/fitting/conversion-parts.ts',
  'types/fitting/expected/index.ts',
  'types/fitting/fit/index.ts',
  'types/fitting/producer.ts',
  'types/fitting/unwrapped.ts',
  'types/identity/folding.ts',
  'types/identity/identity.ts',
  'types/identity/type-keys/index.ts',
  'types/identity/type-keys/structure.ts',
  'types/identity/unfolding-pairs.ts',
  'types/marks/function-marks.ts',
  'types/marks/marks.ts',
  'types/parts/substitution.ts',
  'types/parts/type-parts.ts',
  // How a function's head spells its context, which an editor's signature writes (§6.1).
  'types/text/function-spellings.ts',
  'types/text/naming.ts',
  'types/text/type-text.ts',
  'types/type/alias-uses.ts',
  'types/type/answers.ts',
  'types/type/computed/computed-types.ts',
  'types/type/fields/field-order.ts',
  'types/type/fields/field-projections.ts',
  'types/type/functions/code-marks.ts',
  'types/type/functions/function-qualifiers.ts',
  'types/type/functions/function-types.ts',
  'types/type/functions/futures.ts',
  'types/type/functions/passing.ts',
  'types/type/index.ts',
  'types/type/literals.ts',
  'types/type/primitives.ts',
  'types/type/recursive-types.ts',
  'types/type/traits/trait-record.ts',
  'types/type/traits/trait.ts',
  'types/type/tuples.ts',
  'types/type/type-children.ts',
  'types/type/type-rules.ts',
  'types/type/well-known.ts',
  'types/written/spellings/any-grouping.ts',
  'types/written/spellings/canonical-conditions.ts',
  'types/written/names/named-types.ts',
  'types/written/names/static-owners.ts',
  'types/written/names/written-in.ts',
  'types/written/patterns/pattern-types.ts',
];
