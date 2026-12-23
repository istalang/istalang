---
title: "JavaScript API: building tools"
description: istalang/formatter formats code. istalang/documentation checks the examples in your docs, colors code as the compiler reads it, and describes modules.
references:
  - src/documentation/index.ts
  - src/documentation/examples.ts
  - src/documentation/checking.ts
  - src/documentation/declarations.ts
  - src/documentation/summaries.ts
  - src/formatter/format.ts
  - src/editor/language-service/semantic-tokens/semantic-tokens.ts
---

Both need Node.js. They are for editors, documentation sites and scripts.

## istalang/formatter

```js
import { formatText } from 'istalang/formatter';

formatText('fn  double(x:Int)->Int:x*2');
// 'fn double(x: Int) -> Int: x * 2\n'
```

| | |
| --- | --- |
| `formatText(text)` | the text as `ista fmt` writes it, or `undefined` if it has syntax errors |
| `formatTextWithin(text, width)` | the same, with lines kept within a width, for a narrow pane |

## istalang/documentation

This site is built with it, so its examples are compiled each time.

### Check examples in Markdown

```js
import { checkDocument, reportOf } from 'istalang/documentation';

for (const checked of checkDocument('docs/orders.md')) {
  if (checked.refusal !== undefined) {
    console.error(`line ${checked.example.line}: ${checked.refusal}`);
    console.error(reportOf(checked));
  }
}
```

It checks each fence marked `ista`. The words after `ista` say what the code is:

| Fence | The code is |
| --- | --- |
| `ista` | a whole file |
| `ista statements` | lines inside an `ista async fn` |
| `ista statements live` | lines inside a `live async fn` |
| `ista error 5025` | code that must be refused with this error |
| `ista title="orders.ista"` | shown under that name. One that ends in `.test.ista` may import `testing` |

An example must check without errors or warnings. One marked `error` must be refused with that code and no other, so a typo can't pass for the lesson.

An example sees what the earlier ones on the page declare and import, except `error` examples and test files. One that declares a name again must not break those before it. What the page never shows goes in a file beside it: `orders.setup.ista` for `orders.md`.

| | |
| --- | --- |
| `checkDocument(path)` | every example of a file, each as `{ example, diagnostics, refusal }`. `refusal` is `undefined` when all is well |
| `examplesOf(text)` | the examples in a text, unchecked: `{ code, line, section, form, error, title, … }` |
| `checkExamples(text, setup)` | checks every example of a text, with the text of a setup |
| `reportOf(checked)` | what `ista check` would print for it |
| `setupPathOf(path)` | where a document's setup is |

An unknown word after `ista`, or a fence that is never closed, throws.

### Color code

```js
import { highlight } from 'istalang/documentation';

for (const { span, type } of highlight('const total = 40')) {
  // { start: 0, end: 5 } 'keyword', { start: 6, end: 11 } 'variable', …
}
```

`span` counts UTF-16 units, as JavaScript strings do. The kinds come from the compiler's own parser, so a word is a keyword only where it is one. They are named as in the Language Server Protocol: `keyword`, `function`, `type`, `string`, `number`, `comment` and so on. What has no kind, such as a bracket, isn't listed.

### Describe a module

```js
import { describeModule, describeStd } from 'istalang/documentation';

describeModule('/std/time');
describeModule('/pkg/prices', '/path/to/your/package');
describeStd();
```

Each module is `{ path, doc, declarations }`: its docstring, and its public functions, types and constants. A declaration has its `name`, its `head` as code, its `doc`, and the type it `belongsTo`. Both also have the docstring in two parts: its first sentence as `summary`, and the rest as `details`.

`describeModules(paths, directory)` does several at once, faster than one by one.

## See also

- [JavaScript API: running programs](/tools/runtime-api/).
- [Editors](/tools/editors/).
