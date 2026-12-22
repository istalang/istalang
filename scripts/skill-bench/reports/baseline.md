---
description: how models did on the skill benchmark with the setups guide, none — read before editing the skill, or quoting its results
owner: tech-lead
status: active
applies_to: skills/istalang
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [benchmark, skill]
---

# Skill benchmark

168 attempts, 3 samples asked of each task. Spent through OpenRouter so far, over every run: $0.8651.

## By model and setup

| Model and setup | Attempts | Passed first try | Passed | Repairs | Tokens in | Tokens out | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| claude-opus-5-6 · guide | 42 | 48 % | 57 % | 1.3 | 59134 | 7642 | — |
| claude-opus-5-6 · none | 42 | 0 % | 7 % | 2.9 | 48154 | 11032 | — |
| deepseek/deepseek-v4.1-flash-1214 · guide | 42 | 2 % | 14 % | 1.9 | 52123 | 7624 | $0.1003 |
| deepseek/deepseek-v4.1-flash-1214 · none | 42 | 0 % | 0 % | 2.9 | 35232 | 4800 | $0.0530 |

## By task

Answers that passed, of the attempts kept.

| Task | Set | claude-opus-5-6 · guide | claude-opus-5-6 · none | deepseek/deepseek-v4.1-flash-1214 · guide | deepseek/deepseek-v4.1-flash-1214 · none |
| --- | --- | --- | --- | --- | --- |
| app-form | tuning | 0/3 | 0/3 | 0/3 | 0/3 |
| app-approval | tuning | 0/3 | 0/3 | 0/3 | 0/3 |
| app-list | tuning | 0/3 | 0/3 | 0/3 | 0/3 |
| app-registration | tuning | 3/3 | 3/3 | 1/3 | 0/3 |
| app-change | tuning | 3/3 | 0/3 | 0/3 | 0/3 |
| app-rules | tuning | 3/3 | 0/3 | 0/3 | 0/3 |
| deadline | tuning | 3/3 | 0/3 | 2/3 | 0/3 |
| json-intake | tuning | 3/3 | 0/3 | 1/3 | 0/3 |
| generic-container | tuning | 3/3 | 0/3 | 0/3 | 0/3 |
| write-the-tests | tuning | 0/3 | 0/3 | 0/3 | 0/3 |
| app-expense | held out | 0/3 | 0/3 | 0/3 | 0/3 |
| app-schedule | held out | 0/3 | 0/3 | 0/3 | 0/3 |
| fan-out | held out | 3/3 | 0/3 | 2/3 | 0/3 |
| expression-parser | held out | 3/3 | 0/3 | 0/3 | 0/3 |

## Errors met

Each error the compiler reported in an answer to a tuning task, repairs included.

