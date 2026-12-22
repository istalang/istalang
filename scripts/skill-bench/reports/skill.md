---
description: how models did on the skill benchmark with the setups guide, none, root, skill — read before editing the skill, or quoting its results
owner: tech-lead
status: active
applies_to: skills/istalang
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [benchmark, skill]
---

# Skill benchmark

336 attempts, 3 samples asked of each task. Spent through OpenRouter so far, over every run: $1.8378.

## By model and setup

| Model and setup | Attempts | Passed first try | Passed | Repairs | Tokens in | Tokens out | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| claude-opus-5-6 · guide | 42 | 50 % | 57 % | 1.3 | 57959 | 6957 | — |
| claude-opus-5-6 · none | 42 | 0 % | 10 % | 2.9 | 48168 | 10472 | — |
| claude-opus-5-6 · root | 42 | 81 % | 98 % | 0.2 | 17185 | 3176 | — |
| claude-opus-5-6 · skill | 42 | 88 % | 98 % | 0.1 | 17775 | 3011 | — |
| deepseek/deepseek-v4.1-flash-1214 · guide | 42 | 2 % | 14 % | 2.3 | 59419 | 4071 | $0.0725 |
| deepseek/deepseek-v4.1-flash-1214 · none | 42 | 0 % | 2 % | 2.9 | 32105 | 3814 | $0.0694 |
| deepseek/deepseek-v4.1-flash-1214 · root | 42 | 10 % | 40 % | 1.7 | 34254 | 3243 | $0.0578 |
| deepseek/deepseek-v4.1-flash-1214 · skill | 42 | 19 % | 40 % | 1.6 | 35967 | 2962 | $0.0588 |

## By task

Answers that passed, of the attempts kept.

| Task | Set | claude-opus-5-6 · guide | claude-opus-5-6 · none | claude-opus-5-6 · root | claude-opus-5-6 · skill | deepseek/deepseek-v4.1-flash-1214 · guide | deepseek/deepseek-v4.1-flash-1214 · none | deepseek/deepseek-v4.1-flash-1214 · root | deepseek/deepseek-v4.1-flash-1214 · skill |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| app-form | tuning | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 2/3 | 2/3 |
| app-approval | tuning | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 0/3 | 0/3 |
| app-list | tuning | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 0/3 | 0/3 |
| app-registration | tuning | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 | 1/3 | 1/3 | 1/3 |
| app-change | tuning | 3/3 | 0/3 | 3/3 | 3/3 | 1/3 | 0/3 | 1/3 | 1/3 |
| app-rules | tuning | 3/3 | 1/3 | 3/3 | 3/3 | 1/3 | 0/3 | 2/3 | 3/3 |
| deadline | tuning | 3/3 | 0/3 | 3/3 | 3/3 | 1/3 | 0/3 | 2/3 | 2/3 |
| json-intake | tuning | 3/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 2/3 | 3/3 |
| generic-container | tuning | 3/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 3/3 | 3/3 |
| write-the-tests | tuning | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 0/3 | 0/3 |
| app-expense | held out | 0/3 | 0/3 | 2/3 | 2/3 | 0/3 | 0/3 | 0/3 | 0/3 |
| app-schedule | held out | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 3/3 | 2/3 |
| fan-out | held out | 3/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 0/3 | 0/3 |
| expression-parser | held out | 3/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 1/3 | 0/3 |

## Errors met

Each error the compiler reported in an answer to a tuning task, repairs included.

