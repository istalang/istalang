---
description: how a page of the docs explains its subject briefly to someone new to it — its parts, prose, length and format — read before writing or rewriting a docs page; the rewriting process gives it to the models
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [website, docs, writing]
---

# How to write a docs page

Short, and to the point. A page answers these, usually in this order:

1. **What it is, and when it is used.** This is the description, the line under the title (below).
2. **What problem it solves.** The text opens with it, in one short paragraph: what goes wrong, or what you would have to write, without it. No story, no scene, and no repeating of the description.
3. **How it works.** The few rules that let the reader predict what a program will do, each with its reason in a clause: "because …", "so …".
4. **An example, explained.** One believable program, then what its important lines do and what happens when it runs.
5. **What surprises.** What people get wrong, what goes wrong by itself, and what to do about it.

These five are what a page answers, **never its headings**. A reader who opens three pages must not see one template. So:

- No heading names one of the five: not "Gotchas", "Pitfalls", "How it works", "The problem", "Example" or anything like them. A heading says what its section says about this subject: "A losing receive keeps its message", "Time stands still inside a segment".
- Put each surprise where it belongs. Most stand in the section of the rule they come from, as a sentence, a list item or a caution. A section of its own is for one surprise large enough to need it, under its own name.
- The parts take the form the subject asks for. A small page may answer three of them in one paragraph. A page about one rule needs one heading, a page about five forms needs five. The order may change where the subject reads better so.

A page has no closing links and no summary: the site adds the list of next pages itself, from the page's front matter. Links inside the text stand where a reader needs them.

Every sentence tells the reader something they need and don't have yet; cut any that doesn't.

## The description

One or two sentences under the title, also shown in search results and in lists of pages, where it stands alone. It tells the reader what the thing is and when they would want it. It describes; it never gives an order.

- Begin with the subject and a verb that says what it is or does: "`select` is an expression that …", "A commit is …", "An inbox is …". Never with a command such as "Wait for", "Build", "Use", "Set", "Learn".
- Then say what it is for: "It is for …", "It fits when …", "A workflow needs it to …".
- For a how-to or a tutorial, say what the page covers and what comes out of it: "How a workflow stops waiting after a fixed time, using a timer beside the thing it waits for.", "A leave request that waits days for its manager, built and tested step by step."
- Plain text, at most 200 characters, no Markdown.

| Instead of                                                                    | Write                                                                                                                                                                  |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wait for several things at once. The first to happen decides which case runs. | An expression that waits for several things at once and runs the code of the first to happen. It is for deadlines, reminders and any wait that something else may end. |
| Give each piece of work a time limit.                                         | How a workflow gives a piece of work a time limit, and what happens to the work when the time is up.                                                                   |

The same holds for the text: describe what things are and do. An instruction belongs only where the reader has a step to carry out, or where a surprise needs an answer.

## The language's name, and the word `ista`

The language is called **Ista**. "Istalang" is short for "the Ista language", and appears only in two addresses: the site istalang.com, and the GitHub organisation in github.com/istalang/ista. Never write "Istalang" for the language. The npm package is `ista`: it holds the `ista` command, and a host imports from it, as in `ista/runtime`.

In the language, `ista` is also a word you write: the mark of durable code. The capital letter and the backticks keep the two apart, together with the noun that follows:

| Meaning | Write | Not |
| --- | --- | --- |
| The language, and what is written in it | Ista; an Ista program; Ista's types; in Ista | Istalang; `Ista`; ista |
| The mark on a function, constant or async function | an `ista` function; an `ista const`; an `ista async fn`; the mark `ista`; a function marked `ista` | an Ista function; an ista function; `ista` alone where a noun should follow |
| What such functions are, taken together | durable code | `ista` code, which reads as "code in Ista" |
| The command-line tool | the `ista` command; `ista check` | Ista check; the Ista CLI |
| The type of what durable code waits for | the type `Ista`, as in `Future<String, Ista>` | Ista without backticks |
| Files | an `.ista` file; `package.ista` | an Ista file, where the ending matters |
| The package | the `ista` package | the Ista package |

- "Ista function" is never right: every function in the language is one, and a reader would take it for an `ista` function.
- Don't start a sentence with `ista`. Write "The mark `ista` says …".
- Titles and descriptions have no backticks. There the lowercase word always has its noun: "The ista command", "What an ista function is".

## The reader

Someone who can write small programs but is new to this subject, and maybe to English. They want to understand it and get back to work.

They read the docs in order: the start, the concepts, the tutorials, then the language reference. That order (`src/docs/page-list.ts`) goes from the whole to its parts, so a page may use what the pages before it taught, and nothing only a later page explains. Where it must touch such a thing, it says in a clause what it is and links there. How-to and tools pages come after all of those. So:

- Say in a few plain words what a term means where it first appears ("an inbox, a queue of messages inside the program"), then use that one term. Don't assume async code, queues, timers, or handlers are known.
- Explain syntax that differs from common languages, once, in a clause. Don't explain what any programmer knows: variables, loops, strings, what a function's argument is.
- A page may link to another for a term it only touches, in place of explaining it.

## Explain, but briefly

