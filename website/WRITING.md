---
description: how a page of the docs teaches a human reader — its prose, its shape by kind of page, and what a draft is judged by — read before writing or rewriting a docs page; the rewriting process gives it to the models
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [website, docs, writing]
---

# How to write a docs page

## The reader

A beginner. They have written small programs in some language, so they know variables, functions, loops and calling a function with arguments. That is all you may count on. They have not run a server for real users, written code that waits for days, or thought about what happens when a program is killed halfway. Types, async code, queues, timeouts, handlers and hosts are new or vague to them. English may be their second language.

They are not slow, they are new. Teach them the way a patient teacher does at a whiteboard: begin with an everyday situation, take one small step at a time, and make sure each step stands before the next one leans on it. Never write "of course", "obviously" or "as you know", and never use a word from this field before you have said in everyday words what it means.

They read from top to bottom the first time, and come back later to find one thing. An experienced programmer should also be able to read the page: clear for a beginner is not childish.

They can follow code when somebody walks them through it, but code alone teaches them only what this one program does. They come to the page for what code can't say: what problem this solves, how to picture it, why it works this way, when to use it, and what goes wrong.

## Explain, then show, then explain what was shown

This is the main rule. The text carries the page, and the code illustrates it. A reader who skips every code block should still learn the idea.

Around each example:

1. **Before it,** say what situation we are in and what the code is going to do about it.
2. **Show it.** One new idea per example, as short as it can be while still doing something believable.
3. **After it,** walk through it. Point at the lines by the names in them, and explain each piece of syntax the page hasn't used before. Say what happens when it runs, in order, and what would happen if the important line were missing or different.

Two code blocks never follow each other without text between them that explains the first and leads to the second.

## Build understanding

- **Start from a situation anyone can picture.** "A customer has a week to decide, and on Wednesday the computer running your program restarts" comes before the word "commit". Let the reader want the feature before you name it.
- **Give a picture that predicts.** After a good explanation the reader can guess what a program they haven't seen would do. A timeline told in words often works: "It is Monday, and … On Tuesday the server restarts. …"
- **One idea at a time, each on top of the last.** Don't use an idea before its section. Define a term in plain words where it first appears, then keep to that one term.
- **Always say why.** A rule without its reason is forgotten or misapplied. Say what the rule protects from, or what would go wrong without it.
- **Compare with everyday life or simple code,** where it helps: a bookmark, a queue at a counter, saving a game. Then say where the comparison stops being true.
- **Answer the question they have at that moment.** After each paragraph, ask what a careful reader would now wonder or misunderstand, and deal with it there.
- **Keep one story through the page** where you can: the same order, the same customer. New examples cost the reader effort.
- **Say when not to use it,** and what to use instead.

## Diagrams

Draw one where the idea is about time, order, or who talks to whom, and a picture shows at a glance what takes a paragraph to say. One or two on a page that needs them, none on a page that doesn't. A diagram never replaces the explanation: the text before it says what to look for, and the text after it says what it shows.

- Write it in a ` ```mermaid ` fence: `sequenceDiagram` for who tells whom and when, `flowchart LR` or `flowchart TD` for steps, choices and what happens on which day, `stateDiagram-v2` for the states something moves through.
- At most about eight boxes or messages. The text is narrow, so a `flowchart LR` holds three or four boxes with short words: draw anything longer downwards, with `flowchart TD`. Labels are a few plain words, the same words as the text uses, in quotes where they hold punctuation. No other kinds, and no colours, styles, subgraphs or `init` lines: the site has its own.

## Prose

- Whole sentences in connected paragraphs of two to five sentences. Each sentence follows from the one before: use "because", "so", "but", "for example", "that is why".
- Plain words, active voice, present tense, "you". Short sentences are good; clipped ones, that only state a fact and stop, are not. Vary the length.
- Lists are for things that are parallel: steps, options, rules to look up. Never cut an explanation into bullets.
- A table is for looking things up or comparing, never for teaching something the first time.
- No filler ("it is worth noting", "simply", "just", "powerful", "seamless"), no hype, no jokes that need explaining, no rhetorical questions in a row, no summary that repeats the page. Don't use dashes to pack two sentences into one.
- Don't comment on the page itself ("in this section we will"). Say the thing.
- Headings say what the reader learns or does: "Outside calls can happen twice", not "Extern semantics".

## Shape, by kind of page

**Concept** (`concepts/`, about 1,200 to 2,000 words of text). Gives an understanding. Open with the problem in a concrete situation, then the idea in a few sentences, then a first example walked through in time. Then the consequences, one section each, with their reasons: what you may rely on, what surprises, where the limits are. End with how to choose, and where to go next.

**Tutorial** (`tutorials/`, about 1,800 to 3,000 words). Teaches by building one thing that works. Open with what we will build, what it does when it runs, and what the reader will know afterwards. The site numbers each `##` as a step, so don't write the number, and make closing sections such as "Where to go next" the only ones that aren't steps. Give each step a reason to exist before its code. Show the finished program whole at the end. After each piece of code, explain the parts that are new, and what the program can do now that it couldn't before. Where the reader can run something, say what they should see and what it means. Explain each new idea only as far as this step needs it, and link to its concept page. End with what they have learnt and what to try changing.