| Error | Such as | claude-opus-5-6 · guide | claude-opus-5-6 · none | claude-opus-5-6 · root | claude-opus-5-6 · skill | deepseek/deepseek-v4.1-flash-1214 · guide | deepseek/deepseek-v4.1-flash-1214 · none | deepseek/deepseek-v4.1-flash-1214 · root | deepseek/deepseek-v4.1-flash-1214 · skill | All |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2001 | Expected ';', a line break or the end, found '{'. | 1 | 643 | 2 | 0 | 175 | 1085 | 68 | 35 | 2009 |
| 4000 | 'list' is not declared. | 49 | 911 | 0 | 0 | 349 | 543 | 85 | 49 | 1986 |
| 2008 | This line is indented deeper than the block it belongs to. | 11 | 443 | 0 | 0 | 72 | 835 | 63 | 3 | 1427 |
| 2013 | Only declarations can stand at the top level of a module. | 1 | 361 | 0 | 0 | 24 | 825 | 53 | 14 | 1278 |
| 5917 | Function 'readOrder' needs a body or a module-level @AliasFor declaration (§6.1). | 0 | 72 | 0 | 0 | 0 | 211 | 0 | 0 | 283 |
| 5001 | Expected Int, found Bool. | 4 | 21 | 0 | 0 | 77 | 37 | 42 | 27 | 208 |
| 2130 | A label stands only before 'for' or 'while' (§11.1). | 0 | 33 | 0 | 0 | 50 | 63 | 55 | 3 | 204 |
| 5103 | No function 'state' is visible here. | 0 | 64 | 0 | 0 | 52 | 17 | 44 | 21 | 198 |
| 2039 | ',' separates the items of a list: write ';' between statements on one line, or put each on its own line (§2.1). | 0 | 59 | 0 | 0 | 4 | 77 | 8 | 13 | 161 |
| 4009 | Module '../../../../examples/hosted-app/uikit/uikit.ista' exports no 'computed'. | 14 | 48 | 0 | 0 | 27 | 42 | 4 | 20 | 155 |
| 4005 | 'list' is already declared here. | 0 | 63 | 0 | 0 | 1 | 54 | 1 | 0 | 119 |
| 2140 | A short form makes one call later, all of it then: what it calls on and passes holds no call, 'await' or '?', and nothing follows the call. Write the code in braces, 'g { … }', or compute the value fi… | 0 | 0 | 0 | 0 | 0 | 112 | 1 | 6 | 119 |
| 5214 | Table&lt;Device> has no field or method 'query'. | 3 | 35 | 1 | 0 | 28 | 3 | 21 | 24 | 115 |
| 5606 | this code calls ista 'offer'; declare it 'ista fn' (§9.1). | 0 | 33 | 0 | 0 | 43 | 24 | 6 | 0 | 106 |
| 5022 | 'await' is allowed only inside an async function. | 0 | 33 | 0 | 0 | 31 | 31 | 1 | 0 | 96 |
| 3000 | No module is named '/std/reactive'. | 15 | 29 | 0 | 0 | 9 | 28 | 8 | 4 | 93 |
| 5026 | A top-level const needs a value compile time computes: literals, lambdas, named functions, other constants, `annotation` calls, and tuples, structs, enum variants, arrays and maps built from them. | 0 | 16 | 0 | 0 | 4 | 70 | 3 | 0 | 93 |
| 2009 | This line's indentation matches no enclosing block. | 0 | 5 | 0 | 0 | 3 | 73 | 3 | 0 | 84 |
| 5013 | Order has no field 'lines'. | 3 | 7 | 0 | 0 | 33 | 4 | 34 | 0 | 81 |
| 2142 | A condition ends with ':', so this '{ … }' is a trailing lambda given to the call before it: write ':' after the condition (§6.5, §11.1). | 0 | 7 | 0 | 0 | 0 | 69 | 0 | 0 | 76 |
| 2010 | Expected a body on the same line or an indented block, found the end of the line. | 0 | 7 | 0 | 0 | 2 | 66 | 0 | 0 | 75 |
| 5100 | Can't infer 'T' for 'Result.Err'; give the type arguments explicitly. | 0 | 29 | 0 | 0 | 8 | 9 | 6 | 13 | 65 |
| 4001 | 'sum' is not declared; declare it with 'let' first. | 0 | 29 | 0 | 0 | 4 | 31 | 0 | 0 | 64 |
| 5104 | FakeClock has no static function 'create'. | 8 | 17 | 0 | 0 | 5 | 8 | 17 | 0 | 55 |
| 5207 | 'list' is a const, so no part of it can change. | 3 | 2 | 0 | 0 | 24 | 4 | 5 | 15 | 53 |
| 5011 | 'None' is not a value. | 2 | 13 | 0 | 0 | 11 | 17 | 6 | 3 | 52 |
| 2018 | Only a variable or a shared struct's value ('*x'), a field, tuple element or index of one, or a tuple or struct of these can be assigned to. | 0 | 9 | 0 | 0 | 0 | 36 | 2 | 0 | 47 |
| 5503 | 'mock' names several functions, or a generic one: use it where a function type is expected. | 5 | 9 | 0 | 0 | 11 | 5 | 7 | 2 | 39 |
| 5025 | A Mock&lt;fn(String, String) -> Unit> must be used: keep it in a variable, or release an owning variable with 'drop'. | 0 | 26 | 0 | 0 | 1 | 1 | 1 | 1 | 30 |
| 5023 | 'await' waits on an awaitable, a type with an 'onAwait', not Unit. | 0 | 27 | 0 | 0 | 1 | 0 | 0 | 0 | 28 |
| 5609 | a lambda holds FakeClock, of kind ista; declare it 'ista fn' (§9.1). | 0 | 6 | 0 | 0 | 14 | 0 | 6 | 1 | 27 |
| 5611 | a lambda waits on Future&lt;Unit, Ista>, of kind ista; declare it 'ista async fn' (§9.1). | 0 | 5 | 0 | 0 | 22 | 0 | 0 | 0 | 27 |
| 5230 | This is a second holder of a value that a call it runs copies while 'left' still holds it: write clone(…) around it, so a clone causes the copy (§7.2). | 3 | 6 | 0 | 0 | 5 | 0 | 5 | 6 | 25 |
| 5014 | FakeClock needs a value for 'start'. | 8 | 11 | 0 | 0 | 1 | 3 | 2 | 0 | 25 |
| 5134 | Field 'reminders: { run: sendable ista async fn(Time) -> Unit, when: When }' isn't within Schedule, so { reminders: { run: sendable ista async fn(Time) -> Unit, when: When }, stocktake: { run: sendabl… | 0 | 3 | 0 | 0 | 8 | 2 | 8 | 3 | 24 |
| 5508 | Only a function named as a value takes type arguments, and 'Array' names none (§8.1). | 0 | 0 | 0 | 0 | 12 | 11 | 0 | 1 | 24 |
| 5616 | a constant is simple code, so it can't hold Future&lt;String?, Ista>, of kind ista (§9.1). | 0 | 0 | 0 | 0 | 0 | 24 | 0 | 0 | 24 |
| 2141 | A trailing 'fn' declares at least one parameter; a lambda taking none is written in braces, 'g { … }' (§6.5). | 0 | 8 | 0 | 0 | 7 | 6 | 0 | 2 | 23 |
| 5002 | No 'test' takes (String). | 0 | 9 | 0 | 0 | 7 | 3 | 0 | 4 | 23 |
| 2012 | A block on one line separates its statements with ';'; a single expression needs no braces. | 8 | 3 | 0 | 0 | 0 | 10 | 0 | 0 | 21 |

