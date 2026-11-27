---
description: "cohesion 2 work list for phase 1 — vocabularies: syntax split by construct (S1), tokens into syntax (S2), binder entities/, program.ts split, foundation memo/ graphs/ names/ values/ and the well-known split; read when executing that phase"
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-27
last_updated: 2026-11-27
tags: [cohesion, worklist]
---

# Phase 1: vocabularies

## Scope

- High-fan-in vocabularies of `src/compiler/syntax/`, `src/compiler/binder/entities.ts`, `src/compiler/program/program.ts`, `src/foundation/` (`language/`, `structures/`, `well-known/`).
- Source: [research-raw/compiler.md](../research-raw/compiler.md) S1, S2, §2 (syntax/expressions, foundation/language, foundation/structures), §3 (syntax, entities, program, well-known). [decisions.md](../decisions.md) D1 overrides it where they differ.
- Phase 1 also takes every foundation regroup and `constantTextOf` (a checker-file edit): it runs alone, so these high-fan-in moves replay nowhere.
- **Proof.** The whole list was replayed on a copy of `cohesion/p0` (scratch simulation). Results: typecheck green after the 3 hand fixes noted below; one file over biome's line cap (step 7.1); `tsm cycles --runtime` empty; `depcruise src` clean. Plain scan: 376 → 380 misplaced. The 4 new rows are `characters.ts` and `brackets.ts` exports now in syntax; the ENCODE rows below clear them. With this list's ENCODE flags: **304 misplaced, 0 misplaced units**. No syntax, entities, program or foundation row is left. No crowded folder or wide file is left in scope, except `module-directives.ts`, which is fixed in phase 4.

Conventions for every tsm call are in [README.md](README.md) §Conventions.

## ENCODE

All entries go into `tsm.json` `cohesion` in this phase's commit. Kinds:
- `contract`: a node-type, token or word vocabulary.
- `unit`: a module of readings over nodes, whose users span phases. Its own home proves it: the scan with `--unit` reports no misplaced unit.

