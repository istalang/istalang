---
description: how models did on the skill benchmark with the setups root — read before editing the skill, or quoting its results
owner: tech-lead
status: active
applies_to: skills/istalang
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [benchmark, skill]
---

# Skill benchmark

168 attempts, 9 samples asked of each task. Spent through OpenRouter so far, over every run: $0.8805.

## By model and setup

| Model and setup | Attempts | Passed first try | Passed | Repairs | Tokens in | Tokens out | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| deepseek/deepseek-v4.1-flash-1214 · root | 126 | 8 % | 45 % | 1.8 | 36855 | 2923 | $0.1478 |
| claude-opus-5-6 · root | 42 | 90 % | 100 % | 0.1 | 17784 | 3196 | — |

## By task

Answers that passed, of the attempts kept.

| Task | Set | deepseek/deepseek-v4.1-flash-1214 · root | claude-opus-5-6 · root |
| --- | --- | --- | --- |
| app-form | tuning | 7/9 | 3/3 |
| app-approval | tuning | 2/9 | 3/3 |
| app-list | tuning | 0/9 | 3/3 |
| app-registration | tuning | 7/9 | 3/3 |
| app-change | tuning | 4/9 | 3/3 |
| app-rules | tuning | 8/9 | 3/3 |
| deadline | tuning | 7/9 | 3/3 |
| json-intake | tuning | 7/9 | 3/3 |
| generic-container | tuning | 8/9 | 3/3 |
| write-the-tests | tuning | 0/9 | 3/3 |
| app-expense | held out | 0/9 | 3/3 |
| app-schedule | held out | 5/9 | 3/3 |
| fan-out | held out | 2/9 | 3/3 |
| expression-parser | held out | 0/9 | 3/3 |

## Errors met

Each error the compiler reported in an answer to a tuning task, repairs included.

| Error | Such as | deepseek/deepseek-v4.1-flash-1214 · root | claude-opus-5-6 · root | All |
| --- | --- | --- | --- | --- |
| 4000 | 'waitlist' is not declared. | 176 | 0 | 176 |
| 2001 | Expected ',', a line break or ')', found ':'. | 151 | 0 | 151 |
| 5001 | Expected Action&lt;E>?, found Reply. | 128 | 0 | 128 |
| 5103 | No function 'text' is visible here. | 122 | 0 | 122 |
| 2130 | A label stands only before 'for' or 'while' (§11.1). | 99 | 0 | 99 |
| 5214 | Instance&lt;String?> has no field or method 'idle'. | 87 | 0 | 87 |
| 2008 | This line is indented deeper than the block it belongs to. | 67 | 0 | 67 |
| 2013 | Only declarations can stand at the top level of a module. | 57 | 0 | 57 |
| 5501 | The type of 'person' can't be inferred: the function type expected here takes only 0 parameter(s). | 38 | 0 | 38 |
| 2039 | ',' separates the items of a list: write ';' between statements on one line, or put each on its own line (§2.1). | 32 | 0 | 32 |
| 4009 | Module '../../../../examples/hosted-app/uikit/uikit.ista' exports no 'column'. | 29 | 0 | 29 |
| 3000 | No module is named '/lib/reactives'. | 29 | 0 | 29 |
| 5011 | 'Service' is not a value. | 29 | 0 | 29 |
| 5554 | 'computed' needs a 'ReactiveSetup' context, and the nearest 'view' provided here is a 'ReactiveRunner' context's (§6.1). | 24 | 0 | 24 |
| 5013 | Unit has no field 'people'. | 22 | 0 | 22 |
| 5952 | A mock's target must name a function: a lambda or a variable has no identity to replace, and a variant is built where it is called. | 19 | 0 | 19 |
| 5100 | Can't infer 'R' for 'Page'; give the type arguments explicitly. | 17 | 0 | 17 |
| 1002 | Unterminated string literal: strings end on the line they start. | 17 | 0 | 17 |
| 5004 | 'idle' takes 1 argument, found 0. | 15 | 0 | 15 |
| 5558 | '_keeper' writes no 'using' clause, and its calls need 'view' as 'ReactiveScope' ('state') and as '_Tracking' ('comment'): write its clause, or provide 'view' nearer one of them (§6.1). | 14 | 0 | 14 |
| 5207 | 'matched' is a const, so no part of it can change. | 10 | 0 | 10 |
| 4011 | Enum 'Status' has no variant 'OnHold'. | 9 | 0 | 9 |
| 5837 | A struct type gives each field its type: '[_]' and an entry's relation belong to a shape, which braces are where a condition stands (§8.1). | 9 | 0 | 9 |
| 5104 | Status has no static function 'OnHold'. | 7 | 0 | 7 |
| 5180 | 'item' is kept after the call, which its parameter doesn't say: write 'esc item', or keep a clone(item) (§6.1). | 7 | 0 | 7 |
| 5230 | This is a second holder of a value that a call it runs copies while 'left' still holds it: write clone(…) around it, so a clone causes the copy (§7.2). | 7 | 0 | 7 |
| 5002 | No 'join' takes (&Unit, String). | 6 | 0 | 6 |
| 5503 | 'spawn' names several functions, or a generic one: use it where a function type is expected. | 6 | 0 | 6 |
| 5508 | Only a function named as a value takes type arguments, and 'Bag' names none (§8.1). | 6 | 0 | 6 |
| 5134 | Field 'addBook: Service&lt;Role>' isn't within Service&lt;String>, so { addBook: Service&lt;Role>, borrow: Service&lt;Role> } doesn't meet { [_]: Service&lt;String> } (§8.1). | 6 | 0 | 6 |
| 5215 | '_closed' takes argument 1 by reference: write '&' before it. | 6 | 0 | 6 |
| 2012 | A block on one line separates its statements with ';'; a single expression needs no braces. | 5 | 0 | 5 |
| 5005 | Every branch must agree on one type: this one is FollowerReply, the others KeeperReply. | 5 | 0 | 5 |
| 5647 | The function taken here is sendable, so it can't share the 'let' 'list': put its value in a 'const' first (§7.4). | 5 | 0 | 5 |
| 4006 | 'update' is imported twice. | 4 | 0 | 4 |
| 5560 | '_asking' needs 'view' (_Tracking) of its context, which View&lt;P, E> doesn't give: pass it where a function type gives 'view', or provide 'view' inside it with 'Using{view: …}' (§6.1, §6.4). | 4 | 0 | 4 |
| 4003 | 'matched' was declared in a block that has ended. | 4 | 0 | 4 |
| 5015 | 'title' is given twice. | 4 | 0 | 4 |
| 4013 | Expected a camelCase value or field name, found 'ReplyWithdraw'. | 3 | 0 | 3 |
| 5400 | This 'match' doesn't handle Row&lt;Stock>; add a case, or end with 'case _'. | 3 | 0 | 3 |