| Error | Such as | claude-opus-5-6 · guide | claude-opus-5-6 · none | deepseek/deepseek-v4.1-flash-1214 · guide | deepseek/deepseek-v4.1-flash-1214 · none | All |
| --- | --- | --- | --- | --- | --- | --- |
| 4000 | 'Ticket' is not declared. | 34 | 718 | 239 | 746 | 1737 |
| 2001 | Expected ';', a line break or the end, found '{'. | 1 | 547 | 92 | 1004 | 1644 |
| 2008 | This line is indented deeper than the block it belongs to. | 11 | 323 | 32 | 579 | 945 |
| 2013 | Only declarations can stand at the top level of a module. | 1 | 304 | 5 | 557 | 867 |
| 5917 | Function 'totalCents' needs a body or a module-level @AliasFor declaration (§6.1). | 0 | 58 | 2 | 299 | 359 |
| 4009 | Module 'std:testing' exports no 'expectEqual'. | 16 | 134 | 12 | 32 | 194 |
| 5103 | No function 'assert' is visible here. | 0 | 107 | 40 | 30 | 177 |
| 2039 | ',' separates the items of a list: write ';' between statements on one line, or put each on its own line (§2.1). | 0 | 34 | 6 | 126 | 166 |
| 2010 | Expected a body on the same line or an indented block, found the end of the line. | 0 | 9 | 9 | 104 | 122 |
| 2142 | A condition ends with ':', so this '{ … }' is a trailing lambda given to the call before it: write ':' after the condition (§6.5, §11.1). | 0 | 11 | 0 | 99 | 110 |
| 5001 | Expected Array&lt;Ticket>, found Unit. | 4 | 24 | 61 | 13 | 102 |
| 3000 | No module is named '/std/reactive'. | 15 | 14 | 20 | 41 | 90 |
| 4001 | 'page' is not declared; declare it with 'let' first. | 0 | 15 | 4 | 69 | 88 |
| 5100 | Can't infer 'T' for 'Result.Err'; give the type arguments explicitly. | 0 | 37 | 26 | 24 | 87 |
| 2130 | A label stands only before 'for' or 'while' (§11.1). | 0 | 17 | 7 | 55 | 79 |
| 2018 | Only a variable or a shared struct's value ('*x'), a field, tuple element or index of one, or a tuple or struct of these can be assigned to. | 0 | 8 | 0 | 70 | 78 |
| 5104 | Bag has no static function 'from'. | 12 | 33 | 3 | 20 | 68 |
| 4005 | 'list' is already declared here. | 0 | 34 | 0 | 34 | 68 |
| 5214 | Computed&lt;Fetched&lt;Array&lt;Row&lt;Device>>>> has no field or method 'get'. | 3 | 24 | 20 | 20 | 67 |
| 2140 | A short form makes one call later, all of it then: what it calls on and passes holds no call, 'await' or '?', and nothing follows the call. Write the code in braces, 'g { … }', or compute the value fi… | 5 | 12 | 1 | 37 | 55 |
| 5606 | this code calls ista 'offer'; declare it 'ista fn' (§9.1). | 0 | 38 | 1 | 12 | 51 |
| 5025 | A Mock&lt;fn(String, String) -> Unit> must be used: keep it in a variable, or release an owning variable with 'drop'. | 2 | 28 | 7 | 1 | 38 |
| 5022 | 'await' is allowed only inside an async function. | 0 | 0 | 14 | 16 | 30 |
| 5503 | 'result' names several functions, or a generic one: use it where a function type is expected. | 5 | 4 | 0 | 18 | 27 |
| 5230 | This is a second holder of a value that a call it runs copies while 'out' still holds it: write clone(…) around it, so a clone causes the copy (§7.2). | 3 | 20 | 4 | 0 | 27 |
| 5026 | A top-level const needs a value compile time computes: literals, lambdas, named functions, other constants, `annotation` calls, and tuples, structs, enum variants, arrays and maps built from them. | 0 | 11 | 3 | 13 | 27 |
| 5207 | 'told' is a const, so no part of it can change. | 3 | 9 | 12 | 0 | 24 |
| 2012 | A block on one line separates its statements with ';'; a single expression needs no braces. | 7 | 6 | 1 | 10 | 24 |
| 4014 | '_' holds a value without a name, so it can't be read. | 0 | 3 | 15 | 6 | 24 |
| 5504 | 'length' is a method: call it, or wrap the call in a lambda. | 0 | 13 | 0 | 10 | 23 |
| 5400 | This 'match' doesn't handle _; add a case, or end with 'case _'. | 0 | 18 | 1 | 2 | 21 |
| 2009 | This line's indentation matches no enclosing block. | 0 | 4 | 2 | 12 | 18 |
| 5616 | a constant is simple code, so it can't hold Future&lt;String?, Ista>, of kind ista (§9.1). | 1 | 3 | 1 | 12 | 17 |
| 5016 | '[]' isn't defined for Unit and Range. | 0 | 11 | 6 | 0 | 17 |
| 5612 | An unmarked 'async fn' with type parameters has no kind for its future to take; write 'live async fn' or 'ista async fn', or 'K async fn' with 'K in Persistence' among its type parameters (§9.2). | 0 | 9 | 1 | 6 | 16 |
| 5013 | Computed&lt;Fetched&lt;Array&lt;Row&lt;Device>>>> has no field 'value'. | 3 | 7 | 2 | 3 | 15 |
| 5220 | '*' and '->' read the value behind a shared struct, and a Ticket isn't one (§10.2). | 2 | 5 | 8 | 0 | 15 |
| 2141 | A trailing 'fn' declares at least one parameter; a lambda taking none is written in braces, 'g { … }' (§6.5). | 1 | 9 | 4 | 0 | 14 |
| 5134 | Field 'catalog: Page&lt;Role>' isn't within Page&lt;String>, so { catalog: Page&lt;Role>, desk: Page&lt;Role> } doesn't meet { [_]: Page&lt;String> } (§8.1). | 0 | 2 | 5 | 5 | 12 |
| 5105 | This 'trim' takes the same parameter types as another; overloads must differ. | 0 | 0 | 1 | 11 | 12 |