| # | Kind | Path (after this phase's steps) | Reason (tsm.json comment) | Rows it clears (home ← symbols) |
|---|---|---|---|---|
| E1 | contract | src/compiler/syntax/expressions/index.ts | The expression union every phase dispatches on, with its cross-construct readings. | – |
| E2 | contract | src/compiler/syntax/expressions/access/index.ts | Access nodes (§10.2–§10.4) and a qualified name read back from them. | – |
| E3 | contract | src/compiler/syntax/expressions/calls/index.ts | Call nodes. | – |
| E4 | contract | src/compiler/syntax/expressions/closures/lambdas.ts | Lambda nodes and their block form. | grammar/expressions/ ← blockLambda |
| E5 | contract | src/compiler/syntax/expressions/closures/parameters.ts | The parameter node and how it reads (§6.1), for every phase. | checker/ ← defaultValuesOf; checker/constructs/ ← parameterSite; ck decl/functions/ ← writesType; editor/language-service/ ← parameterNames |
| E6 | contract | src/compiler/syntax/expressions/collections/index.ts | Array and map literals, spreads, comprehensions. | – |
| E7 | contract | src/compiler/syntax/expressions/control/index.ts | if, await and `?` nodes. | – |
| E8 | contract | src/compiler/syntax/expressions/control/match.ts | match and is nodes, and their cases. | – |
| E9 | contract | src/compiler/syntax/expressions/control/select.ts | select nodes and their cases. | – |
| E10 | contract | src/compiler/syntax/expressions/indented-values/index.ts | Indented value nodes (§3.2). | – |
| E11 | contract | src/compiler/syntax/expressions/literals/literals.ts | Literal nodes. | – |
| E12 | contract | src/compiler/syntax/expressions/literals/templates.ts | Template literal nodes. | – |
| E13 | contract | src/compiler/syntax/expressions/literals/tuples.ts | Tuple nodes. | – |
| E14 | contract | src/compiler/syntax/expressions/operators/index.ts | The one operator table (architecture, Registries). | – |
| E15 | contract | src/compiler/syntax/expressions/operators/nodes.ts | Operator nodes. | – |
| E16 | contract | src/compiler/syntax/expressions/operators/assignments.ts | Assignment operators, derived from the one table. | ck statements/ ← compoundOperator; grammar/statements/ ← isAssignmentOperator |
| E17 | contract | src/compiler/syntax/expressions/operators/calling.ts | Operators that call a function, derived from the one table. | checker/constructs/ ← isImplicitOperator; ck resolution/calls/ ← CallingBinaryOperator, CallingUnaryOperator |
| E18 | contract | src/compiler/syntax/expressions/operators/comparisons.ts | Comparison operators and nodes, derived from the one table. | checker/ ← isComparison |
| E19 | contract | src/compiler/syntax/expressions/operators/precedence.ts | Operator levels, derived from the one table; parser and formatter. | parser/grammar/ ← operatorLevels; grammar/expressions/ ← rightOperandLevel |
| E20 | contract | src/compiler/syntax/expressions/structs/index.ts | Struct literal nodes and what an item gives. | – |
| E21 | contract | src/compiler/syntax/declarations/index.ts | The declaration union and the module. | checker/ ← AliasDeclaration (now in E27) |
| E22 | contract | src/compiler/syntax/declarations/type-parameters.ts | Type parameters and the generic declarations. | binder/module/ ← isGenericDeclaration |
| E23 | contract | src/compiler/syntax/declarations/functions.ts | Function declaration nodes. | – |
| E24 | contract | src/compiler/syntax/declarations/structs.ts | Struct declaration nodes. | ck expressions/structs/ ← isDeclaredStruct |
| E25 | contract | src/compiler/syntax/declarations/fields.ts | Declared field nodes. | – |
| E26 | contract | src/compiler/syntax/declarations/associated-types.ts | Associated type nodes (§5.2, §17.2). | – |
| E27 | contract | src/compiler/syntax/declarations/type-declarations.ts | Enum, trait and alias declaration nodes. | checker/ ← AliasDeclaration |
| E28 | contract | src/compiler/syntax/types/index.ts | The type node union. | – |
| E29 | contract | src/compiler/syntax/types/algebra.ts | Union, meet and difference type nodes. | – |
| E30 | contract | src/compiler/syntax/types/structs.ts | Struct type nodes. | – |
| E31 | contract | src/compiler/syntax/types/constraints.ts | Constraint and `any` nodes. | – |
| E32 | contract | src/compiler/syntax/types/type-matches.ts | Type match nodes and what a case declares. | – |
| E33 | contract | src/compiler/syntax/patterns/index.ts | The pattern union. | – |
| E34 | contract | src/compiler/syntax/patterns/structs.ts | Struct and variant pattern nodes. | – |
| E35 | contract | src/compiler/syntax/statements/index.ts | Statement nodes. | – |
| E36 | contract | src/compiler/syntax/statements/loops.ts | Loop nodes. | – |
| E37 | contract | src/compiler/syntax/tokens/index.ts | The token vocabulary. | grammar/expressions/literals/ ← isStringKind |
| E38 | contract | src/compiler/syntax/tokens/lexical/punctuators.ts | The punctuator list and its longest match. | – |
| E39 | contract | src/compiler/syntax/tokens/words/keywords.ts | Reserved and contextual words (§2.2). | – |
| E40 | contract | src/compiler/syntax/tokens/words/grammar-words.ts | What starts each grammar position; parser and completion key on it. | grammar/expressions/ ← OperandWord, InfixWord, clauseWordsAfterOperand |
| E41 | contract | src/compiler/syntax/tokens/words/type-words.ts | What starts a type or a pattern, and variance markers. | – |
| E42 | contract | src/compiler/syntax/tokens/words/followers.ts | What follows a modifier; parser and completion. | parser/grammar/ ← KeywordModifier; completion/places/grammar/ ← topLevelFollowers |
| E43 | contract | src/compiler/syntax/tokens/words/modifiers.ts | Modifier words and groups. | grammar/parts/ ← strongerOf |
| E44 | contract | src/compiler/syntax/tokens/words/qualifiers.ts | A function head's qualifiers. | parser/grammar/ ← qualifiersOf |
| E45 | contract | src/compiler/syntax/tokens/words/head-forms.ts | Head forms: which modifiers a head takes, in order. | – |
| E46 | contract | src/compiler/syntax/tree/index.ts | SyntaxNode and SyntaxTree. | – |
| E47 | contract | src/compiler/syntax/tree/node.ts | Node, Identifier, Missing, Invalid. | – |
| E48 | contract | src/compiler/syntax/items.ts | Items and annotations, and where an item may stand. | grammar/parts/ ← allowedInModule, allowedInBlock; completion/places/grammar/ ← moduleItemWords |
| E49 | unit | src/compiler/syntax/expressions/calls/readings.ts | Reading a call as the language means it (one rule, many phases). | checker/ ← callTypeArguments, endsInShortForm, endsInTrailingLambda |
| E50 | unit | src/compiler/syntax/expressions/calls/arguments.ts | How a written argument reads. | – |
| E51 | unit | src/compiler/syntax/expressions/access/chains.ts | Which expressions are chain links (architecture, check row). | – |
| E52 | unit | src/compiler/syntax/expressions/access/places.ts | Places as written. | – |
| E53 | unit | src/compiler/syntax/expressions/indented-values/forms.ts | What an indented value builds: one rule for parser and checker. | ck statements/ ← freshStructItems |
| E54 | unit | src/compiler/syntax/expressions/literals/numbers.ts | A number literal's value and source, read alike everywhere. | checker/ ← signedNumberOf, defaultFloat, sameNumberSource; ck lookup/denotations/ ← exactDecimalText |
| E55 | unit | src/compiler/syntax/expressions/structs/built-types.ts | What a literal names and whether it builds a shared struct. | completion/ ← buildsShared |
| E56 | unit | src/compiler/syntax/declarations/function-roles.ts | The role a top-level function plays (method, start, main): binder, checker, lowering and compile read one rule. | binder/module/ ← isMain |
| E57 | unit | src/compiler/syntax/declarations/field-defaults.ts | Fields read as a function's parameters (§5.2, §5.3). | ck decl/functions/ ← takesArgumentsInOrder; checker/rules/ ← functionsOf |
| E58 | unit | src/compiler/syntax/types/readings.ts | Reading written types: levels, parentheses, written kinds. | parser/ ← TypeLevel |
| E59 | unit | src/compiler/syntax/patterns/readings.ts | Reading patterns: heads, targets. | completion/places/patterns/ ← HeadedPattern |
| E60 | unit | src/compiler/syntax/statements/readings.ts | Reading statements: drops, tails, passes. | ck contexts/ ← passedParts; checker/rules/ ← droppedName, tailNodeOf |
| E61 | unit | src/compiler/syntax/statements/targets.ts | How a target reads as written. | checker/ ← wholeBindingName; ck statements/ ← isUnnamedTarget |
| E62 | unit | src/compiler/syntax/statements/declared-targets.ts | Which nodes own targets. | completion/ ← ownsTargets |
| E63 | unit | src/compiler/syntax/tokens/walk.ts | Walking a tree's tokens. | parser/ ← regexTokensIn |
| E64 | unit | src/compiler/syntax/tokens/operand-ends.ts | Which tokens end an operand. | – |
| E65 | unit | src/compiler/syntax/tokens/slash-goals.ts | How a slash reads. | – |
| E66 | unit | src/compiler/syntax/tokens/lexical/characters.ts | Character classes: scanner, parser, editor. | navigation/ ← spellsName; scanner/ ← isHexDigit, isQuote, endsLine… (new after S2) |
| E67 | unit | src/compiler/syntax/tokens/lexical/brackets.ts | Bracket pairs: parser cursor and editor. | parser/ ← unclosedBracketEnds (new after S2) |
| E68 | unit | src/compiler/syntax/tree/positions.ts | Anchored spans in segments. | parser/layout/ ← spanCovering |
| E69 | unit | src/compiler/syntax/tree/span-order.ts | Ordering anchored spans. | checker/ ← encloses; ck rules/narrowing/ ← precedes; navigation/ ← startTogether |
| E70 | unit | src/compiler/syntax/tree/traversal.ts | Traversal derived from the node vocabulary. | – |
| E71 | contract | src/compiler/binder/entities/index.ts | The binder's output vocabulary handed to the checker: Entity and its queries. | binder/link/ ← moduleStampOf; binder/module/ ← isAlias; checker/types/ ← namesTrait; completion/places/ ← namesType |
| E72 | contract | src/compiler/binder/entities/variables.ts | Variable entities. | binder/module/ ← ownCallEntity; ck desugaring/ ← synthesizedVariable |
| E73 | contract | src/compiler/binder/entities/implicit-parameters.ts | A block's `it` (§6.5). | binder/module/ ← implicitParameterEntity; editor reading/ ← isImplicitParameter |
| E74 | contract | src/compiler/binder/entities/types.ts | Type, Self and variant entities. | binder/constructs/ ← selfEntity; binder/module/ ← variantEntity; checker/ ← VariantNaming; ck lookup/denotations/ ← boundVariantEntity |
| E75 | contract | src/compiler/binder/entities/functions.ts | Function set entities. | – |
| E76 | contract | src/compiler/binder/entities/namespaces.ts | Namespace entities. | binder/module/ ← namespaceEntity |
| E77 | contract | src/compiler/program/program.ts | The loading core's entry and its one seam (ModuleLoader). | project/ ← buildProgram |
| E78 | contract | src/compiler/program/module-ids.ts | A module's identity. | stdlib/ ← stdNameOf |
| E79 | contract | src/compiler/program/modules.ts | What a Program answers of a module: roles and privacy (§13.1). | ck wiring/program/ ← mayNamePrivate |

