---
title: "JavaScript API: building tools"
description: Two JavaScript modules that format Ista code, check the examples in your docs, color code and describe modules. They are for editors, build scripts and documentation sites.
references:
  - src/documentation/index.ts
  - src/documentation/examples.ts
  - src/documentation/checking.ts
  - src/documentation/declarations.ts
  - src/documentation/summaries.ts
  - src/formatter/format.ts
  - src/editor/language-service/semantic-tokens/semantic-tokens.ts
  - src/documentation
  - src/formatter
next:
  - tools/runtime-api
  - tools/compiler-errors
  - tools/cli
---

`ista/formatter` formats code, and `ista/documentation` does the rest. Both need Node.js, so they don't run in a page, and both have TypeScript types.

## ista/formatter

```js
import { formatText } from 'ista/formatter';

formatText('fn  double(x:Int)->Int:x*2');
// 'fn double(x: Int) -> Int: x * 2\n'
```

| Function | Gives |
| --- | --- |
| `formatText(text)` | the text as `ista fmt` writes it, or `undefined` if it has syntax errors |
| `formatTextWithin(text, width)` | the same, with lines kept within a width, for a narrow pane |

## Check examples in Markdown

Examples in a document go wrong unnoticed when the code around them changes. `checkDocument` compiles every fence marked `ista` in a file, and this script prints what is wrong with them:

```js
import { checkDocument, reportOf } from 'ista/documentation';

for (const checked of checkDocument('docs/orders.md')) {
  if (checked.refusal !== undefined) {
    console.error(`line ${checked.example.line}: ${checked.refusal}`);
    console.error(reportOf(checked));
  }
}
```

The words after `ista` say what the code is:

| Fence | The code is |
| --- | --- |
| `ista` | a whole file |
| `ista statements` | lines inside an `ista async fn` |
| `ista statements live` | lines inside a `live async fn` |
| `ista error 5025` | code that must be refused with this error |
| `ista title="orders.ista"` | shown under that name. One that ends in `.test.ista` may import `/std/testing` |

- **An example must check without errors or warnings,** since a reader who copies it would meet them.
- **One marked `error` must be refused with that code and no other,** so a typo can't pass for the lesson.
- **A constant whose value calls a function is computed,** as a build computes it, so what that call does wrong is reported too.
- **An example sees what the earlier ones declare and import,** except `error` examples and test files. One that declares a name again must not break those before it.
- **What the page uses without showing** goes in a file beside it: `orders.setup.ista` for `orders.md`.
- **An unknown word after `ista`, or a fence that is never closed,** throws an error, so no example is skipped in silence.

These are the functions:

| Function | Gives |
| --- | --- |
| `checkDocument(path)` | every example of a file, each as `{ example, diagnostics, refusal }`. `refusal` is `undefined` when all is well |
| `checkExamples(text, setup)` | the same for a text, with the text of a setup |
| `examplesOf(text)` | the examples in a text, unchecked: `{ code, line, section, form, error, title, … }` |
| `reportOf(checked)` | what `ista check` would print for it |
| `setupPathOf(path)` | where a document's setup file is |

This site is built with them, so its examples are compiled each time.

## Color code

`highlight` tells what each piece of a code is, for you to color:

```js
import { highlight } from 'ista/documentation';

for (const { span, type } of highlight('const total = 40')) {
  // { start: 0, end: 5 } 'keyword', { start: 6, end: 11 } 'variable', …
}
```

- **`span`** counts UTF-16 units, as JavaScript strings do, so `code.slice(span.start, span.end)` is the piece.
- **`type`** is named as in the Language Server Protocol: `keyword`, `function`, `type`, `string`, `number`, `comment` and so on. It comes from the compiler's own parser, so a word is a keyword only where it is one.
- **What has no kind,** such as a bracket, isn't listed.

## Describe a module

These give what a module offers, for instance for a page that lists a package's functions:

```js
import { describeModule, describeStd } from 'ista/documentation';

describeModule('/std/time');
describeModule('/pkg/prices', '/path/to/your/package');
describeStd();
```

| Function | Describes |
| --- | --- |
| `describeModule(path, directory)` | one module, by the path an import writes. `directory` is the package's folder, and isn't needed for the standard library |
| `describeModules(paths, directory)` | several at once, faster than one by one |
| `describeStd()` | every module of the standard library |

A module has its `path`, its docstring as `doc`, and `declarations`: its public functions, types and constants. Each declaration has these:

| Field | Holds |
| --- | --- |
| `name` | the name its users write, such as `Duration.parse` |
| `kind` | `function`, `type` or `constant` |
| `head` | the declaration as code, without its body: a function's parameters and result, a type with its public fields, a constant's type |
| `doc` | its docstring |
| `belongsTo` | the type a function belongs to, if any |
| `declaredIn` | the path of the module that declares it, which differs from the module's own for a name it re-exports |
| `owner` | the path of the module whose page shows it: `declaredIn`, unless that module is internal, in which case it is the module described |
| `isOperator` | whether an operator calls it, as `+` calls `op_add` |

A module and a declaration also have the docstring in two parts: its first sentence as `summary`, and the rest as `details`.