- **The text explains, the code shows.** Code never stands without a sentence before it, saying what it does, and an explanation after it. That explanation takes the two to five things worth knowing, not every line.
- **One example per idea,** as small as it can be and still be believable. Build on one example through the page where that saves words. An idea the reader gets from the sentence alone needs no example.
- **Say a thing once.** Don't announce it, restate it in other words, or sum it up at the end. A diagram and a paragraph don't tell the same thing twice.
- **Give the reason, not the history.** One clause is usually enough. A rule without a reason is forgotten.
- **Concrete beats general,** in a sentence, not a scene: "If the process stops on day two, the timer still ends on day five."
- **Comparisons with everyday life** only where one phrase makes it click. Never develop them.
- **Leave out rare cases.** A concept or tutorial links to the reference for them. A reference page has them, one sentence or list item each.

## Diagrams

Draw one where the idea is about time, order, or who talks to whom, and the picture saves a paragraph. Most pages need none, some need one. A sentence before it says what it shows; don't walk through it afterwards.

- Write it in a ` ```mermaid ` fence: `sequenceDiagram` for who tells whom and when, `flowchart LR` or `flowchart TD` for steps, choices and what happens on which day, `stateDiagram-v2` for the states something moves through.
- At most about six boxes or messages. The text is narrow, so a `flowchart LR` holds three or four boxes with short words: draw anything longer downwards, with `flowchart TD`. Labels are a few plain words, the same words as the text uses, in quotes where they hold punctuation. No other kinds, and no colours, styles, subgraphs or `init` lines: the site has its own.

## Prose

The word for each thing, the page that explains each term, and the shop that examples are taken from are in `WORDS-AND-EXAMPLES.md`.

- Whole sentences in short paragraphs, two to four sentences each, joined by "because", "so", "but". Not clipped notes, and not long chains of clauses.
- Plain words, active voice, present tense, "you".
- Lists for parallel things: options, steps, rules. An item is a sentence or two; it may begin with its point in bold.
- No filler ("it is worth noting", "simply", "just", "powerful"), no hype, no rhetorical questions, no talk about the page itself ("in this section").
- No dashes joining two sentences.
- Headings are short and say what is there: "Outside calls can repeat". A page of a few hundred words needs two to five.

## Shape, by kind of page

Word counts leave out code. They are limits, not targets: shorter is better when nothing needed is missing. Two pages are longer, since each builds a whole thing that no part of is useful alone: `tutorials/interactive-form` and `how-to/node-host`. Another may pass its limit a little, never to say more than was asked.

- **Concept** (`concepts/`, at most 600 words): what the five questions above ask.
- **Reference** (`reference/`, at most 700 words): the problem in two or three sentences and one explained example. Then every form and rule the references give to someone writing programs, grouped under headings, each with a small example only where the sentence isn't enough.
- **Tutorial** (`tutorials/`, at most 1,000 words): open with what the program does and what building it teaches, in two or three sentences. Each `##` is a step, and the site numbers it, so don't write the number. A step says why it is needed in a sentence, shows its code, and explains what is new in it. Say what the reader should see when they run something. Show the finished program whole at the end.
- **How-to** (`how-to/`, at most 500 words): when this comes up and the short answer first, then the code, what to change for your case, and what goes wrong.

## True

- Every fact comes from the references or the current page. Where they disagree, the references win. Where they don't say, leave it out. Never guess how something behaves.
- Some facts on the current page have no source among the references, such as a measured output, a command, a link to another site or a fact about another product. Keep those as they are, and don't extend them.
- Show output only where the current page has that output.
- Don't lose a warning of the current page, nor a fact or link that a reader needs.
- Leave out how the compiler and runtime are built, section numbers of the specification, and paths in the repository. Say what the user meets.
- Never mention these instructions, the references, or an earlier version of the page.

## The format

- Markdown. No HTML and no components. The title and the description stand above the text already, so don't repeat either. Headings start at `##`.
- Link to other pages by path with the last slash, `/how-to/reminders/`, from words that say what is there. Link only to pages in the list you are given.
- A note is for something that hurts if missed, one or two at most: a line `:::caution[Watch out]`, the text, a line `:::`. `:::note` is for an aside.
- A fence says what its code is, and each is compiled:

| Fence                                          | The code is                                                                                                             |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| ` ```ista `                                    | a whole file: declarations only                                                                                         |
| ` ```ista statements `                         | lines inside an `ista async fn` (`statements live`: inside a live one)                                                  |
| ` ```ista error 5025 `                         | refused, with exactly that one error code; the compiler's message is shown below it for you                             |
| ` ```ista title="leave.ista" `                 | shown under that name; a name ending in `.test.ista` makes it a test file, the only kind that may import `/std/testing` |
| ` ```mermaid `                                 | a diagram                                                                                                               |
| ` ```text `, ` ```sh `, ` ```js `, ` ```json ` | not compiled                                                                                                            |

- An example sees what earlier `ista` examples on the page declare and import. A later one that declares a name again replaces it, and is refused if that breaks an earlier example, so give it another name. `error` examples and test files give nothing on. What the page uses without showing goes in the setup file: externs and small types only, never something the reader needs to understand the example.
- `::program{file="approval/leave.ista" part="decide"}` alone on a line shows that part of a tested program, titled by its file. Use the files and parts there are (a part lies between `# part: name` and `# end`). Don't copy such code into a fence, and don't invent a part.