Foundation: phase 0 lists `language/**`, `structures/**` and `text/**` as globs, and the `diagnostics/` files one by one, `render.ts` with its own reason. The scan confirms no foundation-declared row under any home (scan-p0). The report marked one foundation row as a move, `diagnostics/render.ts`; it is superseded (below).

## FIX (ordered)

Paths: `Y=src/compiler/syntax`, `E=$Y/expressions`. "privates" are the non-exported names passed explicitly, so each stays adjacent to its users.

### S1: expressions by construct (mirrors `checker/constructs/expressions/`)

| Step | Operation | Banner gist / notes |
|---|---|---|
| 1.1 | `tsm move $E/calls.ts $E/calls/index.ts`; `tsm move $E/arguments.ts $E/calls/arguments.ts` | keep banners |
| 1.2 | `tsm move-symbol $E/readings.ts calledName,callTypeArguments,writtenArgumentsOf,callOfCallee,endsInShortForm,endsInTrailingLambda,isCamelHead,canTakeTrailing $E/calls/readings.ts` | Reading a call: what it calls by name, its type arguments and arguments, what may take a trailing lambda. |
| 1.3 | `tsm move $E/lambdas.ts $E/parameters.ts $E/closures/` | – |
| 1.4 | `tsm move $E/chains.ts $E/places.ts $E/access/` | – |
| 1.5 | `tsm move-symbol $E/index.ts MemberAccess,Index,Unwrap,Dereference $E/access/index.ts`; then `tsm move-symbol $E/readings.ts qualifiedPath,annotationPath $E/access/index.ts` | Reaching into a value (§10.2–§10.4); a qualified name read back from member accesses. |
| 1.6 | `tsm move-symbol $E/index.ts Spread,ArrayLiteral,MapLiteral,MapEntry,Comprehension,FieldHeader,FieldLoopHeader,FieldComprehension $E/collections/index.ts` | Array and map literals, spreads, comprehensions. |
| 1.7 | `tsm move-symbol $E/index.ts If,ConditionalBranch,ElseClause,Propagate,Await $E/control/index.ts` | if/elif/else, `await`, postfix `?`. |
| 1.8 | `tsm move-symbol $E/index.ts Match,MatchCase,Is,IsNot $E/control/match.ts`; `tsm move-symbol $E/readings.ts casesOf $E/control/match.ts` | match, `is`, `is not` (§11). |
| 1.9 | `tsm move-symbol $E/index.ts Select,SelectCase $E/control/select.ts`; `tsm move-symbol $E/readings.ts selectCasesOf $E/control/select.ts` | select (§15.4). |
| 1.10 | `tsm move $E/operators.ts $E/operators/index.ts`; `tsm move $E/comparisons.ts $E/operators/comparisons.ts` | index keeps the table: binaryOperators, BinaryOperator, BinaryOperatorEntry, BinaryMeaning, Relation, unaryOperators, UnaryOperator (7). |
| 1.11 | `tsm move-symbol $E/operators/index.ts PrecedenceLevel,operatorLevels,tighterLevel,rightOperandLevel,bindingPower $E/operators/precedence.ts` | Each derived file: "derived from the one table (index.ts)". |
| 1.12 | `tsm move-symbol $E/operators/index.ts ComparisonOperator,isComparisonOperator,ChainingOperator,isChainingOperator $E/operators/comparisons.ts` | – |
| 1.13 | `tsm move-symbol $E/operators/index.ts assignmentOperators,AssignmentOperator,CompoundAssignment,assignmentOperatorSet,isAssignmentOperator,compoundOperator,CompoundOf $E/operators/assignments.ts` | Name the private `assignmentOperators` first: without it, tsm appends it below its readers (TS2448, hit in the simulation). |
| 1.14 | `tsm move-symbol $E/operators/index.ts CallingBinaryOperator,CallingUnaryOperator,ImplicitOperator,isImplicitOperator $E/operators/calling.ts` | Operators that call a function. |
| 1.15 | `tsm move-symbol $E/index.ts Unary,Binary,ChainedComparison,Range $E/operators/nodes.ts` | Operator nodes. |
| 1.16 | `tsm move-symbol $E/index.ts TemplateLiteral,TemplateText $E/literals/templates.ts`; `tsm move-symbol $E/index.ts Tuple,TupleElement $E/literals/tuples.ts` | Tuples and their elements (§4.5), as `checker/…/literals/tuples.ts`. |
| 1.17 | `tsm move-symbol $E/index.ts StructLiteral,NewStructLiteral,FieldsLiteral,LiteralItem,FieldInitializer,PositionalInitializer,FieldItem,StructComprehension $E/structs/index.ts`; `tsm move-symbol $E/readings.ts itemValue,itemName $E/structs/index.ts`; `tsm move $E/literals/built-types.ts $E/structs/built-types.ts` | Struct literals and what an item gives (§5.2, §5.4). FieldInitializer becomes exported (IndentedEntry reads it). |
| 1.18 | `tsm move $E/literals/indented-values.ts $E/indented-values/forms.ts`; `tsm move-symbol $E/index.ts QuotedEntry,IndentedItem,IndentedEntry,IndentedValueOf,IndentedValue $E/indented-values/index.ts` | Indented value nodes (§3.2); forms.ts keeps its banner. |
| 1.19 | `tsm move-symbol $E/readings.ts unparenthesized,isItemsLiteral $E/index.ts`; delete the emptied `readings.ts` | index exports: Expression, ExpressionPart, Upcast, unparenthesized, isItemsLiteral. Rewrite its banner (nodes now live by construct). |