## Why answers failed

Tuning tasks only.

### claude-opus-5-6 · guide

- app-approval 1, refused: error 3000: No module is named '/lib/reactive/reactive'.
- app-approval 2, refused: error 3000: No module is named '/lib/reactive/reactive'.
- app-approval 3, refused: error 4000: 'using' is not declared. (and 2 more)
- app-form 1, refused: error 3000: No module is named '/std/reactive'.
- app-form 2, refused: error 3000: No module is named '/std/reactive'.
- app-form 3, refused: error 4000: 'using' is not declared. (and 3 more)
- app-list 1, refused: error 3000: No module is named '/lib/reactive/reactive'. (and 1 more)
- app-list 2, refused: error 4009: Module '../../../../examples/hosted-app/uikit/uikit.ista' exports no 'state'. (and 2 more)
- app-list 3, refused: error 4009: Module '../../../../examples/hosted-app/uikit/uikit.ista' exports no 'computed'. (and 2 more)
- write-the-tests 1, failed: waitlist: offer › each has 2 hours, then the next one's turn comes: The test waits past its timeout: test at /std/testing:99:5, test at /pkg/waitlist.test:112:5, test at /pkg/waitlist:31:19, test at /… (and 1 more)
- write-the-tests 2, failed: waitlist: offer › who refuses is passed over at once: expected ["ana","bo"], found ["ana"] (and 3 more)
- write-the-tests 3, failed: offer › each has 2 hours to reply, then the next one's turn comes: expected ["silent","mute"], found ["silent"] (and 2 more)

### claude-opus-5-6 · none

