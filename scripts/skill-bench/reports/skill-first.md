---
description: the first measured skill, before DeepSeek edited it, and the setups without a skill; how models did on the skill benchmark with the setups guide, none, root, skill — read before editing the skill, or quoting its results
owner: tech-lead
status: active
applies_to: skills/istalang
last_verified: 2026-12-22
last_updated: 2026-12-22
tags: [benchmark, skill]
---

# Skill benchmark

294 attempts, 3 samples asked of each task. Spent through OpenRouter so far, over every run: $1.8948.

## By model and setup

| Model and setup | Attempts | Passed first try | Passed | Repairs | Tokens in | Tokens out | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| claude-opus-5-6 · guide | 42 | 50 % | 57 % | 1.4 | 60096 | 7276 | — |
| claude-opus-5-6 · none | 42 | 0 % | 10 % | 2.9 | 47851 | 10379 | — |
| claude-opus-5-6 · root | 42 | 76 % | 95 % | 0.2 | 17923 | 3450 | — |
| claude-opus-5-6 · skill | 42 | 93 % | 98 % | 0.0 | 17402 | 3193 | — |
| deepseek/deepseek-v4.1-flash-1214 · guide | 42 | 0 % | 14 % | 2.3 | 58501 | 4033 | $0.0690 |
| deepseek/deepseek-v4.1-flash-1214 · none | 42 | 0 % | 2 % | 2.9 | 32120 | 3875 | $0.0661 |
| deepseek/deepseek-v4.1-flash-1214 · root | 42 | 7 % | 38 % | 1.8 | 35985 | 2922 | $0.0477 |

## By task

Answers that passed, of the attempts kept.

| Task | Set | claude-opus-5-6 · guide | claude-opus-5-6 · none | claude-opus-5-6 · root | claude-opus-5-6 · skill | deepseek/deepseek-v4.1-flash-1214 · guide | deepseek/deepseek-v4.1-flash-1214 · none | deepseek/deepseek-v4.1-flash-1214 · root |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| app-form | tuning | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 2/3 |
| app-approval | tuning | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 1/3 |
| app-list | tuning | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 0/3 |
| app-registration | tuning | 3/3 | 3/3 | 3/3 | 3/3 | 0/3 | 1/3 | 1/3 |
| app-change | tuning | 3/3 | 0/3 | 3/3 | 3/3 | 1/3 | 0/3 | 2/3 |
| app-rules | tuning | 3/3 | 1/3 | 3/3 | 3/3 | 1/3 | 0/3 | 3/3 |
| deadline | tuning | 3/3 | 0/3 | 3/3 | 3/3 | 1/3 | 0/3 | 2/3 |
| json-intake | tuning | 3/3 | 0/3 | 3/3 | 3/3 | 3/3 | 0/3 | 2/3 |
| generic-container | tuning | 3/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 2/3 |
| write-the-tests | tuning | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 0/3 |
| app-expense | held out | 0/3 | 0/3 | 1/3 | 2/3 | 0/3 | 0/3 | 0/3 |
| app-schedule | held out | 0/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 1/3 |
| fan-out | held out | 3/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 0/3 |
| expression-parser | held out | 3/3 | 0/3 | 3/3 | 3/3 | 0/3 | 0/3 | 0/3 |

## Errors met

Each error the compiler reported in an answer to a tuning task, repairs included.