Result: `expressions/` = index, access/, calls/, closures/, collections/, control/, indented-values/, literals/, operators/, structs/ (10). Wide files cleared: expressions/index (42), operators (24), readings (16).

### Declarations, types, patterns, statements, tree

| Step | Operation | Notes |
|---|---|---|
| 2.1 | `tsm move-symbol $Y/declarations/index.ts TypeParameter,TypeParameters,typeParametersOf,GenericDeclaration,genericKinds,isGenericDeclaration $Y/declarations/type-parameters.ts` | Type parameters and what takes them. |
| 2.2 | `… FunctionDeclaration,functionWords,nestedFunctionSpan,declaredFunctions … declarations/functions.ts` | – |
| 2.3 | `… StructOf,StructDeclaration,SharedStructDeclaration,DeclaredStruct,isDeclaredStruct,ExternStructDeclaration … declarations/structs.ts` | – |
| 2.4 | `… DeclaredField,Field,hasDefault,isDefaultOf,isRestField … declarations/fields.ts`; `tsm move-symbol $Y/declarations/field-defaults.ts validFields $Y/declarations/fields.ts` | **Only validFields** moves. writtenFieldGroups uses fieldsFunctionOf, and moving it makes a runtime cycle fields ↔ field-defaults (found in the simulation). field-defaults keeps 10. |
| 2.5 | `… AssociatedType,RequiredAssociatedType,AssociatingDeclaration,membersAsWritten,listedMembers … declarations/associated-types.ts` | – |
| 2.6 | `… EnumDeclaration,Variant,TraitMember,TraitDeclaration,TypeAliasDeclaration,AliasBody,AliasDeclaration … declarations/type-declarations.ts` | index keeps Declaration, DeclarationPart, Module, Docstring, Documented, ConstantDeclaration, ExternConstantDeclaration, ContextConstantDeclaration (8). |
| 2.7 | `tsm move $Y/declarations/starts.ts $Y/declarations/function-roles.ts`; `tsm merge $Y/declarations/methods.ts $Y/declarations/function-roles.ts` | Merge the two banners by hand: the role a top-level function plays, method (§6.2) or start/main. It stands apart from functions.ts because it reads field-defaults (methods.ts banner). Keeps `declarations/` at 10 entries. |
| 2.8 | `tsm move-symbol $Y/types/index.ts UnionType,MeetType,DifferenceType $Y/types/algebra.ts` | – |
| 2.9 | `… StructType,MappedField,FieldDeclaration … types/structs.ts` | – |
| 2.10 | `… AnyType,AnyGroupings,StructConstraint,OtherFields,EntryField,FieldTypeEntry,FieldConstraintEntry,FieldEntry,ConstraintNode … types/constraints.ts` | – |
| 2.11 | `… typeLevels,TypeLevel,unparenthesizedType,WrittenType,writtenTypeKinds,isWrittenType,namedTypeText … types/readings.ts` | index keeps OperatorForm (KeyofType and AnyType use it) and 9 nodes (10). |
| 2.12 | `… TypeMatch,TypeCase,CasePattern … types/type-matches.ts` | Closes D1's double standard: the nodes join their readings. |
| 2.13 | `tsm move $Y/patterns.ts $Y/patterns/index.ts`; `tsm move-symbol $Y/patterns/index.ts StructPattern,VariantCallPattern,PatternArgument,NamedPatternArgument,OtherFieldsPattern,BindFieldPattern,CompareFieldPattern,NestedFieldPattern $Y/patterns/structs.ts`; `tsm move-symbol $Y/patterns/index.ts TargetLeaf,targetLeafHandlers,targetLeaves,HeadedPattern,isTakingApart,patternHead,unparenthesizedPattern,targetNames $Y/patterns/readings.ts` | index 10, structs 7, readings 5. |
| 2.14 | `tsm move-symbol $Y/statements/index.ts For,FieldLoop,While,Loop $Y/statements/loops.ts` | – |
| 2.15 | `tsm move-symbol $Y/statements/targets.ts TargetOwner,ownsTargets,declaredTargets,targetOwnerKinds $Y/statements/declared-targets.ts` | – |
| 2.16 | `tsm move-symbol $Y/tree/index.ts fieldChildren,childrenOf,fieldChildrenOf,parents,parentOf,ancestorsOf,parentsIn,nodesUnder,nodesAt,extents,extentIn,lastChildOf,nestsFunction,bodyChildrenOf $Y/tree/traversal.ts` | Its banner is the traversal paragraphs of tree/index's; index keeps the vocabulary paragraph. tree.test.ts stays (it tests both). |
| 2.17 | `tsm move-symbol $Y/tree/positions.ts startOf,endOf,startTogether,precedes,encloses $Y/tree/span-order.ts` | tsm exports `segmentOf` from positions (shared): positions has 8. |