- app-approval 1, refused: error 3000: No module is named 'reactive'.
- app-approval 2, refused: error 3000: No module is named 'std/async'. (and 1 more)
- app-approval 3, refused: error 3000: No module is named 'time'. (and 2 more)
- app-change 1, refused: error 3000: No module is named '/std/async'.
- app-change 2, refused: error 4009: Module 'std:runtime' exports no 'sleep'.
- app-change 3, refused: error 3000: No module is named '/std/ista'.
- app-form 1, refused: error 4000: 'using' is not declared. (and 15 more)
- app-form 2, refused: error 3000: No module is named 'std/reactive'.
- app-form 3, refused: error 4000: 'context' is not declared.
- app-list 1, refused: error 3000: No module is named 'std/reactive'. (and 1 more)
- app-list 2, refused: error 3000: No module is named 'reactive'. (and 1 more)
- app-list 3, refused: error 3000: No module is named 'reactive'. (and 1 more)
- app-rules 1, refused: error 5215: 'assign' takes argument 1 by reference: write '&' before it. (and 12 more)
- app-rules 3, refused: error 5214: String has no field or method 'toLower'. (and 4 more)
- deadline 1, refused: error 4000: 'Task' is not declared.
- deadline 2, refused: error 4009: Module 'std:runtime' exports no 'delay'. (and 1 more)
- deadline 3, refused: error 3000: No module is named '/std/async'.
- generic-container 1, refused: error 2012: A block on one line separates its statements with ';'; a single expression needs no braces. (and 35 more)
- generic-container 2, refused: error 5214: Bag&lt;T> has no field or method 'add'. (and 12 more)
- generic-container 3, refused: error 5104: Bag has no static function 'from'. (and 37 more)
- json-intake 1, refused: error 3000: No module is named 'std:json'. (and 7 more)
- json-intake 2, refused: error 3000: No module is named 'json'. (and 7 more)
- json-intake 3, refused: error 5012: 'Result' is not a struct. (and 112 more)
- write-the-tests 1, refused: error 5014: FakeClock needs a value for 'start'. (and 14 more)
- write-the-tests 2, refused: error 5011: 'Suite' is not a value. (and 22 more)
- write-the-tests 3, refused: error 5014: FakeClock needs a value for 'start'. (and 16 more)

### claude-opus-5-6 · root

None did.

### claude-opus-5-6 · skill

None did.

### deepseek/deepseek-v4.1-flash-1214 · guide

- app-approval 1, refused: error 5103: No function 'state' is visible here.
- app-approval 2, refused: error 4000: 'Editable' is not declared. (and 1 more)
- app-approval 3, refused: error 5001: Expected Children&lt;Node&lt;Never>>, found Node&lt;String>. (and 2 more)
- app-change 1, refused: error 4000: 'time' is not declared.
- app-change 3, failed: buying something › holds a request, asking nobody meanwhile: expected 0, found 1
- app-form 1, refused: error 4000: 'ViewSetup' is not declared. (and 10 more)
- app-form 2, refused: error 4009: Module '../../../../examples/hosted-app/ista/appkit/views/show.ista' exports no 'ViewSetup'. (and 6 more)
- app-form 3, refused: error 4009: Module '../../../../examples/hosted-app/uikit/uikit.ista' exports no 'state'. (and 2 more)
- app-list 1, refused: error 5207: 'matched' is a const, so no part of it can change. (and 7 more)
- app-list 2, failed: the tests don't compile with it: hidden/devices-page.test.ista:2:33: error 4009: Module 'devices-page.ista' exports no 'devicesPage'. 2 \| from '/pkg/devices-page' import devicesPage, listDevices, take…
- app-list 3, refused: error 4009: Module '../../../../examples/hosted-app/uikit/uikit.ista' exports no 'Reactive'. (and 13 more)
- app-registration 1, refused: error 5134: Field 'addBook: Service&lt;Role>' isn't within Service&lt;String>, so { addBook: Service&lt;Role>, borrow: Service&lt;Role> } doesn't meet { [_]: Service&lt;String> } (§8.1). (and 1 more)
- app-registration 2, refused: error 5001: Expected { catalog: Page&lt;Role>, desk: Page&lt;Role> }, found Page&lt;Role>. (and 8 more)
- app-registration 3, refused: error 5134: Field 'addBook: { description: String, run: sendable ista async fn(Viewer) -> Unit, title: String, who: Who&lt;Role> }' isn't within Service&lt;String>, so { addBook: { description: String, run:… (and 1 more)
- app-rules 2, refused: error 5214: Unit has no field or method 'length'. (and 1 more)
- app-rules 3, refused: error 5207: 'out' is a const, so no part of it can change. (and 3 more)
- deadline 1, failed: approving an invoice › pays nothing once rejected: expected [["ada","Invoice i1: 4 days left"]], found [] (and 2 more)
- deadline 2, refused: error 4008: 'Step' is already a prelude name.
- generic-container 1, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- generic-container 2, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- generic-container 3, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- write-the-tests 1, refused: error 5300: An empty '[]' needs an expected type; annotate it, as in 'let xs: Array&lt;Int> = []'. (and 11 more)
- write-the-tests 2, refused: error 2001: Expected an expression, found 'let'. (and 40 more)
- write-the-tests 3, refused: error 5104: FakeClock has no static function 'from'. (and 25 more)

