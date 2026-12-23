---
title: Run a program in the browser
description: How a program runs inside a web page, from the build to the page that shows it. A tea timer is the example, and the page plays the part of its host.
references:
  - website/programs/timer/timer.ista
  - website/programs/timer/page.html
  - website/programs/timer/page.mjs
  - src/live/program.ts
  - src/runtime/host/boundary/host-natives.ts
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/15-concurrency/04-select.md
  - src/runtime/store.ts
next:
  - how-to/node-host
  - tools/runtime-api
---

A built program is a JavaScript module, so a page can import it like any other. The page is then its [host](/concepts/host/). This tea timer counts down and can be stopped:

::program{file="timer/timer.ista"}

The program knows no HTML. It tells the page what to show, and waits until a button is pressed. It is [live](/concepts/durable-and-live/) code, which waits in memory, because a countdown on a page needs no saving.

## Set it up

You need a folder with the `ista` package, Vite to serve the page, and two small packages:

```sh
mkdir tea && cd tea
npm init -y
npm install ista buffer util
npm install -D vite
npx ista init
mkdir builds
```

`buffer` and `util` stand in for two parts of Node.js that the runtime uses and a browser doesn't have. `util` also reads a setting of Node.js, so Vite must fill in its value:

```js title="vite.config.mjs"
export default { define: { 'process.env.NODE_DEBUG': 'false' } };
```

Put the program in `timer.ista` and build it. `--release` leaves out names and line numbers, for a smaller file:

```sh
npx ista build timer.ista --out builds/timer.mjs --release
```

## The page's part

`index.html` has a place for the text and two buttons:

::program{file="timer/page.html"}

`page.mjs` gives the program its two functions and starts it:

::program{file="timer/page.mjs"}

- **`show`** answers at once.
- **`pressed`** answers later, when somebody clicks. `call.resolver()` gives it `resolve`, which answers, and `onCancel`, which is told if the program stops waiting first.

`onCancel` matters here. While the program counts, it also waits for "stop". When `brew` returns, it lets go of `stopped`, and `onCancel` takes the listener off the button. Without that, each round would leave one behind.

Run `npx vite`, open the address it prints, and press **Start**.

`timer.start` gives a promise of how the program ended. This one runs until the page is closed. For one that ends, the [JavaScript API](/tools/runtime-api/) lists the outcomes: `finished`, `failed` or `unsettled`.

## What ends with the page

Everything `start` runs is in memory. That includes durable code the program calls, so closing the page or loading it again ends it.

- **To keep a half-filled form,** run the program with `ista/runtime` and a [store of your own](/how-to/own-store/) over `localStorage`. It works in a browser too, but it is larger.
- **Work that matters** belongs on the server, with only its screen in the page. [A form that drives a workflow](/tutorials/interactive-form/) is built that way.

## Another bundler

Any other bundler needs the same two things under its own names: the packages `buffer` and `util` for the modules so called, and a value for `process.env.NODE_DEBUG`. The browser's console, or the bundler, tells which one is missing:

| Message | Missing |
| --- | --- |
| `Could not resolve "buffer"`, or `Module "buffer" has been externalized` | the packages |
| `process is not defined` | the setting |