### S2: tokens into syntax (fixes editor → scanner and parser-internal imports)

| Step | Operation | Notes |
|---|---|---|
| 3.1 | `tsm move $Y/tokens/punctuators.ts $Y/tokens/lexical/punctuators.ts` | – |
| 3.2 | `tsm move src/compiler/scanner/characters.ts $Y/tokens/lexical/characters.ts` | – |
| 3.3 | `tsm move src/compiler/parser/cursor/brackets.ts src/compiler/parser/cursor/brackets.test.ts $Y/tokens/lexical/` | – |
| 3.4 | `tsm move-symbol $Y/tokens/index.ts punctuators,Punctuator $Y/tokens/lexical/punctuators.ts` | **Hand fix:** move the list above `candidatesByFirstChar` (TS2448), and rewrite the banner (the list now lives here). |
| 3.5 | `tsm move-symbol $Y/tokens/index.ts keywords,Keyword,keywordSet,isKeyword,contextualWords,ContextualWord,contextualWordSet,isContextualWord $Y/tokens/words/keywords.ts` | Reserved and contextual words (§2.2). index keeps 8. |
| 3.6 | `tsm move $Y/tokens/grammar-words.ts $Y/tokens/words/grammar-words.ts`; `tsm move $Y/tokens/modifiers.ts $Y/tokens/words/modifiers.ts` | – |
| 3.7 | `tsm move-symbol $Y/tokens/words/grammar-words.ts typeWords,TypeWord,patternWords,PatternWord,varianceMarkers,VarianceMarker $Y/tokens/words/type-words.ts` | Edit grammar-words' banner: "the one home" becomes `words/`. |
| 3.8 | `tsm move-symbol $Y/tokens/words/grammar-words.ts followers,Modifier,topLevelFollowers,KeywordModifier $Y/tokens/words/followers.ts` | – |
| 3.9 | `tsm move-symbol $Y/tokens/words/modifiers.ts FunctionQualifiers,unqualified,awaits,qualifiersOf $Y/tokens/words/qualifiers.ts`; `tsm move-symbol $Y/tokens/words/modifiers.ts HeadForm,headForms,groupIn,followersIn,startsOf $Y/tokens/words/head-forms.ts` | modifiers keeps 8. |
| 3.10 | `.dependency-cruiser.mjs`: drop `'compiler/scanner'` from `editor/language-service` | Simulated: no non-test editor file imports scanner or `parser/cursor` after 3.2–3.3. |

