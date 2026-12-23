# Istalang

**A typed language for programs that wait.** A function can pause for days, survive a crash or a restart, and carry on from the same line. It is saved at every `await`.

[Documentation](https://istalang.com) · [Quickstart](https://istalang.com/start/quickstart/) · [Why Istalang](https://istalang.com/start/why-istalang/) · [Agent skill](skills/istalang/SKILL.md)

```ista title="expense.ista"
from '/std/inbox' import Inbox
from '/std/time' import * as time

struct Expense { id: String, person: String, cents: Int }
enum Answer { Approved, Rejected(reason: String) }

extern fn askManager(expense: Expense)                   # your application supplies these two
extern fn pay(id: String, person: String, cents: Int) -> Result<String>

ista const answers = Inbox.create<Answer>()
ista fn answer(given: Answer): answers.send(given)       # called when the manager presses a button

ista async fn reimburse(expense: Expense) -> String:
  askManager(expense)
  const given = await select:                            # saved here, for days if need be
    case answers.receive() as given: given
    case time.delay(5d): return "nobody answered"
  match given:
    case Rejected(reason): `rejected: ${reason}`
    case Approved:
      match pay(expense.id, expense.person, expense.cents):
        case Ok(receipt): `paid: ${receipt}`
        case Err(error): `the payment failed: ${error.message}`
```

Elsewhere this is a status column, a queue, a scheduled job that looks for overdue rows, and a handler that finds the right one. Here it is one function, and you can read it from top to bottom.

## Install

You need Node.js 22.18 or later.

```sh
npm i -D istalang
npx ista init
```

One package brings the compiler, the runtime, the test runner, the formatter and the language server. The [quickstart](https://istalang.com/start/quickstart/) has a program killed and carried on in a few minutes.

## Why a language

You can add a workflow library to the language you know. It leaves you rules to remember, which that language's compiler can't check. Istalang makes them part of the language:

- **Waiting is part of the program.** In a loop, in a `match`, for a person or a date. It is saved and loaded again, never replayed, so you can read the clock or draw a random number anywhere.
- **The app and its workflow are one program.** Screens and the process behind them share types and functions, so they can't disagree.
- **Code reaches only what you give it.** There are no files, no network and no environment variables in the language. A program calls what your application supplies, and you can limit its work and its size.
- **Mistakes show before anything runs.** A forgotten case, an ignored failure and a value that can't be saved are compile errors. For a coding agent, that is a fast loop.
- **Weeks are tested in moments.** Tests move a fake clock, replace outside calls, and can crash at every `await`.
- **What waits is cleaned up.** A timer or a request that loses a race is withdrawn by itself.
- **Deploys don't break running work.** An instance stays on the version it started with, beside the new one. One that meets a bug freezes at its last save, to be retried or ended.
- **It lives in your stack.** It compiles to JavaScript, runs in Node.js or a browser, and saves to a store you choose.

Each has a limit. [Why Istalang](https://istalang.com/start/why-istalang/) gives them, and says when not to use it: when nothing waits, for heavy computation, or if you can't take on a young language.

## What it believes

- **You see where a program is saved.** `await` is the only place it can stop, and `ista` or `live` says whether what is there is saved or kept in memory.
- **Values are copied, sharing is written.** Nobody changes your data behind your back. A type says when something is shared.
- **Failures are values, bugs stop the work.** A function that can fail returns a `Result`. A panic freezes the instance and undoes nothing you had saved.
- **It should look familiar.** The syntax is close to Python's. The types will not surprise you if you know TypeScript, Kotlin or Rust.

## How it compares

| | You write | To continue after a crash | You run |
| --- | --- | --- | --- |
| **Istalang** | its own language | loads the saved program, and goes on from its last `await` | your own process and a store |
| **Temporal** | [a library in your language](https://docs.temporal.io/encyclopedia/temporal-sdks) | [replays](https://docs.temporal.io/workflow-definition) the workflow's code, which must be deterministic | [the Temporal Service](https://docs.temporal.io/temporal-service) and your workers |
| **Restate** | [a library in your language](https://docs.restate.dev/) | [replays a journal](https://docs.restate.dev/concepts/durable_execution) of the steps it finished | [the Restate server](https://docs.restate.dev/references/architecture) and your services |
| **DBOS** | [a library in your language](https://docs.dbos.dev/architecture) | runs [the workflow, which must be deterministic](https://docs.dbos.dev/typescript/tutorials/workflow-tutorial), from its last finished step | [your own process and Postgres](https://docs.dbos.dev/architecture) |
| **AWS Step Functions** | [a state machine in JSON](https://docs.aws.amazon.com/step-functions/latest/dg/concepts-amazon-states-language.html) | in a Standard workflow, [the service saves the state between steps](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html) | [nothing: it is a service of AWS](https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html) |
| **Camunda** | [a BPMN diagram](https://docs.camunda.io/docs/components/modeler/bpmn/bpmn-primer/) | [its engine](https://docs.camunda.io/docs/components/zeebe/technical-concepts/internal-processing/) keeps where the process stands | the engine [on your servers](https://docs.camunda.io/docs/self-managed/about-self-managed/), or [their cloud](https://docs.camunda.io/docs/components/saas/saas/) |

Istalang has no hosted service and no dashboard, and its workflows are written in one language. If you need one of those, take an engine that has it. [Coming from a workflow engine](https://istalang.com/coming-from/workflow-engines/) compares them idea by idea.

## For coding agents

Models have seen little Istalang. [The skill](skills/istalang/SKILL.md) ships in the package and teaches it in about 5,800 tokens. We measure it on 14 tasks, from small functions to apps with screens, asked three times each, nine for DeepSeek with the skill. An answer passes when its hidden tests do, after at most three rounds of corrections. We improved the skill with 10 of the tasks, and kept 4 aside that it never saw:

| Answers that passed | With nothing | With the skill's main file |
| --- | --- | --- |
| Claude Opus 5.6, the 10 tasks | 4 of 30 | 30 of 30 |
| Claude Opus 5.6, the 4 kept aside | 0 of 12 | 12 of 12 |
| DeepSeek V4.1 Flash, the 10 tasks | 1 of 30 | 50 of 90 |
| DeepSeek V4.1 Flash, the 4 kept aside | 0 of 12 | 7 of 36 |

[Set up your coding agent](https://istalang.com/start/coding-agents/) shows how to install it. The full results are in [the benchmark's report](scripts/skill-bench/reports/skill.md), and those with nothing in [the first one](scripts/skill-bench/reports/skill-first.md).

## Work on Istalang

```sh
npm install
npm run verify   # typecheck, lint, test, build
```

- [`docs/spec/`](docs/spec/README.md): the language's specification
- [`docs/arch/architecture.md`](docs/arch/architecture.md): how the toolchain is organized
- [`AGENTS.md`](AGENTS.md): conventions for contributors, human or agent

## License

[Apache-2.0](LICENSE), with Swift's runtime library exception for the parts of Istalang that a compiled program carries.
