---
title: Run a program in the browser
description: Build the program to a module and import it in your page. The page is the host. It shows what the program says and tells it of clicks.
references:
  - website/programs/timer/timer.ista
  - website/programs/timer/page.html
  - website/programs/timer/page.mjs
  - src/live/program.ts
  - src/runtime/host/boundary/host-natives.ts
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/15-concurrency/04-select.md
  - src/runtime/store.ts
  - website/src/content/docs/concepts/durable-and-live.md
---

A built program is plain JavaScript, so it runs in a page like any other module. This tea timer counts down, and can be stopped:

::program{file="timer/timer.ista"}

The program knows no HTML. It says what to show, and asks to be told when a button is pressed.

## Set it up

```sh
mkdir tea && cd tea
npm init -y
npm install istalang buffer util
npm install -D vite
npx ista init
mkdir builds
```

`buffer` and `util` are small stand-ins for two parts of Node.js that the runtime uses. `util` also reads a setting of Node.js, so tell Vite its value in `vite.config.mjs`:

```js title="vite.config.mjs"
export default { define: { 'process.env.NODE_DEBUG': 'false' } };
```

Without these, the page fails as it loads.

Put the program in `timer.ista`, and build it:

```sh
npx ista build timer.ista --out builds/timer.mjs --release
```

`--release` leaves out names and lines, for a smaller file.

## The page is the host

`index.html`:

::program{file="timer/page.html"}

`page.mjs`:

::program{file="timer/page.mjs"}

- **`show`** answers at once.
- **`pressed`** answers later. `call.resolver()` gives you the two ends of that: `resolve` when it is clicked, and `onCancel` to stop listening.

`onCancel` matters here. The program waits for "stop" while it counts. When the time is over it no longer cares, so the listener must go. The program doesn't say so anywhere. `stopped` goes when `brew` returns, and the page is told.

Run it:

```sh
npx vite
```

Vite prints an address. Open it and press Start.

## What runs in a page

`program.start` runs [`live`](/concepts/durable-and-live/) code. It is gone when the page is closed, which is right for a screen.

It can also call durable code. That is then kept in memory, and ends with the page too. To keep a half-filled form across a reload, use the full runtime with a [store of your own](/how-to/own-store/) over `localStorage`, as you would on a server: `istalang/runtime` works in a browser as well. It is larger, since it brings the compiler's back end.

For work that matters, keep the workflow on the server and only its screen in the page: [A form that drives a workflow](/tutorials/interactive-form/).

## Good to know

- `program.start` gives a promise of how it ended: `{ kind: 'finished', outcome, … }`, or `{ kind: 'panicked', message, trace }`.
- Everything the program may call is yours to give, so a program from somebody else can't reach the page's data by itself. [Limit what code can do](/how-to/limit-code/) has the rest.
- With another bundler than Vite, tell it the same two things: use the packages `buffer` and `util` for the modules of those names, and define `process.env.NODE_DEBUG`.

## See also

- [JavaScript API](/tools/runtime-api/#istalanglive).
- [Reactive state](/concepts/reactive-state/), for screens with more than one line.