Result: `tokens/` = index, walk, operand-ends, slash-goals, lexical/, words/ (6).

### A reading only the checker reads

| Step | Operation | Notes |
|---|---|---|
| 4.1 | `tsm move-symbol $E/literals/templates.ts constantTextOf src/compiler/checker/desugaring/templates.ts` | Its only user (checker-a §4 flagged it). Done here, not in phase 4: phase 1 runs alone, so the checker file is touched before phases 2 and 3 start. |

### Binder entities, program

| Step | Operation | Notes |
|---|---|---|
| 5.1 | `tsm move src/compiler/binder/entities.ts src/compiler/binder/entities/index.ts`; `tsm move src/compiler/binder/entities.test.ts src/compiler/binder/entities/index.test.ts` | index keeps Entity, Qualifier, conventionOf, qualifies, isAlias, namesType, namesTrait, moduleStampOf, PrimitiveEntity (9). PrimitiveEntity stays exported: namesType's signature names it (declaration emit). |
| 5.2 | `… entities/index.ts OwnCall,VariableOwner,VariableEntity,localFunctionOf,variables,synthesizedVariables,ownCalls,variableEntity,synthesizedVariable,ownCallEntity … entities/variables.ts` | Each family keeps its interned WeakMap (one identity per node). |
| 5.3 | `… BlockParameter,blockParameter,implicitParameterEntity,implicitParameterName,namesImplicitParameter,implicitParameters,isImplicitParameter … entities/implicit-parameters.ts` | – |
| 5.4 | `… TypeDeclaration,TypeEntity,typeEntity,boundTypeEntity,types,SelfEntity,selves,selfEntity,VariantEntity,VariantsEntity,VariantNaming,variants,variantEntity,boundVariantEntity … entities/types.ts` | 10 exports. |
| 5.5 | `… FunctionsEntity,functionSets,functionsEntity … entities/functions.ts`; `… NamespaceEntity,namespaces,namespaceEntity … entities/namespaces.ts` | Banners split from entities.ts's bullets. |
| 5.6 | `tsm move-symbol src/compiler/program/program.ts isModuleUrl,ModuleId,moduleIdOf,stdModuleIdOf,stdNameOf src/compiler/program/module-ids.ts` | A module's identity (the banner bullet on ids). |
| 5.7 | `tsm move-symbol src/compiler/program/program.ts programModule,isTestModule,importedModules,mayNamePrivate,mayImportPrivate,isStdModule src/compiler/program/modules.ts` | **Hand fix:** `src/editor/language-service/edit.bench.ts:34` types `import('…/program/program.ts')` and reads `moduleIdOf`; point it at module-ids.ts (tsm misses a `typeof import()`). |