## Why answers failed

Tuning tasks only.

### claude-opus-5-6 · guide

- app-approval 1, refused: error 3000: No module is named '/std/reactive'.
- app-approval 2, refused: error 3000: No module is named '/lib/reactive/reactive'.
- app-approval 3, refused: error 4000: 'using' is not declared.
- app-form 1, refused: error 4000: 'view' is not declared. (and 3 more)
- app-form 2, refused: error 3000: No module is named '/std/signals'.
- app-form 3, refused: error 4000: 'context' is not declared.
- app-list 1, refused: error 3000: No module is named '/lib/reactive/reactive'. (and 1 more)
- app-list 2, refused: error 4000: 'view' is not declared. (and 2 more)
- app-list 3, refused: error 3000: No module is named '/lib/reactive/reactive'. (and 1 more)
- write-the-tests 1, failed: waitlist: offer › the next one's turn comes after 2 hours, not before: expected ["Ann: Seat A1 is free","Ben: Seat A1 is free"], found ["Ann: Seat A1 is free"] (and 2 more)
- write-the-tests 2, failed: waitlist: offer › the next one's turn comes after 2 hours, not before: expected ["Ann","Bob"], found ["Ann"] (and 2 more)
- write-the-tests 3, failed: waitlist: offer › each has 2 hours, then the next one's turn comes: expected ["ann","bob"], found ["ann"] (and 1 more)

### claude-opus-5-6 · none

- app-approval 1, refused: error 4000: 'using' is not declared. (and 2 more)
- app-approval 2, refused: error 4000: 'context' is not declared. (and 8 more)
- app-approval 3, refused: error 4000: 'using' is not declared. (and 8 more)
- app-change 1, refused: error 4009: Module 'std:runtime' exports no 'sleep'.
- app-change 2, refused: error 4009: Module 'std:time' exports no 'sleep'.
- app-change 3, refused: error 3000: No module is named '/std/async'.
- app-form 1, refused: error 3000: No module is named 'std/reactive'.
- app-form 2, refused: error 4000: 'using' is not declared. (and 3 more)
- app-form 3, refused: error 5103: No function 'state' is visible here. (and 3 more)
- app-list 1, refused: error 3000: No module is named '/lib/reactive/reactive'. (and 1 more)
- app-list 2, refused: error 3000: No module is named 'std/reactive'. (and 1 more)
- app-list 3, refused: error 3000: No module is named 'reactive'. (and 1 more)
- app-rules 1, refused: error 5104: Event has no static function 'from'. (and 5 more)
- app-rules 2, refused: error 2013: Only declarations can stand at the top level of a module. (and 41 more)
- app-rules 3, refused: error 5104: Event has no static function 'from'. (and 8 more)
- deadline 1, refused: error 4009: Module 'std:time' exports no 'sleep'. (and 2 more)
- deadline 2, refused: error 5103: No function 'sleep' is visible here. (and 2 more)
- deadline 3, refused: error 3000: No module is named '/std/async'.
- generic-container 1, refused: error 2012: A block on one line separates its statements with ';'; a single expression needs no braces. (and 27 more)
- generic-container 2, refused: error 2012: A block on one line separates its statements with ';'; a single expression needs no braces. (and 10 more)
- generic-container 3, refused: error 5004: 'add' takes 2 arguments, found 3. (and 11 more)
- json-intake 1, refused: error 2013: Only declarations can stand at the top level of a module. (and 9 more)
- json-intake 2, refused: error 5012: 'Result' is not a struct. (and 99 more)
- json-intake 3, refused: error 3000: No module is named 'std:json'. (and 10 more)
- write-the-tests 1, refused: error 4009: Module 'std:testing' exports no 'expect'. (and 5 more)
- write-the-tests 2, refused: error 4009: Module 'std:testing' exports no 'clock'. (and 4 more)
- write-the-tests 3, refused: error 5026: A top-level const needs a value compile time computes: literals, lambdas, named functions, other constants, `annotation` calls, and tuples, structs, enum variants, arrays and maps built fr… (and 9 more)