| Error | Such as | claude-opus-5-6 · guide | claude-opus-5-6 · none | claude-opus-5-6 · root | claude-opus-5-6 · skill | deepseek/deepseek-v4.1-flash-1214 · guide | deepseek/deepseek-v4.1-flash-1214 · none | deepseek/deepseek-v4.1-flash-1214 · root | All |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2001 | Expected ';', a line break or the end, found '{'. | 1 | 574 | 0 | 0 | 101 | 1074 | 25 | 1775 |
| 4000 | 'Ticket' is not declared. | 49 | 911 | 0 | 0 | 164 | 460 | 45 | 1629 |
| 2013 | Only declarations can stand at the top level of a module. | 1 | 415 | 0 | 0 | 20 | 750 | 21 | 1207 |
| 2008 | This line is indented deeper than the block it belongs to. | 11 | 409 | 0 | 0 | 59 | 705 | 16 | 1200 |
| 5917 | Function 'readOrder' needs a body or a module-level @AliasFor declaration (§6.1). | 0 | 72 | 0 | 0 | 0 | 224 | 1 | 297 |
| 5103 | No function 'assert' is visible here. | 0 | 75 | 0 | 0 | 62 | 19 | 43 | 199 |
| 2009 | This line's indentation matches no enclosing block. | 0 | 88 | 0 | 0 | 2 | 69 | 0 | 159 |
| 2130 | A label stands only before 'for' or 'while' (§11.1). | 0 | 33 | 0 | 0 | 50 | 63 | 10 | 156 |
| 2039 | ',' separates the items of a list: write ';' between statements on one line, or put each on its own line (§2.1). | 0 | 59 | 0 | 0 | 9 | 78 | 6 | 152 |
| 5001 | Expected Int, found Bool. | 4 | 13 | 0 | 0 | 72 | 36 | 18 | 143 |
| 5214 | Instance&lt;String?> has no field or method 'idle'. | 12 | 37 | 0 | 0 | 29 | 4 | 60 | 142 |
| 4009 | Module '../../../../examples/hosted-app/uikit/uikit.ista' exports no 'computed'. | 14 | 29 | 0 | 0 | 25 | 39 | 11 | 118 |
| 5104 | FakeClock has no static function 'create'. | 41 | 48 | 0 | 0 | 9 | 12 | 7 | 117 |
| 5606 | this code calls ista 'offer'; declare it 'ista fn' (§9.1). | 0 | 54 | 0 | 0 | 1 | 41 | 0 | 96 |
| 3000 | No module is named '/std/reactive'. | 15 | 28 | 0 | 0 | 12 | 27 | 10 | 92 |
| 2010 | Expected a body on the same line or an indented block, found the end of the line. | 0 | 7 | 0 | 0 | 2 | 76 | 7 | 92 |
| 2142 | A condition ends with ':', so this '{ … }' is a trailing lambda given to the call before it: write ':' after the condition (§6.5, §11.1). | 0 | 7 | 0 | 0 | 0 | 79 | 0 | 86 |
| 4001 | '_timeouts' is not declared; declare it with 'let' first. | 0 | 29 | 0 | 0 | 0 | 56 | 0 | 85 |
| 5022 | 'await' is allowed only inside an async function. | 0 | 42 | 0 | 0 | 13 | 24 | 0 | 79 |
| 4005 | 'clock' is already declared here. | 0 | 53 | 0 | 0 | 1 | 14 | 0 | 68 |
| 5207 | 'list' is a const, so no part of it can change. | 3 | 9 | 0 | 0 | 37 | 14 | 3 | 66 |
| 5503 | 'test' names several functions, or a generic one: use it where a function type is expected. | 5 | 31 | 0 | 0 | 4 | 25 | 0 | 65 |
| 2140 | A short form makes one call later, all of it then: what it calls on and passes holds no call, 'await' or '?', and nothing follows the call. Write the code in braces, 'g { … }', or compute the value fi… | 0 | 2 | 0 | 0 | 0 | 63 | 0 | 65 |
| 5100 | Can't infer 'T' for 'Result.Err'; give the type arguments explicitly. | 0 | 29 | 0 | 0 | 15 | 9 | 10 | 63 |
| 2018 | Only a variable or a shared struct's value ('*x'), a field, tuple element or index of one, or a tuple or struct of these can be assigned to. | 0 | 9 | 0 | 0 | 0 | 43 | 1 | 53 |
| 5013 | Int has no field 'days'. | 3 | 14 | 0 | 0 | 31 | 3 | 1 | 52 |
| 5025 | A Mock&lt;fn(String, String) -> Unit> must be used: keep it in a variable, or release an owning variable with 'drop'. | 0 | 19 | 0 | 0 | 0 | 26 | 1 | 46 |
| 5026 | A top-level const needs a value compile time computes: literals, lambdas, named functions, other constants, `annotation` calls, and tuples, structs, enum variants, arrays and maps built from them. | 0 | 18 | 0 | 0 | 0 | 14 | 0 | 32 |
| 5014 | FakeClock needs a value for 'start'. | 20 | 3 | 0 | 0 | 0 | 3 | 4 | 30 |
| 5004 | 'idle' takes 1 argument, found 0. | 25 | 1 | 0 | 0 | 4 | 0 | 0 | 30 |
| 5508 | Only a function named as a value takes type arguments, and 'Who' names none (§8.1). | 0 | 0 | 0 | 0 | 12 | 11 | 4 | 27 |
| 5011 | 'Bool' is not a value. | 2 | 2 | 0 | 0 | 6 | 15 | 0 | 25 |
| 5616 | a constant is simple code, so it can't hold Future&lt;String?, Ista>, of kind ista (§9.1). | 0 | 18 | 0 | 0 | 1 | 6 | 0 | 25 |
| 4013 | Expected a camelCase value or field name, found 'DEADLINE_DAYS'. | 0 | 1 | 0 | 0 | 8 | 15 | 0 | 24 |
| 5400 | This 'match' doesn't handle _; add a case, or end with 'case _'. | 0 | 15 | 0 | 0 | 2 | 3 | 1 | 21 |
| 5219 | Only a shared struct is built with 'new', and FakeClock isn't one: drop the 'new' (§5.4). | 20 | 0 | 0 | 0 | 0 | 0 | 0 | 20 |
| 5609 | '_offered' holds Future&lt;Sent, Ista>, of kind ista; declare it 'ista fn' (§9.1). | 0 | 5 | 0 | 0 | 1 | 13 | 0 | 19 |
| 5134 | Field 'run: sendable ista async fn(Time) -> Unit' isn't within Schedule, so Schedule doesn't meet { [_]: Schedule } (§8.1). | 0 | 3 | 0 | 0 | 8 | 2 | 6 | 19 |
| 5230 | This is a second holder of a value that a call it runs copies while 'left' still holds it: write clone(…) around it, so a clone causes the copy (§7.2). | 3 | 6 | 0 | 0 | 5 | 0 | 3 | 17 |
| 2006 | A value given without a field name must be the only item in the braces. | 0 | 4 | 0 | 0 | 5 | 8 | 0 | 17 |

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
- write-the-tests 1, failed: waitlist: the offer › each has 2 hours, then the next one's turn comes: expected ["Ann","Ben"], found ["Ann"] (and 2 more)
- write-the-tests 2, failed: waitlist offers › the first who accepts gets the seat, a refusal passes at once: expected ["ann","bob"], found ["ann"] (and 5 more)
- write-the-tests 3, failed: waitlist: offer › each has 2 hours of their own to reply: expected ["ann","bob"], found ["ann"] (and 1 more)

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
- deadline 1, refused: error 5013: Int has no field 'days'.
- deadline 2, refused: error 5004: 'receive' takes 1 argument, found 2.
- deadline 3, refused: error 5118: 'receive' has no parameter named 'timeout' to name in a call.
- generic-container 1, refused: error 2012: A block on one line separates its statements with ';'; a single expression needs no braces. (and 35 more)
- generic-container 2, refused: error 5214: Bag&lt;T> has no field or method 'add'. (and 12 more)
- generic-container 3, refused: error 5104: Bag has no static function 'from'. (and 37 more)
- json-intake 1, refused: error 3000: No module is named 'std:json'. (and 7 more)
- json-intake 2, refused: error 3000: No module is named 'json'. (and 7 more)
- json-intake 3, refused: error 5012: 'Result' is not a struct. (and 112 more)
- write-the-tests 1, refused: error 4000: 'suite' is not declared. (and 8 more)
- write-the-tests 2, refused: error 5025: A Mock&lt;fn(String, String) -> Unit> must be used: keep it in a variable, or release an owning variable with 'drop'. (and 28 more)
- write-the-tests 3, refused: error 4000: 'suite' is not declared. (and 8 more)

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
- deadline 1, failed: approving an invoice › pays nothing once rejected: expected [["ada","Invoice i1: 4 days left"]], found [["ada","Invoice ${invoice.id}: ${daysLeft} days left"]] (and 1 more)
- deadline 3, refused: error 5005: Every branch must agree on one type: this one is Unit?, the others Outcome?. (and 1 more)
- generic-container 1, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- generic-container 2, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- generic-container 3, failed: the tests don't compile with it: hidden/bag.test.ista:65:24: error 5302: Bag&lt;String> isn't iterable: no 'iterate' takes it and returns a cursor, fn() -> Step&lt;T> (§8.4). 65 \| for (item, count) in bag: …
- write-the-tests 1, refused: error 5214: Instance&lt;String?> has no field or method 'idle'. (and 5 more)
- write-the-tests 2, refused: error 5104: FakeClock has no static function 'from'. (and 1 more)
- write-the-tests 3, refused: error 5616: a constant is simple code, so it can't hold (FakeClock,), of kind ista (§9.1). (and 8 more)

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
- deadline 1, refused: error 5917: Function 'approveInvoice' needs a body or a module-level @AliasFor declaration (§6.1). (and 73 more)
- deadline 2, refused: error 4009: Module 'std:time' exports no 'sleep'. (and 3 more)
- deadline 3, refused: error 5917: Function 'approveInvoice' needs a body or a module-level @AliasFor declaration (§6.1). (and 1 more)
- generic-container 1, refused: error 2001: Expected ',', a line break or ')', found '='.
- generic-container 2, refused: error 5917: Function 'bagOf' needs a body or a module-level @AliasFor declaration (§6.1). (and 23 more)
- generic-container 3, refused: error 2001: Expected ':', found name 'entries'. (and 104 more)
- json-intake 1, refused: error 5917: Function 'readOrder' needs a body or a module-level @AliasFor declaration (§6.1). (and 32 more)
- json-intake 2, refused: error 5103: No function 'decode' is visible here. (and 85 more)
- json-intake 3, refused: error 5917: Function 'readOrder' needs a body or a module-level @AliasFor declaration (§6.1). (and 5 more)
- write-the-tests 1, refused: error 2001: Expected an expression, found 'import'. (and 186 more)
- write-the-tests 2, refused: error 2046: 'ista' doesn't modify a struct (§2.2). (and 21 more)
- write-the-tests 3, refused: error 2013: Only declarations can stand at the top level of a module. (and 10 more)