### Foundation

| Step | Operation | Notes |
|---|---|---|
| 6.1 | `tsm move-symbol src/foundation/language/well-known/index.ts persistences,Persistence,marks,Mark,sendabilities,Sendability src/foundation/language/well-known/marks.ts` | Marks of code: persistence and sendability. index keeps 10. |
| 6.2 | `tsm move-symbol src/foundation/language/well-known/implicit-calls.ts awaitFunction,hostFutureFunction,waitFunctions src/foundation/language/well-known/waits.ts` | The prelude's waiting. implicit-calls keeps 8. |
| 6.3 | `tsm move …/language/naming.ts …/naming.test.ts …/static-names.ts …/import-paths.ts src/foundation/language/names/` | How the language spells names. |
| 6.4 | `tsm move src/foundation/language/values.ts src/foundation/language/values/index.ts`; `tsm move …/order.ts …/decimal.ts …/time-units.ts src/foundation/language/values/` | Value semantics: `==`, order, keys, fixed ratios. `language/` = call-rule, primitives, starts, names/, values/, well-known/ (6). |
| 6.5 | `tsm move src/foundation/structures/memo.ts src/foundation/structures/memo/index.ts`; `tsm move …/memo.test.ts …/memo/index.test.ts`; `tsm move …/revision-memo.ts …/revision-memo.test.ts …/entries src/foundation/structures/memo/` | The memo family architecture "State" names. |
| 6.6 | `tsm move …/reachable.ts …/reachable.test.ts …/strongly-connected.ts …/strongly-connected.test.ts src/foundation/structures/graphs/` | `structures/` = equality, groups, kind-table, sorted, stack, unreachable, graphs/, memo/ (8). |

### Line cap

| Step | Operation | Notes |
|---|---|---|
| 7.1 | `biome lint --only=style/noExcessiveLinesPerFile src` | Simulated: `checker/resolution/conformance/conformance.ts` reaches 401. 2.1–2.2 split one type import in two. Relieve it: `tsm move-symbol src/compiler/checker/resolution/conformance/conformance.ts getterWitness,witnessOf,witnessChosen src/compiler/checker/resolution/conformance/witnesses/required-witnesses.ts --banner '/** The witness meeting one requirement of a trait: a getter for a required field, a function for a required function, chosen as a call to it would be. */'` (`RequiredFunction` travels as a private helper). conformance.ts loses about 60 lines. The new file's only user is conformance.ts, so it sits below its home. Phase 2's S22 then moves its siblings into `witnesses/` beside it. |

**Executed differently:** the three witness functions call `instantiateAt`, which calls them back, so moving them out made a runtime import cycle (biome `noImportCycles`). Instead, the `Instantiation` interface moved out, renamed `ChosenInstantiation`, to `src/compiler/checker/resolution/chosen-instantiation.ts`, the common folder of its users, which brings conformance.ts under the cap. `witnesses/required-witnesses.ts` does not exist.

Depcruise: no layer key changes (all prefixes), except 3.10. Checks done: `tsm cycles --runtime` is empty after the whole list. Type-only index ↔ part cycles remain, as today (`expressions/index ↔ calls`).