### deepseek/deepseek-v4.1-flash-1214 · none

- app-approval 1, refused: error 2001: Expected an expression, found 'import'. (and 141 more)
- app-approval 2, refused: its reply was cut off before it answered
- app-approval 3, refused: error 5917: Function 'commentOfStatus' needs a body or a module-level @AliasFor declaration (§6.1). (and 13 more)
- app-change 1, refused: error 4000: 'Hold' is not declared. (and 1 more)
- app-change 2, failed: buying something › asks again after three days: it waits again
- app-change 3, failed: buying something › approves and refuses as before: the buyer sees Approved (and 2 more)
- app-form 1, refused: error 5917: Function 'askBooking' needs a body or a module-level @AliasFor declaration (§6.1). (and 3 more)
- app-form 2, refused: error 5917: Function 'bookingView' needs a body or a module-level @AliasFor declaration (§6.1). (and 7 more)
- app-form 3, refused: error 5917: Function 'askBooking' needs a body or a module-level @AliasFor declaration (§6.1). (and 34 more)
- app-list 1, failed: the tests don't compile with it: hidden/devices-page.test.ista:2:33: error 4009: Module 'devices-page.ista' exports no 'devicesPage'. 2 \| from '/pkg/devices-page' import devicesPage, listDevices, take…
- app-list 2, refused: error 3000: No module is named '/devices'. (and 28 more)
- app-list 3, refused: error 5917: Function 'listDevices' needs a body or a module-level @AliasFor declaration (§6.1). (and 7 more)
- app-registration 2, refused: error 5001: Expected Map&lt;Role, String>, found Unit. (and 19 more)
- app-registration 3, refused: error 5020: 'App' takes 4 type arguments, found 1. (and 28 more)
- app-rules 1, refused: error 4000: 'public' is not declared. (and 14 more)
- app-rules 2, refused: error 2013: Only declarations can stand at the top level of a module. (and 54 more)
- app-rules 3, refused: error 5917: Function 'isClosed' needs a body or a module-level @AliasFor declaration (§6.1). (and 60 more)
- deadline 1, refused: error 4009: Module 'std:runtime' exports no 'tick'. (and 1 more)
- deadline 2, refused: error 2001: Expected ';', a line break or the end, found name 'days'. (and 8 more)
- deadline 3, failed: the tests don't compile with it: hidden/approval.test.ista:2:29: error 4009: Module 'approval.ista' exports no 'approveInvoice'. 2 \| from '/pkg/approval' import approveInvoice \| ^^^^^^^^^^^^^^ 1 error…
- generic-container 1, refused: error 2001: Expected ',', a line break or ')', found '='.
- generic-container 2, refused: error 5917: Function 'bagOf' needs a body or a module-level @AliasFor declaration (§6.1). (and 23 more)
- generic-container 3, refused: error 2001: Expected ':', found name 'entries'. (and 104 more)
- json-intake 1, refused: error 5917: Function 'readOrder' needs a body or a module-level @AliasFor declaration (§6.1). (and 32 more)
- json-intake 2, refused: error 5103: No function 'decode' is visible here. (and 85 more)
- json-intake 3, refused: error 5917: Function 'readOrder' needs a body or a module-level @AliasFor declaration (§6.1). (and 5 more)
- write-the-tests 1, refused: error 2013: Only declarations can stand at the top level of a module. (and 267 more)
- write-the-tests 2, refused: error 2013: Only declarations can stand at the top level of a module. (and 3 more)
- write-the-tests 3, refused: error 2013: Only declarations can stand at the top level of a module. (and 128 more)

### deepseek/deepseek-v4.1-flash-1214 · root