**Reference** (`reference/`, about 1,000 to 1,800 words). For looking something up, but written so that a beginner who lands on it learns the thing. Open with what it is and when you would want it, in everyday words, then one complete example, explained. Then a section for each aspect, each with its rule in a full sentence, its reason, and a small example where the rule isn't obvious. Cover every form and every rule the references give to someone writing programs, in the order a reader needs them. Rules of the same kind may stand in a list, in whole sentences.

**How-to** (`how-to/`, about 500 to 1,200 words). Solves one task for someone in the middle of it. Open with the task and the short answer. Then the steps, each explained: what it does, and what to change for your case. Then what goes wrong in practice and how to notice, and the choices with their costs.

**Coming from** (`coming-from/`, about 1,000 to 1,600 words). For someone who knows another language or engine well. Begin with the way of thinking that changes. For each difference: what they would write there, what they write here, and why it differs. Warn about what looks the same and isn't.

These lengths leave out code. They are what such pages usually need, not a target: stop when the reader has what they came for.

## True

- Every fact comes from the references or the current page. Where they disagree, the references win. Where they don't say, leave it out. Never guess how something behaves.
- Some facts on the current page have no source among the references, such as a measured output, a command, a link to another site or a fact about another product. Keep those as they are, and don't extend them.
- Show output only where the current page has that output.
- Don't lose a fact, warning or link of the current page that a reader needs.
- Leave out how the compiler and runtime are built, section numbers of the specification, and paths in the repository. Say what the user meets.
- Never mention these instructions, the references, or an earlier version of the page.

## The format

- Markdown. No HTML and no components. The title stands above the text already, and so does the description, so don't repeat either. Headings start at `##`.
- Link to other pages by path with the last slash, `/how-to/reminders/`, from words that say what is there. Link only to pages in the list you are given.
- A note is for something that hurts if missed, two or three at most: a line `:::caution[Watch out]`, the text, a line `:::`. `:::note` is for an aside.
- A fence says what its code is, and each is compiled:

| Fence | The code is |
| --- | --- |
| ` ```ista ` | a whole file: declarations only |
| ` ```ista statements ` | lines inside an `ista async fn` (`statements live`: inside a live one) |
| ` ```ista error 5025 ` | refused, with exactly that one error code; the compiler's message is shown below it for you |
| ` ```ista title="leave.ista" ` | shown under that name; a name ending in `.test.ista` makes it a test file, the only kind that may import `/std/testing` |
| ` ```mermaid ` | a diagram |
| ` ```text `, ` ```sh `, ` ```js `, ` ```json ` | not compiled |

- An example sees what earlier `ista` examples on the page declare and import. A later one may not declare a name again with another meaning. What the page uses without showing goes in the setup file: externs and small types only, never something the reader needs to understand the example.
- `::program{file="approval/leave.ista" part="decide"}` alone on a line shows that part of a tested program, titled by its file. Use the files and parts there are (a part lies between `# part: name` and `# end`). Don't copy such code into a fence, and don't invent a part.