### deepseek/deepseek-v4.1-flash-1214 · guide

- app-approval 1, refused: its reply was cut off before it answered
- app-approval 2, refused: error 4000: 'gap' is not declared. (and 9 more)
- app-approval 3, refused: error 3000: No module is named '/lib/appkit/state'. (and 1 more)
- app-change 1, refused: error 5019: 'any' is not a type. (and 1 more)
- app-change 2, failed: buying something › asks again after three days: it waits again (and 1 more)
- app-change 3, failed: buying something › withdraws a request on hold: it is withdrawn
- app-form 1, refused: error 5508: Only a function named as a value takes type arguments, and 'Node' names none (§8.1). (and 3 more)
- app-form 2, refused: error 5103: No function 'state' is visible here. (and 8 more)
- app-form 3, refused: error 2001: Expected an expression, found 'const'. (and 12 more)
- app-list 1, refused: its reply was cut off before it answered
- app-list 2, refused: error 4009: Module 'devices.ista' exports no 'DeviceList'. (and 3 more)
- app-list 3, refused: error 4009: Module '../../../../examples/hosted-app/uikit/uikit.ista' exports no 'field'. (and 4 more)
- app-registration 1, refused: its reply was cut off before it answered
- app-registration 2, refused: error 5001: Expected Map&lt;R, String>, found Array&lt;String>. (and 17 more)
- app-rules 1, refused: error 5207: 'matched' is a const, so no part of it can change. (and 2 more)
- app-rules 2, refused: error 5207: 'rows' is a parameter, so no part of it can change. (and 5 more)
- app-rules 3, refused: error 5207: 'matching' is a const, so no part of it can change. (and 3 more)
- deadline 1, refused: error 5005: Every branch must agree on one type: this one is Unit, the others Outcome. (and 1 more)
- generic-container 1, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- generic-container 2, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- generic-container 3, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- json-intake 2, failed: taking orders in › refuses an order with no lines: expected {"_type":"Err","error":{"_type":"Empty"}}, found {"_type":"Err","error":{"_type":"UnknownCoupon","code":"nope"}} (and 1 more)
- json-intake 3, failed: taking orders in › adds up an order: expected 299, found 300
- write-the-tests 1, refused: error 5025: A Result&lt;Int, String> must be used: match it, pass its Err on with '?', keep it in a variable, or discard it explicitly with '_ ='. (and 17 more)
- write-the-tests 2, refused: its reply was cut off before it answered
- write-the-tests 3, failed: it holds no test

### deepseek/deepseek-v4.1-flash-1214 · none