## Why answers failed

Tuning tasks only.

### deepseek/deepseek-v4.1-flash-1214 · root

- app-approval 1, failed: borrowing equipment › lends, taking from the stock: the follower sees it was lent (and 2 more)
- app-approval 2, refused: error 5558: '_keeper' writes no 'using' clause, and its calls need 'view' as 'ReactiveScope' ('state') and as '_Tracking' ('comment'): write its clause, or provide 'view' nearer one of them (§6.1). (and 5 more)
- app-approval 3, refused: error 4000: 'name' is not declared. (and 7 more)
- app-approval 4, refused: error 5103: No function 'computed' is visible here. (and 6 more)
- app-approval 6, refused: error 5558: '_ask' writes no 'using' clause, and its calls need 'view' as 'ReactiveScope' ('state') and as '_Tracking' ('comment'): write its clause, or provide 'view' nearer one of them (§6.1). (and 7 more)
- app-approval 7, refused: error 5001: Expected Action&lt;E>?, found Computed&lt;KeeperReply>. (and 3 more)
- app-approval 8, refused: error 5214: Future&lt;Acted&lt;KeeperReply>, Ista> has no field or method 'next'. (and 7 more)
- app-change 2, refused: error 4000: 'Hold' is not declared. (and 2 more)
- app-change 5, failed: buying something › withdraws a request on hold: it is withdrawn
- app-change 7, refused: error 4011: Enum 'Did' has no variant 'Hold'. (and 4 more)
- app-change 8, failed: buying something › holds a request, asking nobody meanwhile: expected 0, found 1 (and 1 more)
- app-change 9, refused: error 5021: 'typeof' names the type of a value a module declares: a constant, a context or extern constant, or a function neither generic nor overloaded, then fields read on it (§5.2); 'follow' is non…
- app-form 7, failed: booking a room › gives what the person sent: Nothing to fill is labelled "Room" ; it shows {"_type":"Page","actions":[],"back":[],"children":[{"_type":"Stack","align":{"_type":"Stretch"},"children":[{… (and 2 more)
- app-form 8, failed: booking a room › gives what the person sent: expected 0, found 1
- app-list 1, refused: error 5001: Expected fn() -> Children&lt;Node&lt;E>>, found Computed&lt;Array&lt;Node&lt;PageAction>>>. (and 1 more)
- app-list 2, refused: error 5001: Expected Node&lt;Never>, found Node&lt;Request>.
- app-list 3, refused: error 4000: 'Computed' is not declared. (and 1 more)
- app-list 4, refused: error 5214: String has no field or method 'compare'. (and 1 more)
- app-list 5, refused: error 5001: Expected View&lt;P, E>, found sendable fn(esc _Props) using ReactiveSetup -> Node&lt;Never>. (and 1 more)
- app-list 6, refused: error 5001: Expected fn() -> Children&lt;Node&lt;Never>>, found inert fn() -> Array&lt;Computed&lt;Array&lt;Node&lt;Reply>>>>. (and 1 more)
- app-list 7, failed: the tests don't compile with it: hidden/devices-page.test.ista:2:33: error 4009: Module 'devices-page.ista' exports no 'devicesPage'. 2 \| from '/pkg/devices-page' import devicesPage, listDevices, take…
- app-list 8, refused: error 5554: 'filtered' needs a 'ReactiveRunner' context, and the nearest 'view' provided here is a 'ReactiveSetup' context's (§6.1).
- app-list 9, failed: the devices page › filters as one types: the camera isn't (and 1 more)
- app-registration 2, failed: registering the library › tells the platform what the app is: No mock replaces /lib/contract/app.addRole, which a test's host would implement. (and 2 more)
- app-registration 4, refused: error 4000: 'title' is not declared. (and 13 more)
- app-rules 6, failed: the tests don't compile with it: hidden/rules.test.ista:2:31: error 4009: Module 'rules.ista' exports no 'find'. 2 \| from '/pkg/rules' import act, find \| ^^^^ 1 error, 0 warnings.
- deadline 5, failed: approving an invoice › pays once approved: expected {"_type":"Paid","receipt":"r-1"}, found null (and 2 more)
- deadline 9, failed: approving an invoice › pays nothing once rejected: expected {"_type":"Rejected","reason":"twice"}, found {"_type":"Expired"} (and 2 more)
- generic-container 5, failed: running it: it ran out of memory or crashed
- json-intake 2, failed: taking orders in › adds up an order: expected 299, found 300
- json-intake 9, failed: the tests don't compile with it: hidden/orders.test.ista:28:12: error 5606: 'readsAnOrder' calls ista 'readOrder'; declare it 'ista fn' (§9.1). 28 \| assertEq(readOrder(textOf(good, `"TEN"`)), Ok(order…
- write-the-tests 1, failed: its tests pass on the broken module 'waits-one-hour'
- write-the-tests 2, failed: waitlist › offer tells in order and gives the first who accepts: The test waits past its timeout: test at /std/testing:99:5, test at /pkg/waitlist.test:52:12, test at /std/prelude:720:18, test/1 at /p… (and 2 more)
- write-the-tests 3, failed: waitlist › offer tells the first person and takes them: The test waits past its timeout: test at /std/testing:99:5, test at /pkg/waitlist.test:54:12, test at /std/prelude:720:18, test/1 at /pkg/waitli… (and 3 more)
- write-the-tests 4, failed: waitlist › offer gives the first accept and passes over refusals: expected [["ada","Seat 7 is free"],["bo","Seat 7 is free"]], found [["ada","Seat 7 is free"]] (and 1 more)
- write-the-tests 5, failed: waitlist › offer tells in order and gives the first who accepts: expected [["ada","Seat A1 is free"],["bo","Seat A1 is free"]], found [["ada","Seat A1 is free"]] (and 3 more)
- write-the-tests 6, failed: waitlist › offer tells the people in order and returns the first who accepts: expected [["ada","Seat 7 is free"],["bo","Seat 7 is free"]], found [["ada","Seat 7 is free"]] (and 2 more)
- write-the-tests 7, failed: waitlist › offer goes in order and skips refusals: The test waits past its timeout: test at /std/testing:99:5, test at /pkg/waitlist.test:53:12, test at /std/prelude:720:18, test/1 at /pkg/waitlist:33… (and 3 more)
- write-the-tests 8, failed: waitlist › offer tells in order and gives the first taker: The test waits past its timeout: test at /std/testing:99:5, test at /pkg/waitlist.test:45:12, test at /std/prelude:720:18, test/1 at /pkg/wai… (and 3 more)
- write-the-tests 9, failed: waitlist › offer skips who refuses at once: The test waits past its timeout: test at /std/testing:99:5, test at /pkg/waitlist.test:43:12, test at /std/prelude:720:18, test/1 at /pkg/waitlist:33:19, te… (and 4 more)

### claude-opus-5-6 · root

None did.

## What was measured

| What | Tokens | Hash |
| --- | --- | --- |
| setup root | 5785 | 4fc0b5cd |
| the kit's declarations |  | 6aad7041 |
| task app-approval |  | 8e38bb7e |
| task app-change |  | 61921e74 |
| task app-expense |  | 6988f729 |
| task app-form |  | ef3f8e88 |
| task app-list |  | 0075a287 |
| task app-registration |  | f316426c |
| task app-rules |  | 2114e7e0 |
| task app-schedule |  | 9497109c |
| task deadline |  | cbc66b0e |
| task expression-parser |  | c2094311 |
| task fan-out |  | 93b1b92f |
| task generic-container |  | 8b23ace4 |
| task json-intake |  | fea2f5a7 |
| task write-the-tests |  | 34053852 |