- app-approval 1, failed: borrowing equipment › ends once withdrawn: expected 0, found 1
- app-approval 2, failed: borrowing equipment › ends once withdrawn: expected 0, found 1
- app-approval 3, refused: its reply was cut off before it answered
- app-change 1, failed: buying something › holds a request, asking nobody meanwhile: expected 0, found 1 (and 1 more)
- app-change 2, failed: buying something › withdraws a request on hold: it is withdrawn
- app-form 3, failed: booking a room › gives what the person sent: Nothing to fill is labelled "Room" ; it shows {"_type":"Page","actions":[],"back":[],"children":[{"_type":"Stack","align":{"_type":"Stretch"},"children":[{… (and 2 more)
- app-list 1, refused: error 5207: 'matched' is a const, so no part of it can change. (and 3 more)
- app-list 2, refused: error 5001: Expected sendable fn(P) using ViewSetup -> Node&lt;E>, found sendable fn(esc DevicePageProps) using{ view: Scope } -> Node&lt;Never>. (and 2 more)
- app-list 3, refused: error 5554: 'current' needs a 'ReactiveRunner' context, and the nearest 'view' provided here is a 'ViewSetup' context's (§6.1).
- app-registration 1, refused: error 5001: Expected sendable ista async fn(Viewer) -> Unit, found sendable ista async fn(Viewer) -> Future&lt;Unit, Ista>. (and 7 more)
- app-registration 3, refused: error 5100: Can't infer 'R' for 'Page'; give the type arguments explicitly. (and 1 more)
- app-rules 2, failed: acting on a ticket › refuses what its status doesn't allow, changing nothing: expected "cy", found null (and 1 more)
- deadline 3, failed: approving an invoice › pays once approved: expected {"_type":"Paid","receipt":"r-1"}, found null (and 3 more)
- json-intake 1, refused: error 5207: 'refused' is a const, so no part of it can change.
- write-the-tests 1, failed: its tests pass on the broken module 'waits-one-hour'
- write-the-tests 2, failed: its tests pass on the broken module 'waits-one-hour'
- write-the-tests 3, failed: its tests pass on the broken module 'waits-one-hour'

### deepseek/deepseek-v4.1-flash-1214 · skill

- app-approval 1, failed: borrowing equipment › lends, taking from the stock: expected 0, found 1 (and 1 more)
- app-approval 2, refused: error 5409: Row&lt;Stock>? is optional: reach inside it with '?.' (§10.4). (and 1 more)
- app-approval 3, refused: error 2140: A short form makes one call later, all of it then: what it calls on and passes holds no call, 'await' or '?', and nothing follows the call. Write the code in braces, 'g { … }', or compute … (and 1 more)
- app-change 1, failed: buying something › withdraws a request on hold: it is withdrawn
- app-change 2, failed: buying something › withdraws a request on hold: it is withdrawn
- app-form 1, failed: booking a room › gives what the person sent: Nothing to fill is labelled "Room" ; it shows {"_type":"Page","actions":[],"back":[],"children":[{"_type":"Stack","align":{"_type":"Stretch"},"children":[{… (and 2 more)
- app-list 1, refused: error 4009: Module '../../../../examples/hosted-app/ista/appkit/views/show.ista' exports no 'Fetched'. (and 17 more)
- app-list 2, refused: error 5207: 'out' is a const, so no part of it can change. (and 2 more)
- app-list 3, refused: its reply was cut off before it answered
- app-registration 1, refused: error 2001: Expected an entry: 'key: value', a name, '...value', '- item' or a struct comprehension, found name 'Role'. (and 2 more)
- app-registration 3, refused: error 5100: Can't infer 'R' for 'Who'; give the type arguments explicitly.
- deadline 1, failed: approving an invoice › pays nothing once rejected: expected {"_type":"Rejected","reason":"twice"}, found {"_type":"Expired"} (and 2 more)
- write-the-tests 1, failed: its tests pass on the broken module 'waits-one-hour'
- write-the-tests 2, failed: its tests pass on the broken module 'waits-one-hour'
- write-the-tests 3, failed: waitlist timing › each has two hours to reply: The test waits on nothing that can wake it: test at /std/testing:99:5, test at /std/testing:235:27, test at /std/testing:399:3, test at /pkg/waitlist.tes…

## What was measured

| What | Tokens | Hash |
| --- | --- | --- |
| setup guide | 9797 | 961a008f |
| setup none | 0 | 2bc6e29e |
| setup root | 5136 | 1790bad1 |
| setup skill | 5136 | 0f4a2bce |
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