Docs: hand-edit the `mention` rows the simulation left. Expected:
- `docs/reuse/syntax-and-trees.md` (32);
- `docs/reuse/modules-and-names.md` (9);
- `docs/arch/architecture.md` (9: Folders, Registries' operator table, the check row);
- `src/compiler/AGENTS.md` (2);
- `docs/reuse/values-and-equality.md`;
- `docs/arch/diagrams/toolchain/toolchain.archify.md`;
- the banners of `tree/positions.ts` and `parser/grammar/expressions/literals/indented-values.ts`.

Also fix `docs/reuse/structures-and-invariants.md` (memo, graphs) if tsm only rewrote paths.

## Crowded / wide (in scope)

Cleared by the steps above:
- crowded: syntax/expressions (11), foundation/language (11), foundation/structures (11);
- wide: syntax expressions/index (42), declarations/index (38), types/index (30), operators (24), patterns (22), grammar-words (19), modifiers (17), program.ts (16), expressions/readings (16), well-known/index (16), tokens/index (15), tree/index (15), statements/index (12), positions (12), targets (11), field-defaults (11), implicit-calls (11), entities (33).

Left for phase 4: `module-directives.ts` (11).

## Superseded

| Report row (compiler.md) | Ruling |
|---|---|
| foundation/diagnostics/render.ts → MOVE into cli/report.ts | decisions.md: stays in foundation, a per-file contract (phase 0). |
| §5 contract `src/compiler/syntax/**`, `binder/entities/**`, `program/**` (globs) | decisions.md: contracts per file. E1–E79. Reading modules become `unit` entries, so a reading whose users collapse to one folder is still caught. |
| §3 declarations split: `fields.ts` takes validFields, writtenFieldGroups, FieldedDeclaration | Only validFields: the others read fieldsFunctionOf (runtime cycle). |
| §3 declarations split: `functions.ts` holds TypeParameter, GenericDeclaration, isMethod | `type-parameters.ts` holds the generics. isMethod and starts merge into `function-roles.ts`: isMethod beside functions.ts makes a runtime cycle with field-defaults. |
| §3 declarations split: `types.ts` (10 + membersAsWritten) | `type-declarations.ts` (7) + `associated-types.ts` (4): 11 would be wide, and `types.ts` would shadow `syntax/types/`. |
| §2 syntax/expressions: control/ holds If…SelectCase in one file; structs/ holds the indented values | control/ splits into index, match and select (11 would be wide). Indented values are their own construct (`indented-values/`). They build structs, maps or arrays alike (forms.ts banner). |
| §3 types split: structs.ts holds EntryField, FieldEntry | They are StructConstraint's parts → constraints.ts. namedTypeText → readings.ts, so index stays at 10 with OperatorForm. |
| §3 entities split: index holds NamespaceEntity, namespaceEntity, PrimitiveEntity un-exported | PrimitiveEntity stays exported (declaration emit). The namespace family gets namespaces.ts, so index stays ≤ 10. |
| ND-2 (`--max-exports-for` for node files) | Not needed: S1 splits them all. |
| templates.ts: "C-syn" (report §1) | FIX 4.1 (brief: a reading one folder uses). |

## Conflicts

| Item | Other report | This list | Recommendation |
|---|---|---|---|
| `literals/templates.ts` constantTextOf | checker-a.md: C (flag to the syntax researcher) | MOVE to checker/desugaring/templates.ts (4.1) | MOVE: a whole-file hit, one reader. |
| syntax contract scope | checker-a.md and checker-b.md: `src/compiler/syntax/**` glob | per-file contract + unit | decisions.md rules per file; take this list. |
| `scanner/characters.ts` spellsName | rest.md: C `scanner/characters.ts` | MOVE to syntax/tokens/lexical (S2) + unit | S2: the editor stops reaching into scanner internals (entry rule). rest.md defers to this triage. |
| `binder/entities.ts` contract | rest.md, checker-a.md: C `binder/entities.ts` (one file) | entities/ split, 6 per-file contracts | Same verdict, new paths. WL5 and WL2/3 must not list the old path. |
| `program/program.ts` contract | rest.md and checker-a.md: C program.ts | split, 3 per-file contracts | Same verdict, new paths. |

## Cleanup

| Item | Step |
|---|---|
| Un-export `BlockForm` (closures/lambdas.ts) and `TreeBodies`/`TreePlaces` (if no signature needs them). Leave `OperatorForm` exported (constraints reads it). | after 2.16, check with `knip` |
| Un-export foundation unused: `ImportPath`, `secondsPerMinute`/`minutesPerHour`/`hoursPerDay`, `Primitive`, `ValueView`, `RevisionOptions`, `MemoCache`, `codePoints`, line-map `Position` | with 6.x; check knip; keep any used in an exported signature |
| `encloses` twice: foundation/text/span.ts and syntax/tree/span-order.ts | To file (behaviour-neutral but a rule merge, not a move) |

## To file

- `encloses` exists twice: `Span` in `foundation/text/span.ts`, and `AnchoredSpan` in `syntax/tree/span-order.ts`. The second could compare through the first after its segment check.
- tsm `move-symbol` places a moved private constant after its readers (TS2448, in 1.13 and 3.4). Report it to the tsm maintainer.
- tsm misses `typeof import('…')` member reads when a symbol moves (5.7). Report it to the tsm maintainer.
