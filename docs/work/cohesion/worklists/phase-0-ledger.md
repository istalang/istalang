---
description: cohesion 2 phase 0 ledger — the 193 research-report rows that phase 0's tsm.json already clears (contract, root or exclude), so no phase-N work list carries them; read when tracing a report row that no work list names
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, worklist]
---

# Phase 0 ledger

The rows of [report.txt](../report.txt) that phase 0's `tsm.json` clears. The work lists reconcile only the hits left after it (`tsm cohesion src`: 376 misplaced, 37 crowded, 68 wide). A row is attributed to "root" when it has no matching contract or exclude: its users are composition roots, or files the scan excludes, such as sweeps and benches.

| Home | Declaring file | Exports | Covered by |
|---|---|---|---|
| scripts/rewrite/passes/ | scripts/rewrite/pass.ts | insertion | exclude `test/**`, `scripts/**` |
| scripts/rewrite/sources/ | scripts/rewrite/embedding.ts | embeddingOf, verbatim | exclude `test/**`, `scripts/**` |
| src/cli/ | src/foundation/diagnostics/render.ts | renderDiagnostics | contract `src/foundation/diagnostics/render.ts` |
| src/cli/commands/ | src/cli/command.ts | CommandDefinition | root (its users are composition roots or excluded files) |
| src/cli/commands/ | src/cli/compile-entry.ts | compiledEntry | root (its users are composition roots or excluded files) |
| src/cli/commands/ | src/cli/directory-store.ts | directoryStore | root (its users are composition roots or excluded files) |
| src/cli/commands/ | src/cli/log-lines.ts | logLine | root (its users are composition roots or excluded files) |
| src/cli/commands/ | src/codegen/emit.ts | builtModule | root (its users are composition roots or excluded files) |
| src/cli/commands/ | src/definition/definition.ts | embeddedText | root (its users are composition roots or excluded files) |
| src/cli/commands/ | src/editor/lsp/server.ts | serveLanguage | root (its users are composition roots or excluded files) |
| src/compiler/ | src/foundation/diagnostics/catalog.ts | defineDiagnostics | contract `src/foundation/diagnostics/catalog.ts` |
| src/compiler/ | src/foundation/diagnostics/diagnostic.ts | compareDiagnostics | contract `src/foundation/diagnostics/diagnostic.ts` |
| src/compiler/ | src/foundation/language/primitives.ts | isPrimitiveName, primitiveOnceSpelled | contract `src/foundation/language/**` |
| src/compiler/ | src/foundation/language/well-known/implicit-calls.ts | awaitFunction, waitFunctions | contract `src/foundation/language/**` |
| src/compiler/ | src/foundation/language/well-known/testing.ts | testingFunctions | contract `src/foundation/language/**` |
| src/compiler/ | src/foundation/language/well-known/variants.ts | resultVariants | contract `src/foundation/language/**` |
| src/compiler/ | src/foundation/structures/equality.ts | mappedItems, sameEntries | contract `src/foundation/structures/**` |
| src/compiler/ | src/foundation/structures/memo.ts | SequenceMemo | contract `src/foundation/structures/**` |
| src/compiler/ | src/foundation/structures/reachable.ts | nodesReachedFrom | contract `src/foundation/structures/**` |
| src/compiler/ | src/foundation/structures/stack.ts | withPushed | contract `src/foundation/structures/**` |
| src/compiler/binder/link/ | src/compiler/binder/naming.ts | unresolvedName | root (its users are composition roots or excluded files) |
| src/compiler/binder/module/ | src/compiler/binder/constructs/declarations.ts | bindDeclaration | root (its users are composition roots or excluded files) |
| src/compiler/binder/module/ | src/compiler/binder/constructs/patterns.ts | bindPattern | root (its users are composition roots or excluded files) |
| src/compiler/checker/ | src/foundation/language/decimal.ts | decimalKey | contract `src/foundation/language/**` |
| src/compiler/checker/ | src/foundation/language/well-known/implicit-calls.ts | iterateFunction, disposeFunction | contract `src/foundation/language/**` |
| src/compiler/checker/ | src/foundation/structures/reachable.ts | edgesReachedFrom | contract `src/foundation/structures/**` |
| src/compiler/checker/ | src/foundation/structures/strongly-connected.ts | cyclicEdges | contract `src/foundation/structures/**` |
| src/compiler/checker/constructs/ | src/compiler/checker/types/type/function-types.ts | packRestSlot | contract `src/compiler/checker/types/type/function-types.ts` |
| src/compiler/checker/constructs/ | src/compiler/checker/types/written/named-types.ts | nominalEntityOf, chooseVariant, fieldlessStructOf | contract `src/compiler/checker/types/written/named-types.ts` |
| src/compiler/checker/constructs/declarations/ | src/compiler/checker/rules/boundary/host-boundary.ts | checkHostBoundary | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/declarations/ | src/compiler/checker/rules/disposal/disposal.ts | checkDisposeDeclaration | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/declarations/ | src/compiler/checker/rules/getters.ts | checkGetter | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/declarations/ | src/compiler/checker/rules/kinds/data-kinds.ts | checkDataKinds, checkConstantKinds, checkDeclaredKinds | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/declarations/ | src/compiler/checker/rules/kinds/signature-kinds.ts | checkSignatureKind | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/declarations/ | src/compiler/checker/rules/lifetimes/externs.ts | checkKeeps | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/declarations/ | src/compiler/checker/rules/testing.ts | checkSuite | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/declarations/ | src/compiler/checker/types/traits/struct-keys.ts | namesMemberParameter | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/declarations/functions/ | src/compiler/checker/types/written/named-types.ts | declaredOwnerOf | contract `src/compiler/checker/types/written/named-types.ts` |
| src/compiler/checker/constructs/expressions/ | src/compiler/checker/constructs/closures/function-values.ts | checkAppliedFunction, namedFunctionsAccepted | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/expressions/ | src/compiler/checker/constructs/closures/lambdas.ts | lambdaAccepts, writtenInputs, checkLambda | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/expressions/ | src/compiler/checker/resolution/choosing/named-functions.ts | openedValue | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/expressions/ | src/compiler/checker/types/fitting/expected.ts | takingUnfolded, expectedNominal | contract `src/compiler/checker/types/fitting/expected.ts` |
| src/compiler/checker/constructs/expressions/control/ | src/compiler/checker/types/type/well-known.ts | resolvedThrough | contract `src/compiler/checker/types/type/well-known.ts` |
| src/compiler/checker/constructs/expressions/literals/ | src/compiler/checker/types/fitting/expected.ts | expectedTuple | contract `src/compiler/checker/types/fitting/expected.ts` |
| src/compiler/checker/constructs/patterns/exhaustiveness/ | src/compiler/checker/types/algebra/index.ts | sampleOf | contract `src/compiler/checker/types/algebra/index.ts` |
| src/compiler/checker/constructs/patterns/walk/ | src/compiler/checker/surface/checked-pattern.ts | neverTest | contract `src/compiler/checker/surface/checked-pattern.ts` |
| src/compiler/checker/constructs/patterns/walk/kinds/ | src/foundation/language/well-known/implicit-calls.ts | arrayPatternFunctions | contract `src/foundation/language/**` |
| src/compiler/checker/constructs/statements/ | src/compiler/checker/constructs/closures/nested-functions.ts | checkLocalFunction | root (its users are composition roots or excluded files) |
| src/compiler/checker/constructs/statements/ | src/compiler/checker/rules/disposal/must-use.ts | checkDrop | root (its users are composition roots or excluded files) |
| src/compiler/checker/contexts/ | src/compiler/checker/surface/resolved-call.ts | witnessCallsOf | contract `src/compiler/checker/surface/resolved-call.ts` |
| src/compiler/checker/desugaring/ | src/compiler/checker/contexts/synthesized.ts | synthesized, bound | contract `src/compiler/checker/contexts/**` |
| src/compiler/checker/desugaring/ | src/foundation/language/well-known/implicit-calls.ts | templateFunctions, panicFunction | contract `src/foundation/language/**` |
| src/compiler/checker/resolution/ | src/compiler/checker/surface/resolved-call.ts | callCandidate | contract `src/compiler/checker/surface/resolved-call.ts` |
| src/compiler/checker/resolution/calls/resolve/ | src/compiler/checker/resolution/choosing/binding.ts | bindWrittenSoFar | contract `src/compiler/checker/resolution/choosing/binding.ts` |
| src/compiler/checker/resolution/calls/resolve/ | src/compiler/checker/surface/resolved-call.ts | isCalling | contract `src/compiler/checker/surface/resolved-call.ts` |
| src/compiler/checker/resolution/choosing/ | src/compiler/checker/surface/checked-field.ts | variantFieldOf | contract `src/compiler/checker/surface/checked-field.ts` |
| src/compiler/checker/resolution/choosing/ | src/compiler/checker/types/type/function-types.ts | isFunctionTyped | contract `src/compiler/checker/types/type/function-types.ts` |
| src/compiler/checker/resolution/conformance/ | src/compiler/checker/contexts/use-site.ts | meetingEveryBoundAt, silent | contract `src/compiler/checker/contexts/**` |
| src/compiler/checker/resolution/conformance/met-instantiations/ | src/compiler/checker/types/fitting/fit/index.ts | constraintFits | contract `src/compiler/checker/types/fitting/fit/index.ts` |
| src/compiler/checker/rules/ | src/compiler/checker/surface/checked-body.ts | childrenRunning | contract `src/compiler/checker/surface/checked-body.ts` |
| src/compiler/checker/rules/ | src/compiler/checker/surface/constant-form.ts | literalForm | contract `src/compiler/checker/surface/constant-form.ts` |
| src/compiler/checker/rules/ | src/compiler/checker/surface/host-externs.ts | isHostType | contract `src/compiler/checker/surface/host-externs.ts` |
| src/compiler/checker/rules/ | src/foundation/structures/equality.ts | sameMembers | contract `src/foundation/structures/**` |
| src/compiler/checker/rules/boundary/ | src/foundation/language/well-known/codecs.ts | CodecName | contract `src/foundation/language/**` |
| src/compiler/checker/rules/computation/ | src/compiler/checker/surface/constant-form.ts | formSemantics | contract `src/compiler/checker/surface/constant-form.ts` |
| src/compiler/checker/rules/expansion/ | src/foundation/structures/equality.ts | sameProperties | contract `src/foundation/structures/**` |
| src/compiler/checker/rules/flow/build/ | src/compiler/checker/surface/resolved-call.ts | argumentsInOrder | contract `src/compiler/checker/surface/resolved-call.ts` |
| src/compiler/checker/rules/flow/build/ | src/foundation/language/well-known/variants.ts | stepVariants | contract `src/foundation/language/**` |
| src/compiler/checker/rules/narrowing/ | src/compiler/checker/contexts/narrowing.ts | ValuePath | contract `src/compiler/checker/contexts/**` |
| src/compiler/checker/rules/narrowing/ | src/compiler/checker/types/algebra/index.ts | membersHolding | contract `src/compiler/checker/types/algebra/index.ts` |
| src/compiler/checker/surface/ | src/foundation/language/decimal.ts | sameDecimal | contract `src/foundation/language/**` |
| src/compiler/checker/types/algebra/ | src/compiler/checker/types/type/answers.ts | negatedAnswer, someAsked | contract `src/compiler/checker/types/type/answers.ts` |
| src/compiler/checker/types/algebra/ | src/compiler/checker/types/type/primitives.ts | holdsOneValueByForm | contract `src/compiler/checker/types/type/primitives.ts` |
| src/compiler/checker/types/fitting/ | src/compiler/checker/types/algebra/index.ts | presentPart | contract `src/compiler/checker/types/algebra/index.ts` |
| src/compiler/checker/types/fitting/ | src/compiler/checker/types/marks/function-kinds.ts | kindHolderName | contract `src/compiler/checker/types/marks/function-kinds.ts` |
| src/compiler/checker/types/fitting/ | src/compiler/checker/types/type/function-types.ts | resultFitOf | contract `src/compiler/checker/types/type/function-types.ts` |
| src/compiler/checker/types/fitting/fit/ | src/compiler/checker/types/text/type-text.ts | typeTextsTogether | contract `src/compiler/checker/types/text/type-text.ts` |
| src/compiler/checker/types/fitting/fit/ | src/compiler/checker/types/type/field-projections.ts | StructuralProjection | contract `src/compiler/checker/types/type/field-projections.ts` |
| src/compiler/checker/types/fitting/fit/ | src/compiler/checker/types/type/function-types.ts | madeAsync | contract `src/compiler/checker/types/type/function-types.ts` |
| src/compiler/checker/types/inference/ | src/compiler/checker/types/parts/type-parts.ts | waitsOnFinding | contract `src/compiler/checker/types/parts/type-parts.ts` |
| src/compiler/checker/types/inference/ | src/compiler/checker/types/type/answers.ts | isPending | contract `src/compiler/checker/types/type/answers.ts` |
| src/compiler/checker/types/inference/system/ | src/foundation/structures/revision-memo.ts | RevisionMemo | contract `src/foundation/structures/**` |
| src/compiler/checker/types/parts/ | src/compiler/checker/types/type/alias-uses.ts | mappedAsWritten | contract `src/compiler/checker/types/type/alias-uses.ts` |
| src/compiler/checker/types/type/ | src/foundation/language/well-known/index.ts | Sendability | contract `src/foundation/language/**` |
| src/compiler/checker/types/written/ | src/compiler/checker/types/type/computed-types.ts | ownAssociatedType | contract `src/compiler/checker/types/type/computed-types.ts` |
| src/compiler/checker/types/written/ | src/compiler/checker/types/type/function-types.ts | sendOf, fnType | contract `src/compiler/checker/types/type/function-types.ts` |
| src/compiler/checker/wiring/body/ | src/compiler/checker/constructs/closures/functions.ts | FunctionScopes | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/constructs/closures/value-calls.ts | ValueCalls | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/constructs/expressions/access/member-access.ts | FieldReads | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/constructs/expressions/access/optionals.ts | OptionalChains | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/constructs/expressions/collections/collections.ts | CollectionForms | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/constructs/expressions/structs/literal-sources.ts | StructLiterals | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/constructs/patterns/matching.ts | CheckedPatterns | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/constructs/statements/loops.ts | LabelTargets | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/desugaring/index.ts | Desugarings | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/resolution/applying/implicit.ts | ImplicitCalls | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/resolution/calls/call-records.ts | CallRecords | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/rules/flow/flow-decisions.ts | FlowDecisions | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/ | src/compiler/checker/types/type/computed-types.ts | formDecidedBy | contract `src/compiler/checker/types/type/computed-types.ts` |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/closures/blocks.ts | implicitParameterUse | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/closures/function-scope.ts | rootScope | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/closures/lambdas.ts | inferLambda | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/declarations/functions/parameters.ts | defaultsBody | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/expressions/expressions.ts | expressionHandlers | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/expressions/postponed.ts | postponed, postponedAdmits, memberBuilt | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/loops/iteration.ts | Iterations | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/statements/statements.ts | checkBlock, statementHandlers | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/constructs/statements/variables.ts | initializedType, VariableScope | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/contexts/passes.ts | keyBinding | contract `src/compiler/checker/contexts/**` |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/rules/annotations/uses.ts | noteFunctionUses | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/rules/disposal/disposal.ts | checkDisposeUses | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/rules/disposal/dropped.ts | checkDropped | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/rules/narrowing/index.ts | BodyNarrowing | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/rules/placeholders.ts | freshPartOf | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/rules/testing.ts | checkTestingCalls | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/surface/checked-field.ts | storedFieldName | contract `src/compiler/checker/surface/checked-field.ts` |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/wiring/body/body-kinds.ts | ownScopeOf | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/wiring/body/body-scopes.ts | BodyScopes | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/wiring/body/facts/record-settling.ts | settlingBy | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/wiring/body/facts/recorded-body.ts | unitsRecorded | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/wiring/body/reported-fits.ts | reportedFit | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/body-checker/ | src/compiler/checker/wiring/body/written-field-names.ts | writtenFieldNames | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/body/facts/ | src/compiler/checker/surface/denotation.ts | listedFacts | contract `src/compiler/checker/surface/denotation.ts` |
| src/compiler/checker/wiring/body/facts/ | src/compiler/checker/types/parts/substitution.ts | substituteKept | contract `src/compiler/checker/types/parts/substitution.ts` |
| src/compiler/checker/wiring/program/ | src/compiler/checker/constructs/declarations/aliases/index.ts | Aliases | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/constructs/declarations/constants.ts | ConstantChecks | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/constructs/declarations/context-constants.ts | ContextConstantChecks | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/constructs/declarations/functions/functions.ts | FunctionChecks | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/constructs/declarations/functions/parameters.ts | Parameters | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/constructs/declarations/functions/statics.ts | StaticFunctions | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/constructs/declarations/layout/index.ts | Layouts | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/constructs/declarations/module-checks.ts | ModuleChecks | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/contexts/synthesized.ts | withSynthesizedNames | contract `src/compiler/checker/contexts/**` |
| src/compiler/checker/wiring/program/ | src/compiler/checker/lookup/lookup.ts | Lookup | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/resolution/conformance/conformance.ts | rootSearches | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/resolution/conformance/met-instantiations/index.ts | searchMetInstantiation, proposedInstantiations | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/resolution/conformance/root-goals.ts | programRootGoals | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/resolution/conformance/trait-objects.ts | traitObjectsOf, membership | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/resolution/type-matches/type-matches.ts | TypeMatchReductions | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/rules/boundary/json-forms.ts | JsonForms | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/rules/lifetimes/externs.ts | externHeldOf, keepsOf | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/rules/narrowing/loop-turns.ts | settledChecks | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/rules/parametricity/opaque-parameters.ts | opaqueParametersQuery | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/rules/testing.ts | mockedFunctionsQuery | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/algebra/questions.ts | algebraTables | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/marks/function-kinds.ts | functionKindOf | contract `src/compiler/checker/types/marks/function-kinds.ts` |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/traits/any-types.ts | resolveAnyType | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/traits/associated-types.ts | associatedTypeOf | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/traits/constraint-implication.ts | traitsImply | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/traits/data-kind.ts | boundKindsOf | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/traits/fields/mapped-fields.ts | mappedTypeOf | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/traits/member-bounds.ts | associatedMemberUnion | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/variance/variance.ts | varianceOf | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/types/written/literal-key.ts | literalKey | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/compiler/checker/wiring/body/body-checker/index.ts | BodyChecker | root (its users are composition roots or excluded files) |
| src/compiler/checker/wiring/program/ | src/foundation/structures/stack.ts | withEmptied | contract `src/foundation/structures/**` |
| src/compiler/lowering/ | src/foundation/language/well-known/index.ts | runtimeModule | contract `src/foundation/language/**` |
| src/compiler/lowering/ | src/foundation/language/well-known/jobs.ts | jobFunctions | contract `src/foundation/language/**` |
| src/compiler/lowering/functions/ | src/compiler/lowering/calls/closed-calls.ts | closeCallWithin | root (its users are composition roots or excluded files) |
| src/compiler/lowering/functions/fits/ | src/foundation/language/well-known/implicit-calls.ts | partConversionFunctions | contract `src/foundation/language/**` |
| src/compiler/lowering/synthesized/boundary/ | src/compiler/checker/types/type/function-types.ts | isSendableFunction | contract `src/compiler/checker/types/type/function-types.ts` |
| src/compiler/lowering/synthesized/boundary/ | src/foundation/language/well-known/implicit-calls.ts | hostFutureFunction | contract `src/foundation/language/**` |
| src/compiler/lowering/tables/ | src/compiler/lowering/calls/closed-calls.ts | leavesOut | root (its users are composition roots or excluded files) |
| src/compiler/lowering/tables/ | src/compiler/lowering/declared-types.ts | declaredTypesOf | root (its users are composition roots or excluded files) |
| src/compiler/lowering/values/ | src/compiler/checker/surface/checked-field.ts | fieldGetterAmong | contract `src/compiler/checker/surface/checked-field.ts` |
| src/compiler/scanner/ | src/foundation/language/time-units.ts | millisecondsPerDay | contract `src/foundation/language/**` |
| src/compiler/syntax/declarations/ | src/foundation/language/starts.ts | isMainShaped | contract `src/foundation/language/**` |
| src/editor/language-service/ | src/compiler/checker/types/text/type-text.ts | writtenAndNamedText | contract `src/compiler/checker/types/text/type-text.ts` |
| src/editor/language-service/navigation/ | src/foundation/language/well-known/codecs.ts | codecFunctions | contract `src/foundation/language/**` |
| src/editor/lsp/providers/ | src/editor/language-service/alias-spellings.ts | aliasFixesIn | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/ | src/editor/language-service/completion/triggers.ts | completionTriggers | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/ | src/editor/language-service/hover.ts | hoverAt | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/ | src/editor/language-service/signatures/signature-help.ts | signatureHelpAt | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/ | src/editor/lsp/client-protocol.ts | openLocationTarget | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/ | src/editor/lsp/locations.ts | spanOf, documentOffset | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/ | src/stdlib/stdlib-loader.ts | stdSourceOf, importableStdModules | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/navigation/ | src/editor/language-service/navigation/rename.ts | renameEdits | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/navigation/ | src/editor/lsp/locations.ts | locationOf | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/outline/ | src/editor/language-service/outline/folding.ts | foldingRangesOf | root (its users are composition roots or excluded files) |
| src/editor/lsp/providers/outline/ | src/editor/language-service/outline/symbols.ts | symbolsOf | root (its users are composition roots or excluded files) |
| src/runtime/testing/ | src/foundation/language/well-known/jobs.ts | jobWaypoint | contract `src/foundation/language/**` |
| src/stdlib/strings/ | src/foundation/text/code-points.ts | codePointCount, codePointAtPosition, codePointSlice | contract `src/foundation/text/**` |
| test/golden/ | test/corpus/spec-examples.ts | specCode | exclude `test/**`, `scripts/**` |
| test/golden/pipeline/ | test/golden/observation.ts | hostCallLine, panicEnding | exclude `test/**`, `scripts/**` |
| test/sweep/ | test/golden/pipeline/index.ts | observeCompiled | exclude `test/**`, `scripts/**` |
| test/sweep/ | test/golden/subjects.ts | subjectGroups | exclude `test/**`, `scripts/**` |
| test/sweep/ | test/slices.ts | sliceOf | exclude `test/**`, `scripts/**` |
| test/sweep/ | test/timeouts.ts | slowTestTimeout | exclude `test/**`, `scripts/**` |
| test/sweep/checks/ | src/formatter/format.ts | formatTree | exclude `test/**`, `scripts/**` |
| test/sweep/checks/ | test/golden/pipeline/index.ts | runSuite | exclude `test/**`, `scripts/**` |
| test/sweep/checks/ | test/golden/pipeline/scenario-run.ts | observeScenario | exclude `test/**`, `scripts/**` |
| test/sweep/checks/ | test/golden/subjects.ts | statedEnding | exclude `test/**`, `scripts/**` |
| test/sweep/checks/ | test/sweep/swept.ts | encodedOf, observedOf | exclude `test/**`, `scripts/**` |