- app-approval 1, refused: error 4009: Module '../../../../examples/hosted-app/ista/appkit/views/show.ista' exports no 'ViewSetup'. (and 17 more)
- app-approval 2, refused: error 3000: No module is named '/.registry/loan'. (and 14 more)
- app-approval 3, refused: its reply was cut off before it answered
- app-change 1, refused: error 4000: 'Hours' is not declared.
- app-change 2, refused: error 4000: 'sleep' is not declared.
- app-change 3, refused: error 5104: Status has no static function 'OnHold'. (and 3 more)
- app-form 1, refused: error 5917: Function 'askBooking' needs a body or a module-level @AliasFor declaration (§6.1). (and 9 more)
- app-form 2, refused: error 5917: Function 'askBooking' needs a body or a module-level @AliasFor declaration (§6.1). (and 3 more)
- app-form 3, refused: error 5917: Function 'bookingView' needs a body or a module-level @AliasFor declaration (§6.1). (and 2 more)
- app-list 1, failed: the tests don't compile with it: hidden/devices-page.test.ista:2:33: error 4009: Module 'devices-page.ista' exports no 'devicesPage'. 2 \| from '/pkg/devices-page' import devicesPage, listDevices, take…
- app-list 2, refused: error 3000: No module is named '/devices.ista'. (and 31 more)
- app-list 3, refused: error 2013: Only declarations can stand at the top level of a module. (and 27 more)
- app-registration 1, refused: error 4012: Type names are PascalCase: 'catalog'. (and 23 more)
- app-registration 2, refused: error 3000: No module is named './library.ista'. (and 17 more)
- app-registration 3, refused: error 3000: No module is named '/library'. (and 14 more)
- app-rules 1, refused: error 5214: String has no field or method 'to_lowercase'. (and 49 more)
- app-rules 2, refused: error 5917: Function 'rulesSpace' needs a body or a module-level @AliasFor declaration (§6.1). (and 1 more)
- app-rules 3, refused: error 4000: 'var' is not declared. (and 156 more)
- deadline 1, refused: error 3000: No module is named 'invoices.ista'. (and 3 more)
- deadline 2, refused: error 5013: Int has no field 'toText'. (and 11 more)
- deadline 3, refused: error 4009: Module 'std:runtime' exports no 'timeout'. (and 16 more)
- generic-container 1, refused: error 5917: Function 'bagOf' needs a body or a module-level @AliasFor declaration (§6.1). (and 21 more)
- generic-container 2, refused: error 5917: Function 'bagOf' needs a body or a module-level @AliasFor declaration (§6.1). (and 4 more)
- generic-container 3, refused: error 5917: Function 'bagOf' needs a body or a module-level @AliasFor declaration (§6.1). (and 1 more)
- json-intake 1, refused: error 2013: Only declarations can stand at the top level of a module. (and 30 more)
- json-intake 2, refused: error 2013: Only declarations can stand at the top level of a module. (and 3 more)
- json-intake 3, failed: the tests don't compile with it: hidden/orders.test.ista:1:27: error 4009: Module 'orders.ista' exports no 'importAll'. 1 \| from '/pkg/orders' import importAll, Line, Order, readOrder, Refusal, totalC…
- write-the-tests 1, refused: error 2013: Only declarations can stand at the top level of a module. (and 136 more)
- write-the-tests 2, refused: error 3000: No module is named '/waitlist'. (and 49 more)
- write-the-tests 3, refused: error 2013: Only declarations can stand at the top level of a module. (and 87 more)

## What was measured

| What | Tokens | Hash |
| --- | --- | --- |
| setup guide | 9797 | 87e91fde |
| setup none | 0 | cf2e73b3 |
| the kit's declarations |  | fd705a57 |
| task app-approval |  | 4993cfa4 |
| task app-change |  | bcc1ce96 |
| task app-expense |  | 1f7df949 |
| task app-form |  | c2b59221 |
| task app-list |  | cf462437 |
| task app-registration |  | 00d54551 |
| task app-rules |  | 2114e7e0 |
| task app-schedule |  | cccb9502 |
| task deadline |  | fab6eda9 |
| task expression-parser |  | c2094311 |
| task fan-out |  | 93b1b92f |
| task generic-container |  | 8b23ace4 |
| task json-intake |  | fea2f5a7 |
| task write-the-tests |  | 16f0c169 |