### deepseek/deepseek-v4.1-flash-1214 · root

- app-approval 1, failed: borrowing equipment › asks the keepers while the asker follows: the follower sees what they asked for (and 3 more)
- app-approval 3, failed: borrowing equipment › lends, taking from the stock: Nothing to press is labelled "Lend" ; it shows {"_type":"Stack","align":{"_type":"Stretch"},"children":[{"_type":"Text","align":{"_type":"Start"},"l… (and 2 more)
- app-change 2, failed: buying something › holds a request, asking nobody meanwhile: expected 0, found 1
- app-form 2, refused: error 5100: Can't infer 'R' for 'Audience.Member'; give the type arguments explicitly.
- app-list 1, refused: error 5554: 'found' needs a 'ReactiveRunner' context, and the nearest 'view' provided here is a 'ReactiveSetup' context's (§6.1).
- app-list 2, refused: error 2001: Expected ':', found 'if'. (and 1 more)
- app-list 3, refused: error 5001: Expected fn() -> Children&lt;Node&lt;String>>, found inert fn() -> Computed&lt;Array&lt;Node&lt;RowId>>>.
- app-registration 1, refused: error 5508: Only a function named as a value takes type arguments, and 'Who' names none (§8.1). (and 3 more)
- app-registration 3, refused: error 5134: Field 'addBook: Service&lt;Role>' isn't within Service&lt;String>, so { addBook: Service&lt;Role>, borrow: Service&lt;Role> } doesn't meet { [_]: Service&lt;String> } (§8.1). (and 2 more)
- deadline 3, failed: approving an invoice › pays nothing once rejected: unreachable (and 2 more)
- generic-container 1, failed: the tests don't compile with it: hidden/bag.test.ista:23:16: error 5214: Bag&lt;String> has no field or method 'count'. 23 \| assertEq(bag.count("a"), 2) \| ^^^^^ hidden/bag.test.ista:24:16: error 5214: Ba…
- json-intake 1, failed: the tests don't compile with it: hidden/orders.test.ista:1:27: error 4009: Module 'orders.ista' exports no 'importAll'. 1 \| from '/pkg/orders' import importAll, Line, Order, readOrder, Refusal, totalC…
- write-the-tests 1, refused: error 5214: Instance&lt;String?> has no field or method 'idle'. (and 9 more)
- write-the-tests 2, failed: waitlist › each has two hours, then the next one's turn comes: The test waits on nothing that can wake it: test at /std/testing:99:5, test at /std/testing:235:27, test at /std/testing:399:3, test at /…
- write-the-tests 3, failed: waitlist › offer takes the first who accepts: The test waits past its timeout: test at /std/testing:99:5, test at /pkg/waitlist.test:63:12, test at /pkg/waitlist:33:19, test at /pkg/waitlist:41:5. (and 2 more)

## What was measured

| What | Tokens | Hash |
| --- | --- | --- |
| setup guide | 9797 | 961a008f |
| setup none | 0 | 2bc6e29e |
| setup root | 5196 | f98b879d |
| setup skill | 5196 | fae3b821 |
| the kit's declarations |  | fd705a57 |
| task app-approval |  | 4993cfa4 |
| task app-change |  | bcc1ce96 |
| task app-expense |  | 1f7df949 |
| task app-form |  | c2b59221 |
| task app-list |  | cf462437 |
| task app-registration |  | 00d54551 |
| task app-rules |  | 2114e7e0 |
| task app-schedule |  | cccb9502 |
| task deadline |  | cbc66b0e |
| task expression-parser |  | c2094311 |
| task fan-out |  | 93b1b92f |
| task generic-container |  | 8b23ace4 |
| task json-intake |  | fea2f5a7 |
| task write-the-tests |  | 34053852 |
